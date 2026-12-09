package uk.ac.earlham.marti.core;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class ReadStatisticsTest {
    @Test
    void keepsLengthAndQualityForPassReads() {
        ReadStatistics rs = new ReadStatistics(null);
        rs.addRead(0, "r1", 1234, 13.5, true);
        rs.addReadLength(0, "r2", 500, true);
        rs.addRead(0, "r3", 800, 6.0, false);
        assertEquals(1234, rs.getReadLength(0, "r1", true));
        assertEquals(13.5, rs.getReadQuality(0, "r1"), 1e-6);
        assertTrue(Double.isNaN(rs.getReadQuality(0, "r2")));
        assertTrue(Double.isNaN(rs.getReadQuality(0, "missing")));
        assertTrue(Double.isNaN(rs.getReadQuality(5, "r1")));
        assertEquals(800, rs.getReadLength(0, "r3", false));
        assertEquals(1234, rs.getMaxLength(0, true));
        assertEquals(1234, rs.getN50(0, true));
    }
}
