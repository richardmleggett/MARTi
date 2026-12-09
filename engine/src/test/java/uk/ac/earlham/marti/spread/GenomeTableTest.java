package uk.ac.earlham.marti.spread;

import org.junit.jupiter.api.Test;

import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.*;

class GenomeTableTest {

    private static Path writeTable(String grouping, String... rows) throws Exception {
        Path f = Files.createTempFile("genometable", ".tsv");
        StringBuilder sb = new StringBuilder();
        sb.append("#MARTiGenomeTable\tversion=1\ttaxidGrouping=").append(grouping).append("\tsource=test\n");
        sb.append("#accession\tgroup_id\ttaxid\tlength\tmolecule\n");
        for (String r : rows) {
            sb.append(r).append('\n');
        }
        Files.writeString(f, sb.toString());
        return f;
    }

    @Test
    void groupsContigsByAssemblyAndLinesThemUpEndToEnd() throws Exception {
        Path f = writeTable("yes",
            "NC_1.1\tGCF_1.1\t562\t4000000\tNC_1.1",
            "NC_2.1\tGCF_1.1\t562\t100000\tNC_2.1",
            "NC_3.1\tGCF_1.1\t562\t500\tNC_3.1");          // shorter than the minimum contig length
        try {
            GenomeTable t = new GenomeTable(f.toString(), 2000, 100000);
            GenomeTable.Contig c1 = t.getContig("NC_1.1");
            GenomeTable.Contig c2 = t.getContig("NC_2.1");
            assertNotNull(c1);
            assertNotNull(c2);
            assertSame(c1.getGenome(), c2.getGenome());
            assertEquals("GCF_1.1", c1.getGenome().getId());
            assertEquals(GenomeTable.GROUPING_ASSEMBLY, c1.getGenome().getGrouping());
            assertEquals(4100000L, c1.getGenome().getLength(), "Short contig should be left out of L");
            assertEquals(2, c1.getGenome().getNumberOfContigs());
            assertNull(t.getContig("NC_3.1"), "Short contigs aren't placed");
            // 1-based position 1 on the second contig is genome position 4,000,000 (0-based)
            assertEquals(4000000L, c2.toGenomePosition(1));
            assertEquals(0, c1.getGenome().getLargestContig());
        } finally {
            Files.deleteIfExists(f);
        }
    }

    @Test
    void countsAMoleculeListedUnderTwoAccessionsOnce() throws Exception {
        Path f = writeTable("yes",
            "CP000001.1\tGCF_9.1\t562\t300000\tNC_000001.1",
            "NC_000001.1\tGCF_9.1\t562\t300000\tNC_000001.1");
        try {
            GenomeTable t = new GenomeTable(f.toString(), 2000, 100000);
            assertEquals(300000L, t.getContig("CP000001.1").getGenome().getLength());
            assertSame(t.getContig("CP000001.1").getGenome(), t.getContig("NC_000001.1").getGenome());
            assertEquals(1, t.getContig("NC_000001").getGenome().getNumberOfContigs());
        } finally {
            Files.deleteIfExists(f);
        }
    }

    @Test
    void ntStyleTableTreatsEachContigOnItsOwnAndDropsShortReferences() throws Exception {
        Path f = writeTable("no",
            "NZ_A.1\t-\t562\t5000000\tNZ_A.1",
            "NZ_B.1\t-\t562\t200000\tNZ_B.1",
            "X1.1\t-\t562\t1500\tX1.1");
        try {
            GenomeTable t = new GenomeTable(f.toString(), 2000, 100000);
            assertFalse(t.usesTaxidGrouping());
            assertDifferent(t.getContig("NZ_A.1").getGenome(), t.getContig("NZ_B.1").getGenome());
            assertEquals(GenomeTable.GROUPING_CONTIG, t.getContig("NZ_A.1").getGenome().getGrouping());
            assertNull(t.getContig("X1.1"));
            assertEquals(2, t.getNumberOfGenomes());
        } finally {
            Files.deleteIfExists(f);
        }
    }

    @Test
    void taxidGroupingOnlyWhenTheTableAllowsIt() throws Exception {
        Path f = writeTable("yes",
            "A.1\t-\t83333\t3000000\tA.1",
            "B.1\t-\t83333\t60000\tB.1");
        try {
            GenomeTable t = new GenomeTable(f.toString(), 2000, 100000);
            assertSame(t.getContig("A.1").getGenome(), t.getContig("B.1").getGenome());
            assertEquals(GenomeTable.GROUPING_TAXID, t.getContig("A.1").getGenome().getGrouping());
            assertEquals(3060000L, t.getContig("B.1").getGenome().getLength());
        } finally {
            Files.deleteIfExists(f);
        }
    }

    @Test
    void normalisesAccessionsFromBlastOutput() {
        assertEquals("NZ_CP012345", GenomeTable.normaliseAccession("NZ_CP012345.1"));
        assertEquals("NZ_CP012345", GenomeTable.normaliseAccession("gi|123|ref|NZ_CP012345.1|"));
        assertEquals("U00096", GenomeTable.normaliseAccession("gb|U00096.3|"));
        assertEquals("contig_7", GenomeTable.normaliseAccession("contig_7"));
        assertEquals("chr1.a", GenomeTable.normaliseAccession("chr1.a"));
    }

    private static void assertDifferent(Object a, Object b) {
        assertFalse(a == b, "Expected different objects");
    }

    @Test
    void organellesFormGenomesOfTheirOwnAndSmallGenomesKeepShortMolecules() throws Exception {
        Path f = Files.createTempFile("genometable", ".tsv");
        Files.writeString(f,
            "#MARTiGenomeTable\tversion=3\ttaxidGrouping=yes\tsource=test\n" +
            "NC_CHR1.1\tGCF_HUMAN\t9606\t3000000\tNC_CHR1.1\t-\n" +
            "NC_CHR2.1\tGCF_HUMAN\t9606\t2000000\tNC_CHR2.1\t-\n" +
            "NC_MT.1\tGCF_HUMAN\t9606\t16569\tNC_MT.1\tmitochondrion\n" +
            "NC_FLU1.1\tGCF_FLU\t11320\t2341\tNC_FLU1.1\t-\n" +
            "NC_FLU8.1\tGCF_FLU\t11320\t890\tNC_FLU8.1\t-\n" +
            "NC_PT.1\t-\t3702\t154478\tNC_PT.1\tplastid\n" +
            "NC_AT1.1\t-\t3702\t30000000\tNC_AT1.1\t-\n");
        try {
            GenomeTable t = new GenomeTable(f.toString(), 2000, 1000);
            GenomeTable.Genome nuclear = t.getContig("NC_CHR1.1").getGenome();
            GenomeTable.Genome mt = t.getContig("NC_MT.1").getGenome();
            assertFalse(nuclear == mt, "Mitochondrion kept apart from the nuclear genome");
            assertEquals(5000000L, nuclear.getLength());
            assertFalse(nuclear.isOrganelle());
            assertEquals("GCF_HUMAN:MT", mt.getId());
            assertEquals("mitochondrion", mt.getOrganelle());
            assertEquals(16569L, mt.getLength());
            // Segmented virus under 100 kb keeps its 890 bp segment
            assertEquals(2, t.getContig("NC_FLU8.1").getGenome().getNumberOfContigs());
            // Taxid-grouped plastid apart from the taxid-grouped nuclear sequences
            assertEquals("3702:PT", t.getContig("NC_PT.1").getGenome().getId());
            assertEquals("plastid", t.getContig("NC_PT.1").getGenome().getOrganelle());
            assertEquals(30000000L, t.getContig("NC_AT1.1").getGenome().getLength());
        } finally {
            Files.deleteIfExists(f);
        }
    }

    @Test
    void recordsSequenceTypesAndNames() throws Exception {
        Path f = Files.createTempFile("genometable", ".tsv");
        Files.writeString(f,
            "#MARTiGenomeTable\tversion=4\ttaxidGrouping=yes\tsource=test\n" +
            "NC_V1.1\tGCF_VIB\t666\t3000000\tNC_V1.1\tchromosome\tI\n" +
            "NC_V2.1\tGCF_VIB\t666\t1000000\tNC_V2.1\tchromosome\tII\n" +
            "NC_E1.1\tGCF_ECO\t562\t4600000\tNC_E1.1\tchromosome\tANONYMOUS\n" +
            "NC_EP.1\tGCF_ECO\t562\t100000\tNC_EP.1\tplasmid\tpO157\n" +
            "NC_OLD.1\tGCF_OLD\t1\t200000\tNC_OLD.1\t-\n");
        try {
            GenomeTable t = new GenomeTable(f.toString(), 2000, 1000);
            GenomeTable.Genome vib = t.getContig("NC_V2.1").getGenome();
            assertEquals("chromosome", vib.getSequenceType());
            assertEquals("I", vib.getContigLabel(0));
            assertEquals("II", vib.getContigLabel(1));
            assertEquals("chromosome", vib.getContigType(1));
            GenomeTable.Genome eco = t.getContig("NC_EP.1").getGenome();
            assertNull(eco.getSequenceType(), "Chromosome plus plasmid is described as sequences");
            assertEquals("plasmid", eco.getContigType(1));
            assertEquals("pO157", eco.getContigLabel(1));
            assertNull(eco.getContigLabel(0));
            // Tables without the new columns still load, with nothing known
            GenomeTable.Genome old = t.getContig("NC_OLD.1").getGenome();
            assertNull(old.getSequenceType());
            assertNull(old.getContigType(0));
        } finally {
            Files.deleteIfExists(f);
        }
    }
}
