package uk.ac.earlham.marti.readstats;

import org.junit.jupiter.api.Test;

import java.nio.file.Files;
import java.nio.file.Path;
import javax.json.JsonObject;
import uk.ac.earlham.lcaparse.BlastHit;
import uk.ac.earlham.lcaparse.BlastHitSet;
import uk.ac.earlham.lcaparse.LCAParseOptions;
import uk.ac.earlham.lcaparse.Taxonomy;

import static org.junit.jupiter.api.Assertions.*;

class ReadStatsTest {
    // Taxonomy: root(1) > Bacteria(2) > Escherichia(561, genus) > E. coli(562, species) > K-12(83333, strain)
    //                                                            > E. fergusonii(564, species)
    private static Taxonomy taxonomy() throws Exception {
        Path dir = Files.createTempDirectory("taxonomy");
        Files.writeString(dir.resolve("nodes.dmp"),
            "1\t|\t1\t|\tno rank\t|\n" +
            "2\t|\t1\t|\tsuperkingdom\t|\n" +
            "561\t|\t2\t|\tgenus\t|\n" +
            "562\t|\t561\t|\tspecies\t|\n" +
            "83333\t|\t562\t|\tstrain\t|\n" +
            "564\t|\t561\t|\tspecies\t|\n");
        Files.writeString(dir.resolve("names.dmp"),
            "1\t|\troot\t|\t\t|\tscientific name\t|\n" +
            "2\t|\tBacteria\t|\t\t|\tscientific name\t|\n" +
            "561\t|\tEscherichia\t|\t\t|\tscientific name\t|\n" +
            "562\t|\tEscherichia coli\t|\t\t|\tscientific name\t|\n" +
            "83333\t|\tEscherichia coli K-12\t|\t\t|\tscientific name\t|\n" +
            "564\t|\tEscherichia fergusonii\t|\t\t|\tscientific name\t|\n");
        return new Taxonomy(null, new LCAParseOptions(), dir.resolve("nodes.dmp").toString(), dir.resolve("names.dmp").toString());
    }

    // NanoOK 14-field format: qseqid sseqid pident length mismatch gapopen qstart qend sstart send evalue bitscore qcovs staxids
    private static BlastHit hit(Taxonomy t, String read, double identity, double bitscore, double qcov, long taxid) {
        String line = read + "\tNC_X.1\t" + identity + "\t1000\t1\t0\t1\t1000\t1\t1000\t0.0\t" + bitscore + "\t" + qcov + "\t" + taxid;
        return new BlastHit(t, null, line, LCAParseOptions.FORMAT_NANOOK, true, false);
    }

    private static BlastHitSet hitSet(String read, BlastHit... hits) {
        BlastHitSet hs = new BlastHitSet(read, new LCAParseOptions());
        for (BlastHit h : hits) {
            hs.addAlignment(h);
        }
        return hs;
    }

    @Test
    void accumulatorAveragesEachValueOverTheReadsThatHaveIt() {
        ReadStatsAccumulator a = new ReadStatsAccumulator();
        a.add(1000, 12.0, 95.0, 90.0);
        a.add(3000, Double.NaN, 85.0, -1);
        a.add(2000, 14.0, Double.NaN, Double.NaN);
        assertEquals(3, a.getReads());
        assertEquals(2000.0, a.getMeanLength(), 1e-9);
        assertEquals(13.0, a.getMeanQuality(), 1e-9);
        assertEquals(90.0, a.getMeanIdentity(), 1e-9);
        assertEquals(90.0, a.getMeanQueryCoverage(), 1e-9);
        assertEquals(2, a.getIdentityReads());
    }

    @Test
    void histogramBinsRunFrom70To100WithBelowAndTopBinClamped() {
        assertEquals(-1, ReadStatsAccumulator.histogramBin(69.99));
        assertEquals(0, ReadStatsAccumulator.histogramBin(70.0));
        assertEquals(25, ReadStatsAccumulator.histogramBin(95.5));
        assertEquals(29, ReadStatsAccumulator.histogramBin(99.9));
        assertEquals(29, ReadStatsAccumulator.histogramBin(100.0));
        ReadStatsAccumulator a = new ReadStatsAccumulator();
        a.add(1, Double.NaN, 50.0, Double.NaN);
        a.add(1, Double.NaN, 100.0, Double.NaN);
        assertEquals(1, a.getIdentityBelow());
        assertEquals(1, a.getIdentityCounts()[29]);
    }

    @Test
    void jsonLeavesOutMissingMeansAndSmallHistograms() {
        ReadStatsAccumulator a = new ReadStatsAccumulator();
        a.add(1500, Double.NaN, 97.123, Double.NaN);
        JsonObject j = a.toJson(10).build();
        assertEquals(1, j.getInt("reads"));
        assertEquals(1500.0, j.getJsonNumber("meanLength").doubleValue(), 1e-9);
        assertEquals(97.12, j.getJsonNumber("meanIdentity").doubleValue(), 1e-9);
        assertFalse(j.containsKey("meanQ"));
        assertFalse(j.containsKey("meanQueryCoverage"));
        assertFalse(j.containsKey("identityHistogram"));
        JsonObject withHist = a.toJson(1).build();
        JsonObject h = withHist.getJsonObject("identityHistogram");
        assertEquals(70, h.getInt("min"));
        assertEquals(1, h.getInt("binWidth"));
        assertEquals(30, h.getJsonArray("counts").size());
        assertEquals(1, h.getJsonArray("counts").getInt(27));
    }

    @Test
    void readCountsForItsTaxonAndEveryAncestorUsingTheBestHit() throws Exception {
        Taxonomy t = taxonomy();
        ReadStatsCollector c = new ReadStatsCollector();
        // Best hit is the 1900 bitscore one: 88% identity, 70% coverage
        c.registerRead(0, hitSet("r1", hit(t, "r1", 99.0, 1800, 95, 83333), hit(t, "r1", 88.0, 1900, 70, 564)),
                       83333, t, 2000, 15.0);
        c.registerRead(0, hitSet("r2", hit(t, "r2", 96.0, 1000, 100, 564)), 564, t, 1000, 11.0);

        ReadStatsAccumulator strain = c.getTaxon(0, 83333);
        assertEquals(1, strain.getReads());
        assertEquals(88.0, strain.getMeanIdentity(), 1e-9);
        assertEquals(70.0, strain.getMeanQueryCoverage(), 1e-9);
        assertEquals(1, c.getTaxon(0, 562).getReads());
        assertNull(c.getTaxon(0, 564 + 1));

        ReadStatsAccumulator genus = c.getTaxon(0, 561);
        assertEquals(2, genus.getReads());
        assertEquals(1500.0, genus.getMeanLength(), 1e-9);
        assertEquals(13.0, genus.getMeanQuality(), 1e-9);
        assertEquals(92.0, genus.getMeanIdentity(), 1e-9);
        assertEquals(85.0, genus.getMeanQueryCoverage(), 1e-9);
        assertEquals(2, c.getTaxon(0, 1).getReads());
        assertEquals(2, c.getSample(0).getReads());
        assertNull(c.getTaxon(1, 561));
    }

    @Test
    void unassignedReadsCountOnlyTowardsTheSample() throws Exception {
        Taxonomy t = taxonomy();
        ReadStatsCollector c = new ReadStatsCollector();
        c.registerRead(0, hitSet("r1", hit(t, "r1", 90.0, 500, 50, 562)), -1, t, 800, 10.0);
        c.registerRead(0, hitSet("r2", hit(t, "r2", 90.0, 500, 50, 562)), 999999, t, 800, 10.0);
        assertEquals(2, c.getSample(0).getReads());
        assertNull(c.getTaxon(0, 1));
        assertNull(c.getTreeJson(0, 562));
        assertNotNull(c.getSampleJson(0));
    }

    @Test
    void readsWithoutHitsGiveLengthAndQualityOnly() throws Exception {
        // Kraken2 and Centrifuge give no alignments
        Taxonomy t = taxonomy();
        ReadStatsCollector c = new ReadStatsCollector();
        c.registerRead(0, null, 562, t, 3000, 14.0);
        c.registerRead(0, null, 562, t, 1000, 10.0);
        ReadStatsAccumulator a = c.getTaxon(0, 561);
        assertEquals(2, a.getReads());
        assertEquals(2000.0, a.getMeanLength(), 1e-9);
        assertEquals(12.0, a.getMeanQuality(), 1e-9);
        assertTrue(Double.isNaN(a.getMeanIdentity()));
        JsonObject j = c.getTreeJson(0, 562).build();
        assertFalse(j.containsKey("meanIdentity"));
        assertFalse(j.containsKey("meanQueryCoverage"));
        assertFalse(j.containsKey("identityHistogram"));
        assertEquals(12.0, c.getSampleJson(0).build().getJsonNumber("meanQ").doubleValue(), 1e-9);
    }
}
