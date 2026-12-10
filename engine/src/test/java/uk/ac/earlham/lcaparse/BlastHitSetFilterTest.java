package uk.ac.earlham.lcaparse;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Tests that LCA identity/length/coverage thresholds are applied to each BLAST
 * alignment before the best hit is chosen, so that classification does not
 * depend on BLAST row order.
 */
class BlastHitSetFilterTest {
    private static final String READ = "read1";

    // scorePercent 90, minIdentity 75, minQueryCoverage 0, minCombined 0, minLength 150
    private static LCAParseOptions options() {
        return options(0, 0);
    }

    private static LCAParseOptions options(int minCov, int minCombined) {
        return new LCAParseOptions("", "", "nanook", false, 20, 90, 75, minCov, minCombined, 150, 0);
    }

    // NanoOK 13-column format:
    // qseqid sseqid pident length mismatch gapopen qstart qend sstart send evalue bitscore staxids
    private static BlastHit hit(String target, double identity, int length, double bitscore, String eValue, long taxon) {
        String line = String.join("\t", READ, target, Double.toString(identity), Integer.toString(length),
                "0", "0", "1", Integer.toString(length), "1", Integer.toString(length),
                eValue, Double.toString(bitscore), Long.toString(taxon));
        return new BlastHit(null, null, line, LCAParseOptions.FORMAT_NANOOK, false, false);
    }

    // NanoOK 14-column format with qcovs
    private static BlastHit hitWithCoverage(String target, double identity, int length, double bitscore, double qcov) {
        String line = String.join("\t", READ, target, Double.toString(identity), Integer.toString(length),
                "0", "0", "1", Integer.toString(length), "1", Integer.toString(length),
                "1e-30", Double.toString(bitscore), Double.toString(qcov), "8932");
        return new BlastHit(null, null, line, LCAParseOptions.FORMAT_NANOOK, false, false);
    }

    private static BlastHitSet build(LCAParseOptions o, List<BlastHit> hits) {
        BlastHitSet set = new BlastHitSet(READ, o);
        set.setKeepRejectedAlignments();
        for (BlastHit h : hits) {
            set.addAlignment(h);
        }
        return set;
    }

    private static BlastHitSet build(List<BlastHit> hits) {
        return build(options(), hits);
    }

    private static Set<String> targets(BlastHitSet set) {
        Set<String> t = new HashSet<String>();
        for (int i = 0; i < set.getNumberOfAlignments(); i++) {
            t.add(set.getAlignment(i).getTargetName());
        }
        return t;
    }

    // The read from Ned's email: two Columba livia hits, identical bit score and E-value
    private static BlastHit pigeonFailing() {
        return hit("pigeonA", 72.707, 458, 134, "2.98e-26", 8932);
    }

    private static BlastHit pigeonPassing() {
        return hit("pigeonB", 78.378, 222, 134, "2.98e-26", 8932);
    }

    @Test
    void equalScoresOnePassingOneFailingPassingHitWinsInEitherOrder() {
        BlastHitSet failingFirst = build(Arrays.asList(pigeonFailing(), pigeonPassing()));
        BlastHitSet passingFirst = build(Arrays.asList(pigeonPassing(), pigeonFailing()));

        for (BlastHitSet set : Arrays.asList(failingFirst, passingFirst)) {
            assertTrue(set.hasGoodAlignment());
            assertEquals(Set.of("pigeonB"), targets(set));
            assertEquals(78.378, set.getBestIdentity(), 1e-9);
            assertEquals(1, set.getRejectedAlignments().size());
            assertEquals("pigeonA", set.getRejectedAlignments().get(0).getTargetName());
        }
    }

    @Test
    void equalScoresBothPassingBothContributeToLCA() {
        BlastHitSet set = build(Arrays.asList(
                hit("pigeon", 80.0, 300, 134, "2.98e-26", 8932),
                hit("dove", 79.0, 310, 134, "2.98e-26", 8933)));

        assertTrue(set.hasGoodAlignment());
        assertEquals(Set.of("pigeon", "dove"), targets(set));
    }

    @Test
    void higherScoringHitFailsButLowerScoringHitPasses() {
        // 150 is below 90% of 200, so under the old behaviour the passing hit was
        // discarded by the bit-score threshold and the read was rejected
        BlastHitSet set = build(Arrays.asList(
                hit("highScoreLowId", 70.0, 600, 200, "1e-50", 1),
                hit("lowerScorePasses", 85.0, 200, 150, "1e-35", 2)));

        assertTrue(set.hasGoodAlignment());
        assertEquals(Set.of("lowerScorePasses"), targets(set));
        assertEquals(150, set.getBestBitscore(), 1e-9);
    }

    @Test
    void scoreWindowIsMeasuredFromBestEligibleHit() {
        BlastHitSet set = build(Arrays.asList(
                hit("failsTop", 70.0, 600, 200, "1e-50", 1),
                hit("best", 85.0, 200, 150, "1e-35", 2),
                hit("withinWindow", 84.0, 190, 140, "1e-33", 3),   // >= 135
                hit("belowWindow", 90.0, 160, 130, "1e-30", 4)));  // < 135

        assertEquals(Set.of("best", "withinWindow"), targets(set));
    }

    @Test
    void failingHitWithinScoreWindowDoesNotContribute() {
        BlastHitSet set = build(Arrays.asList(
                hit("best", 90.0, 400, 200, "1e-50", 1),
                hit("tooShort", 95.0, 100, 195, "1e-49", 2),
                hit("lowIdentity", 70.0, 500, 190, "1e-48", 3)));

        assertEquals(Set.of("best"), targets(set));
        assertEquals(2, set.getRejectedAlignments().size());
    }

    @Test
    void noHitsPassReadRemainsUnassigned() {
        BlastHitSet set = build(Arrays.asList(
                hit("lowIdentity", 70.0, 500, 200, "1e-50", 1),
                hit("tooShort", 95.0, 100, 190, "1e-48", 2)));

        assertFalse(set.hasGoodAlignment());
        assertEquals(0, set.getNumberOfAlignments());
        assertEquals(2, set.getRejectedAlignments().size());
    }

    @Test
    void queryCoverageAndCombinedScoreAppliedPerAlignment() {
        BlastHitSet coverage = build(options(80, 0), Arrays.asList(
                hitWithCoverage("lowCoverage", 90.0, 300, 200, 50.0),
                hitWithCoverage("goodCoverage", 85.0, 300, 200, 95.0)));
        assertTrue(coverage.hasGoodAlignment());
        assertEquals(Set.of("goodCoverage"), targets(coverage));

        BlastHitSet combined = build(options(0, 170), Arrays.asList(
                hitWithCoverage("lowCombined", 80.0, 300, 200, 85.0),    // 165
                hitWithCoverage("highCombined", 78.0, 300, 200, 95.0))); // 173
        assertTrue(combined.hasGoodAlignment());
        assertEquals(Set.of("highCombined"), targets(combined));
    }

    @Test
    void reversingBlastRowOrderGivesIdenticalResult() {
        List<BlastHit> hits = new ArrayList<BlastHit>(Arrays.asList(
                pigeonFailing(),
                pigeonPassing(),
                hit("dove", 76.0, 300, 134, "2.98e-26", 8933),
                hit("shortTie", 95.0, 120, 134, "2.98e-26", 8934),
                hit("lowerPasses", 80.0, 250, 125, "1e-24", 8935),
                hit("tooLow", 90.0, 250, 100, "1e-18", 8936)));

        BlastHitSet forward = build(hits);
        List<BlastHit> reversed = new ArrayList<BlastHit>(hits);
        Collections.reverse(reversed);
        BlastHitSet backward = build(reversed);

        assertTrue(forward.hasGoodAlignment());
        assertEquals(forward.hasGoodAlignment(), backward.hasGoodAlignment());
        assertEquals(targets(forward), targets(backward));
        assertEquals(Set.of("pigeonB", "dove", "lowerPasses"), targets(forward));
        assertEquals(forward.getBestBitscore(), backward.getBestBitscore(), 1e-9);
        assertEquals(forward.getBestIdentity(), backward.getBestIdentity(), 1e-9);
    }

    @Test
    void identityTieBreakDoesNotOverrideBetterEValue() {
        BlastHitSet set = build(Arrays.asList(
                hit("betterEValue", 80.0, 300, 134, "1e-30", 1),
                hit("worseEValueHigherId", 90.0, 300, 134, "1e-26", 2)));

        assertEquals(80.0, set.getBestIdentity(), 1e-9);
    }

    @Test
    void filtersCanBeDisabledForWalkOut() {
        BlastHitSet set = new BlastHitSet(READ, options(), false);
        set.addAlignment(pigeonFailing());
        set.addAlignment(pigeonPassing());

        assertEquals(Set.of("pigeonA", "pigeonB"), targets(set));
    }
}
