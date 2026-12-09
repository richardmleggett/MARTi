package uk.ac.earlham.lcaparse;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class HitTargetCoordinatesTest {

    @Test
    void samReferenceLengthComesFromTheCigar() {
        assertEquals(100, SAMHit.getReferenceLengthFromCigar("100M"));
        // Soft clips and insertions don't use reference bases; deletions and skips do
        assertEquals(110, SAMHit.getReferenceLengthFromCigar("5S50M3I40M10D10M7S"));
        assertEquals(30, SAMHit.getReferenceLengthFromCigar("10=5X15="));
        assertEquals(0, SAMHit.getReferenceLengthFromCigar("*"));
    }
}
