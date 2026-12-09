/*
 * Author: Richard M. Leggett
 * © Copyright 2021-26 Earlham Institute
 */
package uk.ac.earlham.marti.spread;

import java.io.BufferedReader;
import java.io.File;
import java.io.IOException;
import java.util.function.Consumer;

/**
 * Opens a genome reference table, loading it into memory if that would use less than a set
 * amount of memory, and otherwise reading it from disk on demand.
 *
 * Memory use is estimated before loading: the number of rows (from the file size and the average
 * length of the first rows, or by counting rows in a gzipped table) times the measured memory used
 * per row. The table is read on demand if the estimate is at or above the threshold
 * (GenomeSpreadMaxTableMemory), or above half of the Java heap, so loading it can't run the engine
 * out of memory.
 */
public class GenomeTableLoader {
    /**
     * Java heap needed per table row to load a table into memory. Measured on a 64-bit JVM (Java 21)
     * with a 1 million row nt-style table (one genome per row, the worst case): about 360 bytes per
     * row are kept once loaded, and loading needs about 600 bytes per row at its peak (it failed
     * with a 550 MB heap and succeeded with 650 MB). The peak is used, so 2 GB allows about
     * 3.5 million rows. Assembly tables, where genomes have many rows, need less (about 160 bytes
     * per row kept).
     */
    public static final long BYTES_PER_ROW = 600;

    private static final int SAMPLE_ROWS = 20000;

    /**
     * Estimated number of data rows in a table.
     */
    public static long estimateRows(String filename) throws IOException {
        File f = new File(filename);
        if (filename.endsWith(".gz")) {
            // Can't estimate from the compressed size reliably, so count
            long rows = 0;
            try (BufferedReader br = GenomeTable.openReader(filename)) {
                String line;
                while ((line = br.readLine()) != null) {
                    if (!line.startsWith("#") && !line.isEmpty()) {
                        rows++;
                    }
                }
            }
            return rows;
        }

        long headerBytes = 0;
        long sampleBytes = 0;
        long sampleRows = 0;
        try (BufferedReader br = GenomeTable.openReader(filename)) {
            String line;
            while ((line = br.readLine()) != null && sampleRows < SAMPLE_ROWS) {
                if (line.startsWith("#")) {
                    headerBytes += line.length() + 1;
                } else if (!line.isEmpty()) {
                    sampleBytes += line.length() + 1;
                    sampleRows++;
                }
            }
            if (line == null) {
                // Read the whole file
                return sampleRows;
            }
        }
        if (sampleRows == 0) {
            return 0;
        }
        double meanRowBytes = (double)sampleBytes / sampleRows;
        return (long)Math.ceil((f.length() - headerBytes) / meanRowBytes);
    }

    public static long estimateMemory(long rows) {
        return rows * BYTES_PER_ROW;
    }

    static String formatBytes(long bytes) {
        if (bytes >= (1L << 30)) {
            return String.format("%.1f GB", bytes / (double)(1L << 30));
        } else if (bytes >= (1L << 20)) {
            return String.format("%.0f MB", bytes / (double)(1L << 20));
        }
        return String.format("%.0f KB", bytes / 1024.0);
    }

    /**
     * Parse a memory size such as "2G", "500M", "2048" (MB if no unit), "1.5G".
     *
     * @return size in bytes
     */
    public static long parseSize(String s) {
        String t = s.trim().toUpperCase();
        if (t.endsWith("B")) {
            t = t.substring(0, t.length() - 1);
        }
        double multiplier = 1L << 20;   // MB by default
        if (t.endsWith("G")) {
            multiplier = 1L << 30;
            t = t.substring(0, t.length() - 1);
        } else if (t.endsWith("M")) {
            t = t.substring(0, t.length() - 1);
        } else if (t.endsWith("K")) {
            multiplier = 1L << 10;
            t = t.substring(0, t.length() - 1);
        }
        return (long)(Double.parseDouble(t.trim()) * multiplier);
    }

    /**
     * Open a table.
     *
     * @param filename            table file
     * @param minContigLength     contigs shorter than this are left out of genomes
     * @param minReferenceLength  genomes shorter than this are dropped
     * @param maxMemory           load into memory only if the estimate is below this many bytes
     * @param maxHeap             Java heap available (Runtime.maxMemory()); the table is also read on
     *                            demand if the estimate is above half of this
     * @param log                 receives one-line messages explaining the choice
     */
    public static GenomeLookup open(String filename, long minContigLength, long minReferenceLength,
                                    long maxMemory, long maxHeap, Consumer<String> log) throws IOException {
        long rows = estimateRows(filename);
        long estimate = estimateMemory(rows);
        long heapLimit = maxHeap / 2;
        boolean tooBig = estimate >= maxMemory;
        boolean tooBigForHeap = estimate > heapLimit;

        log.accept("Genome reference table has about " + rows + " rows; loading it would use about " +
                   formatBytes(estimate) + " (limit " + formatBytes(maxMemory) + ", Java heap " + formatBytes(maxHeap) + ")");

        if (!tooBig && !tooBigForHeap) {
            log.accept("Loading genome reference table into memory");
            return new GenomeTable(filename, minContigLength, minReferenceLength);
        }

        String why = tooBig ? "at or above GenomeSpreadMaxTableMemory" : "more than half the Java heap";
        if (filename.endsWith(".gz")) {
            log.accept("Warning: genome reference table is " + why + ", but a gzipped table can't be read on demand. " +
                       "Loading it into memory anyway; uncompress it to let MARTi read it from disk instead.");
            return new GenomeTable(filename, minContigLength, minReferenceLength);
        }
        try {
            GenomeTableIndex index = new GenomeTableIndex(filename, minContigLength, minReferenceLength);
            log.accept("Genome reference table estimate is " + why + ", so reading it from disk on demand");
            return index;
        } catch (IOException e) {
            log.accept("Warning: genome reference table is " + why + ", but can't be read on demand (" + e.getMessage() +
                       "). Loading it into memory anyway.");
            return new GenomeTable(filename, minContigLength, minReferenceLength);
        }
    }
}
