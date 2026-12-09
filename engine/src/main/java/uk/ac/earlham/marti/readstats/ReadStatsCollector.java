/*
 * Author: Richard M. Leggett
 * © Copyright 2021-26 Earlham Institute
 */
package uk.ac.earlham.marti.readstats;

import java.util.HashMap;
import javax.json.JsonObjectBuilder;
import uk.ac.earlham.lcaparse.LCAHit;
import uk.ac.earlham.lcaparse.LCAHitSet;
import uk.ac.earlham.lcaparse.Taxonomy;
import uk.ac.earlham.lcaparse.TaxonomyNode;

/**
 * Read length, read quality and alignment quality for each taxon in each sample.
 *
 * Every read counts towards the taxon it was assigned to and every taxon above it, the same reads
 * as a node's summed count. For BLAST, its alignment quality comes from its best-scoring hit among
 * the hits that passed the LCA filters: that is the closest reference the database has for the
 * read. Kraken2 and Centrifuge give no alignments, so their reads are registered with no hits and
 * contribute length and quality only. Every classified read also counts towards the sample's
 * totals, which the GUI uses to judge whether a taxon's values are unusual for the sample.
 *
 * @author Richard M. Leggett
 */
public class ReadStatsCollector {
    /** Minimum number of reads with an identity for a node to carry an identity histogram. */
    public static final int MIN_HISTOGRAM_READS = 10;

    private final HashMap<Integer, HashMap<Long, ReadStatsAccumulator>> byTaxon = new HashMap<>();
    private final HashMap<Integer, ReadStatsAccumulator> sampleTotals = new HashMap<>();

    /**
     * The best-scoring hit in a hit set.
     *
     * @return the hit, or null if there are none
     */
    public static LCAHit bestHit(LCAHitSet hs) {
        LCAHit best = null;
        if (hs != null) {
            for (int i=0; i<hs.getNumberOfAlignments(); i++) {
                LCAHit hit = hs.getAlignment(i);
                if (hit != null && (best == null || hit.getAlignmentScore() > best.getAlignmentScore())) {
                    best = hit;
                }
            }
        }
        return best;
    }

    /**
     * Add one read.
     *
     * @param  bc        barcode
     * @param  hs        the read's hits that passed the LCA filters, or null if there are none (Kraken2, Centrifuge)
     * @param  assigned  taxon the read was assigned to
     * @param  taxonomy  the taxonomy
     * @param  length    read length
     * @param  quality   read mean Q, or NaN if not known
     */
    public synchronized void registerRead(int bc, LCAHitSet hs, long assigned, Taxonomy taxonomy, long length, double quality) {
        LCAHit best = bestHit(hs);
        double identity = best == null ? Double.NaN : best.getIdentity();
        double coverage = best == null ? Double.NaN : best.getQueryCover();

        sampleTotals.computeIfAbsent(bc, k -> new ReadStatsAccumulator()).add(length, quality, identity, coverage);

        if (assigned <= 0 || taxonomy == null) {
            return;
        }
        HashMap<Long, ReadStatsAccumulator> taxa = byTaxon.computeIfAbsent(bc, k -> new HashMap<>());
        Long id = assigned;
        int steps = 0;
        while (id != null && steps++ < 200) {
            TaxonomyNode n = taxonomy.getNodeFromTaxonId(id);
            if (n == null) {
                break;
            }
            taxa.computeIfAbsent(id, k -> new ReadStatsAccumulator()).add(length, quality, identity, coverage);
            Long parent = n.getParent();
            if (parent == null || parent.longValue() == id.longValue()) {
                break;
            }
            id = parent;
        }
    }

    /**
     * Stats for the reads at or below a taxon.
     *
     * @return the stats, or null if no reads
     */
    public synchronized ReadStatsAccumulator getTaxon(int bc, long taxon) {
        HashMap<Long, ReadStatsAccumulator> taxa = byTaxon.get(bc);
        return taxa == null ? null : taxa.get(taxon);
    }

    /**
     * Stats for every read with hits in the sample.
     *
     * @return the stats, or null if no reads
     */
    public synchronized ReadStatsAccumulator getSample(int bc) {
        return sampleTotals.get(bc);
    }

    /**
     * The readStats object for a tree node.
     *
     * @return the JSON, or null if the node has no reads
     */
    public synchronized JsonObjectBuilder getTreeJson(int bc, long taxon) {
        ReadStatsAccumulator a = getTaxon(bc, taxon);
        return a == null ? null : a.toJson(MIN_HISTOGRAM_READS);
    }

    /**
     * The readStats object for sample.json.
     *
     * @return the JSON, or null if the sample has no reads yet
     */
    public synchronized JsonObjectBuilder getSampleJson(int bc) {
        ReadStatsAccumulator a = getSample(bc);
        return a == null ? null : a.toJson(MIN_HISTOGRAM_READS);
    }
}
