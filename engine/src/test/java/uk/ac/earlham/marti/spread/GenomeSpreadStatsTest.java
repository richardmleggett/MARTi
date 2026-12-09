package uk.ac.earlham.marti.spread;

import org.junit.jupiter.api.Test;

import java.nio.file.Files;
import java.nio.file.Path;
import javax.json.JsonArray;
import javax.json.JsonObject;
import uk.ac.earlham.lcaparse.BlastHit;
import uk.ac.earlham.lcaparse.BlastHitSet;
import uk.ac.earlham.lcaparse.LCAParseOptions;
import uk.ac.earlham.lcaparse.Taxonomy;

import static org.junit.jupiter.api.Assertions.*;

class GenomeSpreadStatsTest {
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

    private static GenomeTable table() throws Exception {
        Path f = Files.createTempFile("genometable", ".tsv");
        Files.writeString(f,
            "#MARTiGenomeTable\tversion=1\ttaxidGrouping=no\tsource=test\n" +
            "NC_COLI.1\tGCF_COLI\t83333\t4000000\tNC_COLI.1\tchromosome\t-\n" +
            "NC_PLAS.1\tGCF_COLI\t83333\t100000\tNC_PLAS.1\tplasmid\tpCOLI\n" +
            "NC_FERG.1\tGCF_FERG\t564\t4500000\tNC_FERG.1\n" +
            "NC_FERGMT.1\tGCF_FERG\t564\t16000\tNC_FERGMT.1\tmitochondrion\n" +
            "NC_FERG2.1\tGCF_FERG2\t564\t4400000\tNC_FERG2.1\n");
        try {
            return new GenomeTable(f.toString(), 2000, 1000);
        } finally {
            Files.deleteIfExists(f);
        }
    }

    // NanoOK 14-field format: qseqid sseqid pident length mismatch gapopen qstart qend sstart send evalue bitscore qcovs staxids
    private static BlastHit hit(Taxonomy t, String read, String target, int sstart, int send, double bitscore, long taxid) {
        String line = read + "\t" + target + "\t99.0\t1000\t1\t0\t1\t1000\t" + sstart + "\t" + send +
                      "\t0.0\t" + bitscore + "\t95\t" + taxid;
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
    void placesSpeciesLevelReadsUsingTheBestHitInsideTheAssignedTaxon() throws Exception {
        Taxonomy t = taxonomy();
        GenomeSpreadStats s = new GenomeSpreadStats(table(), 1000, 1000, 2);

        // Best overall hit is to E. fergusonii, but the read was assigned to E. coli, so the
        // E. coli hit (reverse strand) is the one used.
        BlastHitSet hs = hitSet("r1",
            hit(t, "r1", "NC_FERG.1", 100, 1100, 1900, 564),
            hit(t, "r1", "NC_COLI.1", 2001000, 2000001, 1850, 83333));
        assertTrue(s.registerRead(0, hs, 562, t));

        JsonObject tree = s.getTreeJson(0, 562).build();
        assertEquals("GCF_COLI", tree.getString("genome"));
        assertEquals(1, tree.getInt("reads"));
        assertFalse(tree.containsKey("spreadRatio"), "Below the minimum read count");
        assertNull(s.getTreeJson(0, 564), "Nothing counted for the other species");
        assertNull(s.getTreeJson(0, 561), "Nothing counted above species");

        JsonObject file = s.buildFileJson(0, t, "test");
        assertTrue(file.getJsonObject("taxa").isEmpty(), "Below minimum reads, so not in the file");
    }

    @Test
    void strainReadsCountForTheStrainAndItsSpecies() throws Exception {
        Taxonomy t = taxonomy();
        GenomeSpreadStats s = new GenomeSpreadStats(table(), 1000, 1000, 2);
        assertTrue(s.registerRead(0, hitSet("r1", hit(t, "r1", "NC_COLI.1", 1, 1000, 1800, 83333)), 83333, t));
        assertTrue(s.registerRead(0, hitSet("r2", hit(t, "r2", "NC_PLAS.1", 1, 1000, 1800, 83333)), 562, t));

        assertEquals(1, s.getTreeJson(0, 83333).build().getInt("reads"));
        JsonObject species = s.getTreeJson(0, 562).build();
        assertEquals(2, species.getInt("reads"));
        assertEquals(2, species.getInt("contigsHit"));
        assertEquals(2, species.getInt("nContigs"));
        assertEquals(0.5, species.getJsonNumber("largestContigReadShare").doubleValue(), 1e-9);
        assertTrue(species.containsKey("spreadRatio"));
    }

    @Test
    void skipsReadsAboveSpeciesAndReadsWithNoHitInTheTable() throws Exception {
        Taxonomy t = taxonomy();
        GenomeSpreadStats s = new GenomeSpreadStats(table(), 1000, 1000, 2);
        assertFalse(s.registerRead(0, hitSet("r1", hit(t, "r1", "NC_COLI.1", 1, 1000, 1800, 83333)), 561, t));
        assertFalse(s.registerRead(0, hitSet("r2", hit(t, "r2", "NOT_IN_TABLE.1", 1, 1000, 1800, 562)), 562, t));
        assertEquals(0, s.getPlacedCounts(0)[0]);
        assertEquals(1, s.getPlacedCounts(0)[1]);
        assertNull(s.getTreeJson(0, 562));
    }

    @Test
    void fileHoldsSparseCountsContigsAndOtherGenomes() throws Exception {
        Taxonomy t = taxonomy();
        GenomeSpreadStats s = new GenomeSpreadStats(table(), 1000, 1000, 2);
        for (int i=0; i<3; i++) {
            s.registerRead(0, hitSet("a" + i, hit(t, "a" + i, "NC_COLI.1", 1, 1000, 1800, 83333)), 562, t);
        }
        // Different barcode isn't mixed in
        s.registerRead(1, hitSet("b", hit(t, "b", "NC_COLI.1", 3000000, 3001000, 1800, 83333)), 562, t);

        JsonObject file = s.buildFileJson(0, t, "test");
        JsonObject coli = file.getJsonObject("taxa").getJsonObject("562");
        assertNotNull(coli);
        assertEquals("Escherichia coli", coli.getString("name"));
        assertEquals(3, coli.getInt("reads"));
        assertEquals(1, coli.getInt("binsOccupied"));
        JsonArray counts = coli.getJsonArray("counts");
        assertEquals(1, counts.size());
        assertEquals(0, counts.getJsonArray(0).getInt(0));
        assertEquals(3, counts.getJsonArray(0).getInt(1));
        JsonArray contigs = coli.getJsonArray("contigs");
        assertEquals(2, contigs.size());
        assertTrue(contigs.getJsonObject(0).getBoolean("largest"));
        assertEquals(975, contigs.getJsonObject(1).getInt("startBin"));
        assertEquals("plasmid", contigs.getJsonObject(1).getString("type"));
        assertEquals("pCOLI", contigs.getJsonObject(1).getString("name"));
        assertEquals("chromosome", contigs.getJsonObject(0).getString("type"));
        assertFalse(contigs.getJsonObject(0).containsKey("name"));
        assertFalse(coli.containsKey("sequenceType"), "Chromosome plus plasmid isn't all chromosomes");
        assertEquals(0, coli.getJsonArray("otherGenomes").size());
        assertEquals(3, file.getJsonObject("meta").getInt("readsPlaced"));
    }

    @Test
    void nuclearGenomeIsTheRepresentativeWhenItHasEnoughReadsOtherwiseTheOrganelle() throws Exception {
        Taxonomy t = taxonomy();
        GenomeSpreadStats s = new GenomeSpreadStats(table(), 1000, 100, 2);
        // Only mitochondrial reads so far: the organelle is the representative
        for (int i=0; i<5; i++) {
            s.registerRead(0, hitSet("m" + i, hit(t, "m" + i, "NC_FERGMT.1", 1 + i * 2000, 1000 + i * 2000, 1800, 564)), 564, t);
        }
        JsonObject tree = s.getTreeJson(0, 564).build();
        assertEquals("GCF_FERG:MT", tree.getString("genome"));
        assertEquals("mitochondrion", tree.getString("organelle"));
        assertEquals(1000, tree.getInt("meanAlignedLength"));
        assertTrue(tree.containsKey("spreadRatio"));

        // More mitochondrial reads than nuclear, but the nuclear genome has enough to be used
        for (int i=0; i<2; i++) {
            s.registerRead(0, hitSet("n" + i, hit(t, "n" + i, "NC_FERG.1", 1 + i * 1000000, 1000 + i * 1000000, 1800, 564)), 564, t);
        }
        tree = s.getTreeJson(0, 564).build();
        assertEquals("GCF_FERG", tree.getString("genome"));
        assertFalse(tree.containsKey("organelle"));
        assertEquals(2, tree.getInt("nGenomes"));
        JsonObject entry = s.buildFileJson(0, t, "test").getJsonObject("taxa").getJsonObject("564");
        assertEquals("mitochondrion", entry.getJsonArray("otherGenomes").getJsonObject(0).getString("organelle"));
    }

    @Test
    void alignmentsCoveringMostOfTheGenomeGiveNoRatio() throws Exception {
        Taxonomy t = taxonomy();
        GenomeSpreadStats s = new GenomeSpreadStats(table(), 1000, 100, 2);
        for (int i=0; i<5; i++) {
            s.registerRead(0, hitSet("m" + i, hit(t, "m" + i, "NC_FERGMT.1", 1, 12000, 1800, 564)), 564, t);
        }
        JsonObject tree = s.getTreeJson(0, 564).build();
        assertFalse(tree.getBoolean("informative"));
        assertFalse(tree.containsKey("spreadRatio"));
    }

    @Test
    void readsGoOnTheSpeciesLeadingGenomeWhenItIsAmongTheirHits() throws Exception {
        Taxonomy t = taxonomy();
        GenomeSpreadStats s = new GenomeSpreadStats(table(), 1000, 100, 2);
        // First read only hits GCF_FERG, which becomes the leading genome
        s.registerRead(0, hitSet("a", hit(t, "a", "NC_FERG.1", 1000, 2000, 1800, 564)), 564, t);
        // Second read hits GCF_FERG2 slightly better, but also GCF_FERG: placed on GCF_FERG,
        // at its position on GCF_FERG
        s.registerRead(0, hitSet("b",
            hit(t, "b", "NC_FERG2.1", 3000000, 3001000, 1850, 564),
            hit(t, "b", "NC_FERG.1", 2000000, 2001000, 1800, 564)), 564, t);
        // Third read only hits GCF_FERG2: placed there
        s.registerRead(0, hitSet("c", hit(t, "c", "NC_FERG2.1", 100, 1100, 1800, 564)), 564, t);

        JsonObject tree = s.getTreeJson(0, 564).build();
        assertEquals("GCF_FERG", tree.getString("genome"));
        assertEquals(2, tree.getInt("reads"));
        assertEquals(2, tree.getInt("nGenomes"));
        int[] placed = s.getPlacedCounts(0);
        assertEquals(3, placed[0]);
        assertEquals(1, placed[2], "One read moved to the leading genome");
        JsonObject entry = s.buildFileJson(0, t, "test").getJsonObject("taxa").getJsonObject("564");
        // Read b is placed at its position on GCF_FERG: midpoint 2,000,500 of 4,500,000 bp is bin 444
        assertEquals(444, entry.getJsonArray("counts").getJsonArray(1).getInt(0));
        assertEquals(1, s.buildFileJson(0, t, "test").getJsonObject("meta").getInt("readsPlacedOnLeadingGenome"));
    }

    @Test
    void leadingGenomeFollowsTheRepresentativeOrder() throws Exception {
        Taxonomy t = taxonomy();
        GenomeSpreadStats s = new GenomeSpreadStats(table(), 1000, 100, 2);
        // Mitochondrial reads first: the organelle leads until a nuclear genome has enough reads
        s.registerRead(0, hitSet("m1", hit(t, "m1", "NC_FERGMT.1", 1, 1000, 1800, 564)), 564, t);
        s.registerRead(0, hitSet("m2", hit(t, "m2", "NC_FERGMT.1", 5001, 6000, 1800, 564)), 564, t);
        s.registerRead(0, hitSet("m3", hit(t, "m3", "NC_FERGMT.1", 9001, 10000, 1800, 564)), 564, t);
        assertEquals("GCF_FERG:MT", s.getTreeJson(0, 564).build().getString("genome"));
        s.registerRead(0, hitSet("n1", hit(t, "n1", "NC_FERG2.1", 1, 1000, 1800, 564)), 564, t);
        s.registerRead(0, hitSet("n2", hit(t, "n2", "NC_FERG2.1", 50001, 51000, 1800, 564)), 564, t);
        assertEquals("GCF_FERG2", s.getTreeJson(0, 564).build().getString("genome"));
        // A read hitting both the leading nuclear genome and another genome goes on the leader
        s.registerRead(0, hitSet("n3",
            hit(t, "n3", "NC_FERG.1", 1, 1000, 1900, 564),
            hit(t, "n3", "NC_FERG2.1", 90001, 91000, 1800, 564)), 564, t);
        assertEquals(3, s.getTreeJson(0, 564).build().getInt("reads"));
    }
}
