/*
 * Author: Richard M. Leggett
 * © Copyright 2021-26 Earlham Institute
 */
package uk.ac.earlham.marti.readstats;

import javax.json.Json;
import javax.json.JsonArrayBuilder;
import javax.json.JsonObjectBuilder;

/**
 * Running totals for a set of reads (the reads at or below one taxon, or all the reads in a
 * sample): their length, mean quality, and the percent identity and query coverage of each read's
 * best-scoring hit, plus a histogram of the identities.
 *
 * Quality, identity and coverage are each averaged over the reads that have a value for them, so a
 * read with no quality (e.g. FASTA input) or no query coverage (BLAST output without qcovs) still
 * counts towards the others.
 *
 * @author Richard M. Leggett
 */
public class ReadStatsAccumulator {
    /** Lowest identity with its own histogram bin; identities below this go in "below". */
    public static final int HISTOGRAM_MIN_IDENTITY = 70;
    /** Width of each histogram bin, in percent identity. */
    public static final int HISTOGRAM_BIN_WIDTH = 1;
    /** Number of histogram bins: 70 to 100, with 100% in the last bin. */
    public static final int HISTOGRAM_BINS = (100 - HISTOGRAM_MIN_IDENTITY) / HISTOGRAM_BIN_WIDTH;

    private long reads = 0;
    private long totalLength = 0;
    private long qualityReads = 0;
    private double totalQuality = 0;
    private long identityReads = 0;
    private double totalIdentity = 0;
    private long coverageReads = 0;
    private double totalCoverage = 0;
    private long identityBelow = 0;
    private final int[] identityCounts = new int[HISTOGRAM_BINS];

    /**
     * Add one read.
     *
     * @param  length    read length in bases
     * @param  quality   mean Q of the read, or NaN if not known
     * @param  identity  percent identity of the read's best hit, or NaN if not known
     * @param  coverage  percent query coverage of the read's best hit, or NaN (or negative) if not known
     */
    public void add(long length, double quality, double identity, double coverage) {
        reads++;
        totalLength += length;
        if (!Double.isNaN(quality)) {
            qualityReads++;
            totalQuality += quality;
        }
        if (!Double.isNaN(identity) && identity >= 0) {
            identityReads++;
            totalIdentity += identity;
            int bin = histogramBin(identity);
            if (bin < 0) {
                identityBelow++;
            } else {
                identityCounts[bin]++;
            }
        }
        if (!Double.isNaN(coverage) && coverage >= 0) {
            coverageReads++;
            totalCoverage += coverage;
        }
    }

    /**
     * Histogram bin for an identity.
     *
     * @return bin index, or -1 if below HISTOGRAM_MIN_IDENTITY
     */
    public static int histogramBin(double identity) {
        if (identity < HISTOGRAM_MIN_IDENTITY) {
            return -1;
        }
        int bin = (int)Math.floor((identity - HISTOGRAM_MIN_IDENTITY) / HISTOGRAM_BIN_WIDTH);
        return Math.min(bin, HISTOGRAM_BINS - 1);
    }

    public long getReads() {
        return reads;
    }

    public long getIdentityReads() {
        return identityReads;
    }

    public double getMeanLength() {
        return reads == 0 ? Double.NaN : (double)totalLength / reads;
    }

    public double getMeanQuality() {
        return qualityReads == 0 ? Double.NaN : totalQuality / qualityReads;
    }

    public double getMeanIdentity() {
        return identityReads == 0 ? Double.NaN : totalIdentity / identityReads;
    }

    public double getMeanQueryCoverage() {
        return coverageReads == 0 ? Double.NaN : totalCoverage / coverageReads;
    }

    public long getIdentityBelow() {
        return identityBelow;
    }

    public int[] getIdentityCounts() {
        return identityCounts.clone();
    }

    private static double round(double value, int places) {
        double scale = Math.pow(10, places);
        return Math.round(value * scale) / scale;
    }

    /**
     * JSON for this set of reads. Means with no reads behind them are left out.
     *
     * @param  minHistogramReads  include the identity histogram only if at least this many reads have an identity
     */
    public JsonObjectBuilder toJson(long minHistogramReads) {
        JsonObjectBuilder builder = Json.createObjectBuilder();
        builder.add("reads", reads);
        if (reads > 0) {
            builder.add("meanLength", round(getMeanLength(), 1));
        }
        if (qualityReads > 0) {
            builder.add("meanQ", round(getMeanQuality(), 2));
        }
        if (identityReads > 0) {
            builder.add("meanIdentity", round(getMeanIdentity(), 2));
        }
        if (coverageReads > 0) {
            builder.add("meanQueryCoverage", round(getMeanQueryCoverage(), 2));
        }
        if (identityReads > 0 && identityReads >= minHistogramReads) {
            JsonArrayBuilder counts = Json.createArrayBuilder();
            for (int c : identityCounts) {
                counts.add(c);
            }
            builder.add("identityHistogram", Json.createObjectBuilder()
                .add("min", HISTOGRAM_MIN_IDENTITY)
                .add("binWidth", HISTOGRAM_BIN_WIDTH)
                .add("below", identityBelow)
                .add("counts", counts));
        }
        return builder;
    }
}
