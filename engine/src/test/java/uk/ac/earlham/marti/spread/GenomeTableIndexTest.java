package uk.ac.earlham.marti.spread;

import org.junit.jupiter.api.Test;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Random;
import java.util.TreeMap;
import java.util.zip.GZIPOutputStream;

import static org.junit.jupiter.api.Assertions.*;

class GenomeTableIndexTest {

    /**
     * Write a version 2 table and its groups file the way scripts/build_genome_table.py does:
     * rows sorted by normalised accession, groups of more than one molecule in the groups file.
     * Each row: accession, group, taxid, length, molecule[, kind].
     */
    static Path writeTable(Path dir, boolean taxidGrouping, ArrayList<String[]> rows) throws Exception {
        TreeMap<String, String[]> sorted = new TreeMap<String, String[]>();
        for (String[] r : rows) {
            sorted.putIfAbsent(GenomeTable.normaliseAccession(r[0]), r);
        }
        Path table = dir.resolve("test.genometable");
        StringBuilder sb = new StringBuilder();
        sb.append("#MARTiGenomeTable\tversion=2\ttaxidGrouping=").append(taxidGrouping ? "yes" : "no")
          .append("\tsortedBy=normalisedAccession\tgroups=test.genometable.groups\tsource=test\n");
        sb.append("#accession\tgroup_id\ttaxid\tlength\tmolecule\n");
        TreeMap<String, LinkedHashMap<String, String>> members = new TreeMap<String, LinkedHashMap<String, String>>();
        // molecule -> "length\tkind\tname" as the groups file holds it
        for (String[] r : sorted.values()) {
            sb.append(String.join("\t", r)).append('\n');
            String key = GenomeTable.groupKey(r[1], r[2], r[4], taxidGrouping, GenomeTable.parseKind(r));
            members.computeIfAbsent(key, k -> new LinkedHashMap<String, String>())
                   .putIfAbsent(r[4], r[3] + "\t" + (r.length > 5 ? r[5] : "-") + "\t" + (r.length > 6 ? r[6] : "-"));
        }
        Files.writeString(table, sb.toString());
        StringBuilder gb = new StringBuilder("#MARTiGenomeGroups\tversion=2\n#key\tmolecule\tlength\tkind\tname\n");
        for (String key : members.keySet()) {
            if (members.get(key).size() > 1) {
                for (String m : members.get(key).keySet()) {
                    gb.append(key).append('\t').append(m).append('\t').append(members.get(key).get(m)).append('\n');
                }
            }
        }
        Files.writeString(dir.resolve("test.genometable.groups"), gb.toString());
        return table;
    }

    private static ArrayList<String[]> randomRows(Random random) {
        ArrayList<String[]> rows = new ArrayList<String[]>();
        // Assemblies: chromosome, plasmids, short contigs; each molecule under a RefSeq and GenBank accession
        for (int g=0; g<60; g++) {
            int contigs = 1 + random.nextInt(8);
            for (int c=0; c<contigs; c++) {
                String refseq = "NZ_CP" + String.format("%04d%02d", g, c) + ".1";
                String genbank = "CP" + String.format("%04d%02d", g, c) + "." + (1 + random.nextInt(3));
                long length = c == 0 ? 1000000 + random.nextInt(4000000) : 500 + random.nextInt(200000);
                rows.add(new String[] {refseq, "GCF_" + g + ".1", "1000" + g, Long.toString(length), refseq});
                if (random.nextBoolean()) {
                    rows.add(new String[] {genbank, "GCF_" + g + ".1", "1000" + g, Long.toString(length), refseq});
                }
            }
        }
        // Assemblies of named chromosomes and a plasmid
        for (int g=0; g<15; g++) {
            rows.add(new String[] {"NC_CHA" + g + ".1", "GCF_M" + g + ".1", "600" + g, "3000000", "NC_CHA" + g + ".1", "chromosome", "1"});
            rows.add(new String[] {"NC_CHB" + g + ".1", "GCF_M" + g + ".1", "600" + g, "1000000", "NC_CHB" + g + ".1", "chromosome", "II"});
            if (g % 2 == 0) {
                rows.add(new String[] {"NC_PLS" + g + ".1", "GCF_M" + g + ".1", "600" + g, "90000", "NC_PLS" + g + ".1", "plasmid", "p" + g});
            }
        }
        // Assemblies with a mitochondrion, and small segmented viruses
        for (int g=0; g<20; g++) {
            rows.add(new String[] {"NC_NUC" + g + ".1", "GCF_E" + g + ".1", "900" + g, "3000000", "NC_NUC" + g + ".1", "-"});
            rows.add(new String[] {"NC_MIT" + g + ".1", "GCF_E" + g + ".1", "900" + g, Integer.toString(15000 + g), "NC_MIT" + g + ".1", "mitochondrion"});
            rows.add(new String[] {"NC_SEGA" + g + ".1", "GCF_V" + g + ".1", "800" + g, "2300", "NC_SEGA" + g + ".1", "-"});
            rows.add(new String[] {"NC_SEGB" + g + ".1", "GCF_V" + g + ".1", "800" + g, "900", "NC_SEGB" + g + ".1", "-"});
            rows.add(new String[] {"NC_PLT" + g + ".1", "-", "700" + g, "150000", "NC_PLT" + g + ".1", "plastid"});
            rows.add(new String[] {"NC_PLN" + g + ".1", "-", "700" + g, "900000", "NC_PLN" + g + ".1", "-"});
        }
        // Ungrouped sequences, some sharing a taxid, some short
        for (int i=0; i<200; i++) {
            String acc = "X" + random.nextInt(100000) + "." + (1 + random.nextInt(2));
            rows.add(new String[] {acc, "-", Integer.toString(random.nextInt(20)), Long.toString(1000 + random.nextInt(3000000)), acc});
        }
        return rows;
    }

    @Test
    void onDemandGivesTheSameAnswersAsLoadingTheTable() throws Exception {
        for (boolean taxidGrouping : new boolean[] {true, false}) {
            Random random = new Random(taxidGrouping ? 3 : 4);
            ArrayList<String[]> rows = randomRows(random);
            Path dir = Files.createTempDirectory("genometable");
            Path table = writeTable(dir, taxidGrouping, rows);
            GenomeTable memory = new GenomeTable(table.toString(), 2000, 1000);
            GenomeTableIndex index = new GenomeTableIndex(table.toString(), 2000, 1000);

            ArrayList<String> queries = new ArrayList<String>();
            for (String[] r : rows) {
                queries.add(r[0]);
                queries.add("gi|123|ref|" + r[0] + "|");
            }
            queries.add("AAAA_before_everything.1");
            queries.add("ZZZZ_after_everything.1");
            queries.add("NZ_CP000000_between.1");
            Collections.shuffle(queries, random);

            int found = 0;
            for (String q : queries) {
                GenomeTable.Contig a = memory.getContig(q);
                GenomeTable.Contig b = index.getContig(q);
                if (a == null) {
                    assertNull(b, "Only in on-demand: " + q);
                    continue;
                }
                assertNotNull(b, "Missing on demand: " + q);
                found++;
                assertEquals(a.getGenome().getId(), b.getGenome().getId(), q);
                assertEquals(a.getGenome().getGrouping(), b.getGenome().getGrouping(), q);
                assertEquals(a.getGenome().getLength(), b.getGenome().getLength(), q);
                assertEquals(a.getGenome().getNumberOfContigs(), b.getGenome().getNumberOfContigs(), q);
                assertEquals(a.getIndex(), b.getIndex(), q);
                assertEquals(a.getGenome().getOrganelle(), b.getGenome().getOrganelle(), q);
                assertEquals(a.getGenome().getSequenceType(), b.getGenome().getSequenceType(), q);
                for (int c=0; c<a.getGenome().getNumberOfContigs(); c++) {
                    assertEquals(a.getGenome().getContigType(c), b.getGenome().getContigType(c), q);
                    assertEquals(a.getGenome().getContigLabel(c), b.getGenome().getContigLabel(c), q);
                }
                assertEquals(a.toGenomePosition(1234), b.toGenomePosition(1234), q);
            }
            assertTrue(found > 100, "Expected most accessions to be found, got " + found);
        }
    }

    @Test
    void lookupsAreCachedAndGenomesShared() throws Exception {
        ArrayList<String[]> rows = new ArrayList<String[]>();
        rows.add(new String[] {"NC_1.1", "GCF_A", "562", "4000000", "NC_1.1"});
        rows.add(new String[] {"NC_2.1", "GCF_A", "562", "200000", "NC_2.1"});
        Path table = writeTable(Files.createTempDirectory("genometable"), true, rows);
        GenomeTableIndex index = new GenomeTableIndex(table.toString(), 2000, 100000);
        GenomeTable.Contig c1 = index.getContig("NC_1.1");
        GenomeTable.Contig c2 = index.getContig("NC_2.2");
        assertSame(c1.getGenome(), c2.getGenome());
        assertEquals(4200000L, c2.getGenome().getLength());
        index.getContig("NC_1");
        assertTrue(index.describe().contains("2 disk lookups"), index.describe());
    }

    @Test
    void refusesTablesThatArentSortedForOnDemandReading() throws Exception {
        Path f = Files.createTempFile("genometable", ".tsv");
        Files.writeString(f, "#MARTiGenomeTable\tversion=1\ttaxidGrouping=no\tsource=old\nA.1\t-\t1\t200000\tA.1\n");
        try {
            new GenomeTableIndex(f.toString(), 2000, 100000);
            fail("Expected an IOException");
        } catch (java.io.IOException e) {
            assertTrue(e.getMessage().contains("sorted"));
        }
    }

    @Test
    void loaderChoosesByEstimatedMemory() throws Exception {
        ArrayList<String[]> rows = randomRows(new Random(5));
        Path dir = Files.createTempDirectory("genometable");
        Path table = writeTable(dir, true, rows);
        long estimatedRows = GenomeTableLoader.estimateRows(table.toString());
        long realRows = Files.readAllLines(table).stream().filter(l -> !l.startsWith("#")).count();
        assertEquals(realRows, estimatedRows, "Small table is read whole, so the count is exact");

        ArrayList<String> log = new ArrayList<String>();
        long big = 1L << 40;
        assertTrue(GenomeTableLoader.open(table.toString(), 2000, 100000, big, big, log::add) instanceof GenomeTable);
        assertTrue(GenomeTableLoader.open(table.toString(), 2000, 100000, 1000, big, log::add) instanceof GenomeTableIndex);
        // Small Java heap forces on-demand reading too
        assertTrue(GenomeTableLoader.open(table.toString(), 2000, 100000, big, 1000, log::add) instanceof GenomeTableIndex);
        assertTrue(log.stream().anyMatch(m -> m.contains("more than half the Java heap")), String.join("\n", log));

        // A gzipped table can't be read on demand, so it's loaded with a warning
        Path gz = dir.resolve("test.genometable.gz");
        try (GZIPOutputStream out = new GZIPOutputStream(Files.newOutputStream(gz))) {
            out.write(Files.readAllBytes(table));
        }
        log.clear();
        assertTrue(GenomeTableLoader.open(gz.toString(), 2000, 100000, 1000, big, log::add) instanceof GenomeTable);
        assertTrue(log.stream().anyMatch(m -> m.contains("gzipped")));
        assertEquals(realRows, GenomeTableLoader.estimateRows(gz.toString()));
    }

    @Test
    void estimatesRowsOfALargeTableFromASample() throws Exception {
        Path f = Files.createTempFile("genometable", ".tsv");
        StringBuilder sb = new StringBuilder("#MARTiGenomeTable\tversion=2\n#accession\tgroup_id\ttaxid\tlength\tmolecule\n");
        for (int i=0; i<100000; i++) {
            String acc = String.format("NZ_CP%07d.1", i);
            sb.append(acc).append("\t-\t562\t").append(100000 + (i % 1000) * 1000).append('\t').append(acc).append('\n');
        }
        Files.writeString(f, sb.toString());
        long estimate = GenomeTableLoader.estimateRows(f.toString());
        assertTrue(Math.abs(estimate - 100000) < 2000, "Estimate " + estimate);
        assertEquals(estimate * GenomeTableLoader.BYTES_PER_ROW, GenomeTableLoader.estimateMemory(estimate));
    }

    @Test
    void parsesMemorySizes() {
        assertEquals(2L << 30, GenomeTableLoader.parseSize("2G"));
        assertEquals(2L << 30, GenomeTableLoader.parseSize("2gb"));
        assertEquals(500L << 20, GenomeTableLoader.parseSize("500M"));
        assertEquals(2048L << 20, GenomeTableLoader.parseSize("2048"));
        assertEquals((long)(1.5 * (1L << 30)), GenomeTableLoader.parseSize("1.5G"));
    }
}
