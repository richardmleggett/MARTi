/*
 * Author: Richard M. Leggett
 * © Copyright 2021-26 Earlham Institute
 */
package uk.ac.earlham.marti.spread;

import java.util.Arrays;

/**
 * Where on one genome the reads assigned to one taxon landed, as read counts per bin.
 *
 * The genome (its contigs lined up end to end) is split into equal bins, and each read adds one
 * to the bin holding the midpoint of its alignment. The spread ratio compares how many bins have
 * reads with how many would be expected if the same number of reads had landed at random:
 * <pre>
 *   expected = N * (1 - (1 - 1/N)^n)       (N bins, n reads)
 *   ratio    = filled bins / expected
 * </pre>
 * About 1 means the reads are spread as expected for an organism that's really there; well below 1
 * means they're bunched in a few places.
 *
 * Edge correction: an alignment's midpoint can't fall within half an alignment length of either
 * end of a contig, so with long reads the bins near contig ends fill less often. The expected
 * number is therefore worked out over the part of each contig a midpoint can reach (contig length
 * minus the mean aligned length), which matters for small genomes such as viruses and organelles
 * and makes almost no difference for bacterial ones. When the mean alignment covers more than half
 * of the genome, midpoints carry almost no information about spread, and no ratio is given.
 *
 * To keep memory low for the many genomes that only get a few reads, bin indices are kept in a
 * small list at first and only turned into a full array of counts once there are enough reads.
 */
public class GenomeCoverage {
    private final GenomeTable.Genome genome;
    private final int nBins;
    private int reads = 0;
    // Sparse form: bin index of each read (used while reads are few)
    private int[] readBins = new int[4];
    // Dense form: count per bin (null until switched)
    private int[] binCounts = null;
    // Reads per contig (allocated on first use for genomes with more than one contig)
    private int[] contigReads = null;
    private int singleContigReads = 0;
    private long sumAlignedLength = 0;

    public GenomeCoverage(GenomeTable.Genome g, int maxBins, int minBinWidth) {
        genome = g;
        long byWidth = Math.max(1, g.getLength() / Math.max(1, minBinWidth));
        nBins = (int)Math.max(1, Math.min((long)maxBins, byWidth));
    }

    public GenomeTable.Genome getGenome() {
        return genome;
    }

    public int getNumberOfBins() {
        return nBins;
    }

    public int getReads() {
        return reads;
    }

    /**
     * Add a read.
     *
     * @param contigIndex     index of the contig within the genome
     * @param genomePosition  0-based position of the alignment midpoint in genome coordinates
     * @param alignedLength   length of the alignment on the reference
     */
    public void addRead(int contigIndex, long genomePosition, long alignedLength) {
        sumAlignedLength += Math.max(0, alignedLength);
        long pos = Math.max(0, Math.min(genomePosition, genome.getLength() - 1));
        int bin = (int)((pos * nBins) / genome.getLength());

        if (binCounts != null) {
            binCounts[bin]++;
        } else {
            if (reads == readBins.length) {
                readBins = Arrays.copyOf(readBins, readBins.length * 2);
            }
            readBins[reads] = bin;
            // Switch to the dense form once the list would use as much memory as the array
            if (reads + 1 >= nBins) {
                binCounts = new int[nBins];
                for (int i=0; i<=reads; i++) {
                    binCounts[readBins[i]]++;
                }
                readBins = null;
            }
        }
        reads++;

        if (genome.getNumberOfContigs() > 1) {
            if (contigReads == null) {
                contigReads = new int[genome.getNumberOfContigs()];
            }
            contigReads[contigIndex]++;
        } else {
            singleContigReads++;
        }
    }

    /**
     * @return read count for each bin
     */
    public int[] getBinCounts() {
        if (binCounts != null) {
            return binCounts.clone();
        }
        int[] counts = new int[nBins];
        for (int i=0; i<reads; i++) {
            counts[readBins[i]]++;
        }
        return counts;
    }

    public int getBinsOccupied() {
        int filled = 0;
        for (int c : getBinCounts()) {
            if (c > 0) {
                filled++;
            }
        }
        return filled;
    }

    /**
     * Expected number of filled bins if n reads landed uniformly at random over N bins.
     * N need not be a whole number (see getEffectiveBins).
     */
    public static double expectedBinsOccupied(double nBins, int nReads) {
        if (nBins <= 0 || nReads <= 0) {
            return 0;
        }
        if (nBins <= 1) {
            return nBins;
        }
        return nBins * (1.0 - Math.pow(1.0 - (1.0 / nBins), nReads));
    }
    
    public double getMeanAlignedLength() {
        return reads == 0 ? 0 : (double)sumAlignedLength / reads;
    }
    
    /**
     * Number of bins a midpoint can reach: each contig loses the mean aligned length (half at
     * each end), but keeps at least one bin's length.
     */
    public double getEffectiveBins() {
        double mean = getMeanAlignedLength();
        double binLength = (double)genome.getLength() / nBins;
        double reachable = 0;
        for (int i=0; i<genome.getNumberOfContigs(); i++) {
            long l = genome.getContigLength(i);
            reachable += Math.max(l - mean, Math.min(l, binLength));
        }
        return Math.min(nBins, nBins * reachable / genome.getLength());
    }
    
    /**
     * False when alignments are so long compared with the genome (mean aligned length over half
     * the genome length) that midpoints can't show whether reads are spread out.
     */
    public boolean isInformative() {
        return getMeanAlignedLength() <= genome.getLength() / 2.0;
    }
    
    public double getBinsExpected() {
        return expectedBinsOccupied(getEffectiveBins(), reads);
    }
    
    public double getSpreadRatio() {
        double expected = getBinsExpected();
        if (expected <= 0) {
            return 0;
        }
        return getBinsOccupied() / expected;
    }

    public int getContigReads(int contigIndex) {
        if (genome.getNumberOfContigs() == 1) {
            return singleContigReads;
        }
        return contigReads == null ? 0 : contigReads[contigIndex];
    }

    public int getContigsHit() {
        if (genome.getNumberOfContigs() == 1) {
            return singleContigReads > 0 ? 1 : 0;
        }
        int hit = 0;
        if (contigReads != null) {
            for (int c : contigReads) {
                if (c > 0) {
                    hit++;
                }
            }
        }
        return hit;
    }
}
