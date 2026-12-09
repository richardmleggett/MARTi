package uk.ac.earlham.marti.spread;

import org.junit.jupiter.api.Test;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Random;

import static org.junit.jupiter.api.Assertions.*;

class GenomeCoverageTest {

    private static GenomeTable.Genome genome(long... contigLengths) throws Exception {
        Path f = Files.createTempFile("genometable", ".tsv");
        StringBuilder sb = new StringBuilder("#MARTiGenomeTable\tversion=1\ttaxidGrouping=no\n");
        for (int i=0; i<contigLengths.length; i++) {
            sb.append("C").append(i).append(".1\tG1\t1\t").append(contigLengths[i]).append("\tC").append(i).append(".1\n");
        }
        Files.writeString(f, sb.toString());
        try {
            return new GenomeTable(f.toString(), 1, 1).getContig("C0.1").getGenome();
        } finally {
            Files.deleteIfExists(f);
        }
    }

    @Test
    void expectedFilledBinsFollowsTheOccupancyFormula() {
        assertEquals(0.0, GenomeCoverage.expectedBinsOccupied(1000, 0), 1e-9);
        assertEquals(1.0, GenomeCoverage.expectedBinsOccupied(1000, 1), 1e-9);
        assertEquals(1000 * (1 - Math.pow(0.999, 57)), GenomeCoverage.expectedBinsOccupied(1000, 57), 1e-9);
        // Many reads fill nearly every bin
        assertTrue(GenomeCoverage.expectedBinsOccupied(1000, 20000) > 999.9);
    }

    @Test
    void shortGenomesGetFewerBins() throws Exception {
        assertEquals(1000, new GenomeCoverage(genome(5000000), 1000, 1000).getNumberOfBins());
        assertEquals(150, new GenomeCoverage(genome(150000), 1000, 1000).getNumberOfBins());
        // Default minimum bin width of 100 bp gives a mitochondrial genome 165 bins
        assertEquals(165, new GenomeCoverage(genome(16569), 1000, 100).getNumberOfBins());
    }

    @Test
    void evenlySpreadReadsScoreNearOneAndClusteredReadsScoreLow() throws Exception {
        GenomeTable.Genome g = genome(5000000);
        Random random = new Random(42);

        GenomeCoverage even = new GenomeCoverage(g, 1000, 1000);
        for (int i=0; i<50; i++) {
            even.addRead(0, (long)(random.nextDouble() * 5000000), 1000);
        }
        assertEquals(50, even.getReads());
        assertTrue(even.getSpreadRatio() > 0.9, "Random reads should score about 1, got " + even.getSpreadRatio());

        GenomeCoverage clustered = new GenomeCoverage(g, 1000, 1000);
        for (int i=0; i<50; i++) {
            // All reads in two 5 kb regions (two bins)
            clustered.addRead(0, (i % 2 == 0 ? 1000000 : 3000000) + random.nextInt(4000), 1000);
        }
        assertEquals(2, clustered.getBinsOccupied());
        assertTrue(clustered.getSpreadRatio() < 0.1, "Clustered reads should score low, got " + clustered.getSpreadRatio());
    }

    @Test
    void sparseAndDenseCountsAgree() throws Exception {
        GenomeTable.Genome g = genome(200000);   // 200 bins
        GenomeCoverage gc = new GenomeCoverage(g, 1000, 1000);
        int[] expected = new int[200];
        Random random = new Random(1);
        for (int i=0; i<500; i++) {
            long pos = (long)(random.nextDouble() * 200000);
            expected[(int)(pos * 200 / 200000)]++;
            gc.addRead(0, pos, 1000);
            assertArrayEquals(expected, gc.getBinCounts());
        }
    }

    @Test
    void tracksReadsPerContig() throws Exception {
        GenomeTable.Genome g = genome(4000000, 100000, 50000);
        GenomeCoverage gc = new GenomeCoverage(g, 1000, 1000);
        gc.addRead(0, 10, 1000);
        gc.addRead(0, 3000000, 1000);
        gc.addRead(2, g.getContigOffset(2) + 5, 1000);
        assertEquals(2, gc.getContigsHit());
        assertEquals(2, gc.getContigReads(0));
        assertEquals(0, gc.getContigReads(1));
        assertEquals(1, gc.getContigReads(2));
        // Position past the end of the genome is clamped into the last bin
        gc.addRead(2, g.getLength() + 100, 1000);
        assertEquals(1, gc.getBinCounts()[gc.getNumberOfBins() - 1]);
    }

    @Test
    void edgeCorrectionKeepsGenuineReadsOnASmallGenomeNearOne() throws Exception {
        // 16.5 kb mitochondrion, 5 kb alignments placed at random: midpoints can only fall in the
        // middle 11.5 kb, so without the correction the ratio would be well below 1
        GenomeTable.Genome g = genome(16569);
        Random random = new Random(11);
        double total = 0;
        for (int trial=0; trial<200; trial++) {
            GenomeCoverage gc = new GenomeCoverage(g, 1000, 100);
            for (int i=0; i<40; i++) {
                long start = (long)(random.nextDouble() * (16569 - 5000));
                gc.addRead(0, start + 2500, 5000);
            }
            assertEquals(5000.0, gc.getMeanAlignedLength(), 1e-9);
            assertTrue(gc.isInformative());
            total += gc.getSpreadRatio();
        }
        double mean = total / 200;
        assertTrue(mean > 0.93 && mean < 1.07, "Mean ratio " + mean);
        double uncorrected = new GenomeCoverage(g, 1000, 100).getNumberOfBins();
        assertTrue(GenomeCoverage.expectedBinsOccupied(uncorrected, 40) > GenomeCoverage.expectedBinsOccupied(165 * 11569.0 / 16569, 40));
    }

    @Test
    void readsLongerThanHalfTheGenomeAreNotInformative() throws Exception {
        GenomeTable.Genome g = genome(16569);
        GenomeCoverage gc = new GenomeCoverage(g, 1000, 100);
        for (int i=0; i<20; i++) {
            gc.addRead(0, 8000 + i, 12000);
        }
        assertFalse(gc.isInformative());
    }

    @Test
    void edgeCorrectionIsNegligibleForBacterialGenomes() throws Exception {
        GenomeTable.Genome g = genome(5000000);
        GenomeCoverage gc = new GenomeCoverage(g, 1000, 1000);
        for (int i=0; i<50; i++) {
            gc.addRead(0, i * 100000L, 8000);
        }
        assertEquals(1000 * 4992000.0 / 5000000, gc.getEffectiveBins(), 1e-6);
        assertEquals(GenomeCoverage.expectedBinsOccupied(1000, 50), gc.getBinsExpected(), 0.1);
    }
}
