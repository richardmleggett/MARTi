/*
 * Author: Richard M. Leggett
 * © Copyright 2021-26 Earlham Institute
 */
package uk.ac.earlham.marti.spread;

import java.io.File;
import java.io.IOException;
import java.io.RandomAccessFile;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.function.Function;

/**
 * Reads a genome reference table from disk on demand, for tables too large to load into memory.
 *
 * Needs a version 2 table, as written by scripts/build_genome_table.py: rows sorted by normalised
 * accession (header sortedBy=normalisedAccession) and a companion groups file listing the contigs of
 * every genome made of more than one sequence, sorted by genome key. An accession is found with a
 * binary search of the table, and its genome's contigs with a binary search of the groups file. Each
 * answer is cached, so a reference is only looked up on disk the first time a read hits it.
 *
 * Gives the same genomes, in the same contig order, as loading the table with GenomeTable.
 */
public class GenomeTableIndex implements GenomeLookup {
    private final GenomeTable.Header header;
    private final SortedTextFile table;
    private final SortedTextFile groups;
    private final long minContigLength;
    private final long minReferenceLength;
    // Caches. A null value means looked up and not found (or dropped).
    private final HashMap<String, GenomeTable.Contig> contigCache = new HashMap<String, GenomeTable.Contig>();
    private final HashMap<String, GenomeTable.Genome> genomeCache = new HashMap<String, GenomeTable.Genome>();
    private long diskLookups = 0;

    /**
     * @param filename  table file (must not be gzipped)
     */
    public GenomeTableIndex(String filename, long minContigLength, long minReferenceLength) throws IOException {
        this.minContigLength = minContigLength;
        this.minReferenceLength = minReferenceLength;
        header = GenomeTable.readHeader(filename);
        if (!header.isSortedByNormalisedAccession()) {
            throw new IOException("table isn't sorted for on-demand reading (rebuild it with the current build_genome_table.py)");
        }
        if (header.getGroupsFile() == null) {
            throw new IOException("table header doesn't name a groups file (rebuild it with the current build_genome_table.py)");
        }
        File groupsFile = new File(header.getGroupsFile());
        if (!groupsFile.isAbsolute()) {
            groupsFile = new File(new File(filename).getAbsoluteFile().getParentFile(), header.getGroupsFile());
        }
        if (!groupsFile.exists()) {
            throw new IOException("groups file " + groupsFile + " not found (it must be kept next to the table)");
        }
        table = new SortedTextFile(filename);
        groups = new SortedTextFile(groupsFile.getPath());
    }

    private static String firstField(String line) {
        int tab = line.indexOf('\t');
        return tab < 0 ? line : line.substring(0, tab);
    }

    private static final Function<String, String> TABLE_KEY = line -> GenomeTable.normaliseAccession(firstField(line));
    private static final Function<String, String> GROUP_KEY = GenomeTableIndex::firstField;

    public synchronized GenomeTable.Contig getContig(String accession) {
        String key = GenomeTable.normaliseAccession(accession);
        if (contigCache.containsKey(key)) {
            return contigCache.get(key);
        }

        GenomeTable.Contig contig = null;
        try {
            diskLookups++;
            String line = table.find(key, TABLE_KEY);
            if (line != null) {
                contig = contigFromRow(line.split("\t"));
            }
        } catch (IOException e) {
            System.out.println("Warning: error reading genome reference table: " + e.getMessage());
        }
        contigCache.put(key, contig);
        return contig;
    }

    private GenomeTable.Contig contigFromRow(String[] f) throws IOException {
        if (f.length < 4) {
            return null;
        }
        long length;
        try {
            length = Long.parseLong(f[3].trim());
        } catch (NumberFormatException e) {
            return null;
        }
        String accession = f[0].trim();
        String molecule = (f.length > 4 && !f[4].trim().isEmpty()) ? f[4].trim() : accession;
        String kind = GenomeTable.parseKind(f);
        String groupKey = GenomeTable.groupKey(f[1].trim(), f[2].trim(), molecule, header.usesTaxidGrouping(), kind);

        GenomeTable.Genome genome;
        if (genomeCache.containsKey(groupKey)) {
            genome = genomeCache.get(groupKey);
        } else {
            genome = loadGenome(groupKey, molecule, length, kind, GenomeTable.parseType(f), GenomeTable.parseName(f));
            genomeCache.put(groupKey, genome);
        }
        if (genome == null) {
            return null;
        }
        int index = GenomeTable.indexOfMolecule(genome, molecule);
        return index < 0 ? null : new GenomeTable.Contig(genome, index);
    }

    private GenomeTable.Genome loadGenome(String groupKey, String molecule, long length, String kind,
                                          String type, String label) throws IOException {
        ArrayList<String> molecules = new ArrayList<String>();
        ArrayList<Long> lengths = new ArrayList<Long>();
        ArrayList<String> types = new ArrayList<String>();
        ArrayList<String> labels = new ArrayList<String>();

        // Genomes of more than one molecule are listed in the groups file:
        // key, molecule, length, [kind], [name] - the same layout as table columns 0, 4, 3, 5, 6
        for (String line : groups.findAll(groupKey, GROUP_KEY)) {
            String[] f = line.split("\t");
            if (f.length >= 3 && !molecules.contains(f[1])) {
                try {
                    lengths.add(Long.parseLong(f[2].trim()));
                    molecules.add(f[1]);
                    String[] asRow = new String[] {f[1], "", "", f[2], f[1],
                                                   f.length > 3 ? f[3] : "-", f.length > 4 ? f[4] : "-"};
                    types.add(GenomeTable.parseType(asRow));
                    labels.add(GenomeTable.parseName(asRow));
                } catch (NumberFormatException e) {
                    // skip
                }
            }
        }
        if (molecules.isEmpty()) {
            molecules.add(molecule);
            lengths.add(length);
            types.add(type);
            labels.add(label);
        }

        return GenomeTable.makeGenome(groupKey, molecules, lengths, types, labels, minContigLength, minReferenceLength, kind);
    }

    public String getSource() {
        return header.getSource();
    }

    public synchronized String describe() {
        return "on demand from disk: " + contigCache.size() + " accessions looked up so far (" + diskLookups + " disk lookups)";
    }

    /**
     * A text file whose data lines (after any lines starting with '#') are sorted by a key, read
     * with binary searches over byte positions.
     */
    static class SortedTextFile {
        private final RandomAccessFile file;
        private final long dataStart;
        private final long length;
        private final byte[] buffer = new byte[8192];

        SortedTextFile(String filename) throws IOException {
            file = new RandomAccessFile(filename, "r");
            length = file.length();
            long pos = 0;
            while (pos < length) {
                ReadLine r = readLineAt(pos);
                if (!r.text.startsWith("#")) {
                    break;
                }
                pos = r.next;
            }
            dataStart = pos;
        }

        private static class ReadLine {
            String text;
            long next;
        }

        /**
         * Read the line starting at pos (without its line ending).
         */
        private ReadLine readLineAt(long pos) throws IOException {
            StringBuilder sb = new StringBuilder();
            long p = pos;
            ReadLine r = new ReadLine();
            while (p < length) {
                file.seek(p);
                int n = file.read(buffer, 0, (int)Math.min(buffer.length, length - p));
                if (n <= 0) {
                    break;
                }
                for (int i=0; i<n; i++) {
                    if (buffer[i] == '\n') {
                        sb.append(new String(buffer, 0, i, StandardCharsets.US_ASCII));
                        r.next = p + i + 1;
                        r.text = stripCR(sb.toString());
                        return r;
                    }
                }
                sb.append(new String(buffer, 0, n, StandardCharsets.US_ASCII));
                p += n;
            }
            r.next = length;
            r.text = stripCR(sb.toString());
            return r;
        }

        private static String stripCR(String s) {
            return s.endsWith("\r") ? s.substring(0, s.length() - 1) : s;
        }

        /**
         * Start of the first data line that starts at or after pos (length if none).
         */
        private long nextLineStart(long pos) throws IOException {
            if (pos <= dataStart) {
                return dataStart;
            }
            long p = pos - 1;
            while (p < length) {
                file.seek(p);
                int n = file.read(buffer, 0, (int)Math.min(buffer.length, length - p));
                if (n <= 0) {
                    break;
                }
                for (int i=0; i<n; i++) {
                    if (buffer[i] == '\n') {
                        return p + i + 1;
                    }
                }
                p += n;
            }
            return length;
        }

        /**
         * Start of the first data line whose key is >= key (length if none). Binary search over byte
         * positions: "the first line starting at or after pos has key >= target" can only change from
         * false to true as pos grows, because the lines are sorted.
         */
        private long lowerBound(String key, Function<String, String> keyOf) throws IOException {
            long lo = dataStart;
            long hi = length;
            while (lo < hi) {
                long mid = lo + (hi - lo) / 2;
                long ls = nextLineStart(mid);
                boolean atOrAfter = (ls >= length) || keyOf.apply(readLineAt(ls).text).compareTo(key) >= 0;
                if (atOrAfter) {
                    hi = mid;
                } else {
                    lo = mid + 1;
                }
            }
            return nextLineStart(lo);
        }

        /**
         * @return the first data line with this key, or null
         */
        synchronized String find(String key, Function<String, String> keyOf) throws IOException {
            long ls = lowerBound(key, keyOf);
            if (ls >= length) {
                return null;
            }
            String line = readLineAt(ls).text;
            return keyOf.apply(line).equals(key) ? line : null;
        }

        /**
         * @return every data line with this key, in file order
         */
        synchronized ArrayList<String> findAll(String key, Function<String, String> keyOf) throws IOException {
            ArrayList<String> lines = new ArrayList<String>();
            long pos = lowerBound(key, keyOf);
            while (pos < length) {
                ReadLine r = readLineAt(pos);
                if (!keyOf.apply(r.text).equals(key)) {
                    break;
                }
                lines.add(r.text);
                pos = r.next;
            }
            return lines;
        }
    }
}
