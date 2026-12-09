/*
 * Author: Richard M. Leggett
 * © Copyright 2021-26 Earlham Institute
 */
package uk.ac.earlham.marti.spread;

import java.io.BufferedReader;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.GZIPInputStream;

/**
 * Reference table used by the genome spread measure: which genome each reference sequence
 * (contig) belongs to, and where it sits when the genome's contigs are lined up end to end.
 * This class loads the whole table into memory; GenomeTableIndex reads a large one on demand,
 * and GenomeTableLoader chooses between them.
 *
 * The table is built ahead of time by scripts/build_genome_table.py. Format (tab-separated):
 * <pre>
 * #MARTiGenomeTable  version=3  taxidGrouping=yes|no  sortedBy=normalisedAccession  groups=file  source=...
 * #accession  group_id  taxid  length  [molecule]  [kind]  [name]
 * </pre>
 * group_id is "-" when unknown. molecule (optional) names the sequence an accession stands for,
 * so a molecule listed under both a GenBank and a RefSeq accession is only counted once.
 * kind (optional) is "mitochondrion" or "plastid" for organelle sequences, which form a genome of
 * their own rather than joining the nuclear genome of the same assembly or taxon: organelles are
 * present in many copies per cell, so their reads would make the nuclear genome look clustered.
 * kind may also be "chromosome" or "plasmid", and name (optional) is the sequence's short name such
 * as "1", "X" or "pO157". Both are only used to describe genomes in the output.
 * Contigs of a genome are lined up in the order they first appear in the file.
 *
 * Contigs are grouped into genomes in this order of preference:
 * <ol>
 * <li>by group_id (an assembly accession), when given;</li>
 * <li>by strain-level taxid, if the table header says taxidGrouping=yes;</li>
 * <li>otherwise each contig is a genome on its own.</li>
 * </ol>
 * Contigs shorter than the minimum contig length are left out of the genome, unless the genome is
 * small (under SMALL_GENOME_LENGTH, e.g. a segmented virus or an organelle), where every molecule
 * is kept. Genomes whose remaining length is below the minimum reference length are dropped.
 */
public class GenomeTable implements GenomeLookup {
    public static final String GROUPING_ASSEMBLY = "assembly";
    public static final String GROUPING_TAXID = "taxid";
    public static final String GROUPING_CONTIG = "contig";
    public static final String KIND_MITOCHONDRION = "mitochondrion";
    public static final String KIND_PLASTID = "plastid";
    public static final String TYPE_CHROMOSOME = "chromosome";
    public static final String TYPE_PLASMID = "plasmid";
    /** Genomes shorter than this keep all their molecules, however short. */
    public static final long SMALL_GENOME_LENGTH = 100000;

    private final HashMap<String, Contig> contigs = new HashMap<String, Contig>();
    private Header header = new Header();
    private int nGenomes = 0;
    
    /**
     * The table's header line:
     * #MARTiGenomeTable  version=2  taxidGrouping=yes|no  sortedBy=normalisedAccession  groups=file  source=...
     */
    public static class Header {
        boolean taxidGrouping = false;
        boolean sortedByNormalisedAccession = false;
        String groupsFile = null;
        String source = "";
        
        /**
         * @return true if the line was a table header line
         */
        boolean parse(String line) {
            if (!line.startsWith("#MARTiGenomeTable")) {
                return false;
            }
            for (String token : line.split("\t")) {
                if (token.equalsIgnoreCase("taxidGrouping=yes")) {
                    taxidGrouping = true;
                } else if (token.equalsIgnoreCase("sortedBy=normalisedAccession")) {
                    sortedByNormalisedAccession = true;
                } else if (token.startsWith("groups=")) {
                    groupsFile = token.substring(7).trim();
                } else if (token.startsWith("source=")) {
                    source = token.substring(7);
                }
            }
            return true;
        }
        
        public boolean usesTaxidGrouping() { return taxidGrouping; }
        public boolean isSortedByNormalisedAccession() { return sortedByNormalisedAccession; }
        public String getGroupsFile() { return groupsFile; }
        public String getSource() { return source; }
    }
    
    /**
     * Read just the header of a table.
     */
    public static Header readHeader(String filename) throws IOException {
        Header h = new Header();
        try (BufferedReader br = openReader(filename)) {
            String line;
            while ((line = br.readLine()) != null && line.startsWith("#")) {
                h.parse(line);
            }
        }
        return h;
    }
    
    /**
     * Organelle kind from the table's kind column: KIND_MITOCHONDRION, KIND_PLASTID or null.
     */
    static String parseKind(String[] f) {
        if (f.length > 5) {
            String k = f[5].trim();
            if (k.equalsIgnoreCase(KIND_MITOCHONDRION)) {
                return KIND_MITOCHONDRION;
            } else if (k.equalsIgnoreCase(KIND_PLASTID)) {
                return KIND_PLASTID;
            }
        }
        return null;
    }
    
    /**
     * Sequence type from the table's kind column: TYPE_CHROMOSOME, TYPE_PLASMID, KIND_MITOCHONDRION,
     * KIND_PLASTID or null.
     */
    static String parseType(String[] f) {
        String organelle = parseKind(f);
        if (organelle != null) {
            return organelle;
        }
        if (f.length > 5) {
            String k = f[5].trim();
            if (k.equalsIgnoreCase(TYPE_CHROMOSOME)) {
                return TYPE_CHROMOSOME;
            } else if (k.equalsIgnoreCase(TYPE_PLASMID)) {
                return TYPE_PLASMID;
            }
        }
        return null;
    }
    
    /**
     * Sequence name from the table's name column, or null.
     */
    static String parseName(String[] f) {
        if (f.length > 6) {
            String n = f[6].trim();
            // NCBI assembly reports use ANONYMOUS / unnamed for sequences with no name
            if (!n.isEmpty() && !n.equals("-") && !n.equalsIgnoreCase("na") && !n.equalsIgnoreCase("anonymous") &&
                !n.equalsIgnoreCase("unnamed") && !n.equalsIgnoreCase("unknown")) {
                return n;
            }
        }
        return null;
    }
    
    /**
     * Key of the genome a row belongs to, prefixed by its type: "a:" assembly, "t:" taxid, "c:" contig.
     * Organelles get a key of their own (suffix ":MT" or ":PT").
     * Must match group_key() in scripts/build_genome_table.py.
     */
    static String groupKey(String group, String taxid, String molecule, boolean taxidGrouping, String kind) {
        String suffix = "";
        if (KIND_MITOCHONDRION.equals(kind)) {
            suffix = ":MT";
        } else if (KIND_PLASTID.equals(kind)) {
            suffix = ":PT";
        }
        if (!group.equals("-") && !group.isEmpty()) {
            return "a:" + group + suffix;
        } else if (taxidGrouping && !taxid.equals("0") && !taxid.isEmpty() && !taxid.equals("-")) {
            return "t:" + taxid + suffix;
        }
        return "c:" + molecule;
    }
    
    static String groupType(String key) {
        if (key.startsWith("a:")) {
            return GROUPING_ASSEMBLY;
        } else if (key.startsWith("t:")) {
            return GROUPING_TAXID;
        }
        return GROUPING_CONTIG;
    }
    
    /**
     * Build a genome from its molecules (unique, in order), leaving out contigs shorter than
     * minContigLength unless the whole genome is under SMALL_GENOME_LENGTH.
     *
     * @param kind    organelle kind (KIND_MITOCHONDRION / KIND_PLASTID) or null
     * @param types   each molecule's type (see parseType), or null entries / a null list if unknown
     * @param labels  each molecule's short name, or null entries / a null list if unknown
     * @return the genome, or null if nothing is left or it is shorter than minReferenceLength
     */
    static Genome makeGenome(String key, List<String> molecules, List<Long> lengths, List<String> types,
                             List<String> labels, long minContigLength, long minReferenceLength, String kind) {
        ArrayList<String> names = new ArrayList<String>();
        ArrayList<Long> kept = new ArrayList<Long>();
        ArrayList<String> keptTypes = new ArrayList<String>();
        ArrayList<String> keptLabels = new ArrayList<String>();
        long whole = 0;
        for (long l : lengths) {
            whole += l;
        }
        long minLength = whole < SMALL_GENOME_LENGTH ? 0 : minContigLength;
        long total = 0;
        for (int i=0; i<molecules.size(); i++) {
            if (lengths.get(i) >= minLength) {
                names.add(molecules.get(i));
                kept.add(lengths.get(i));
                keptTypes.add(types == null ? null : types.get(i));
                keptLabels.add(labels == null ? null : labels.get(i));
                total += lengths.get(i);
            }
        }
        if (names.isEmpty() || total < minReferenceLength) {
            return null;
        }
        long[] l = new long[kept.size()];
        for (int i=0; i<l.length; i++) {
            l[i] = kept.get(i);
        }
        return new Genome(key.substring(2), groupType(key), names.toArray(new String[0]), l, kind,
                          keptTypes.toArray(new String[0]), keptLabels.toArray(new String[0]));
    }
    
    /**
     * Index of a molecule within a genome, or -1 (e.g. a contig left out for being short).
     */
    static int indexOfMolecule(Genome g, String molecule) {
        for (int i=0; i<g.getNumberOfContigs(); i++) {
            if (g.getContigName(i).equals(molecule)) {
                return i;
            }
        }
        return -1;
    }

    /**
     * One genome: the contigs it is made of, lined up end to end.
     */
    public static class Genome {
        private final String id;
        private final String grouping;
        private final String[] moleculeNames;
        private final long[] moleculeOffsets;
        private final long[] moleculeLengths;
        private final long length;
        private final int largestMolecule;
        private final String organelle;
        private final String[] moleculeTypes;
        private final String[] moleculeLabels;

        Genome(String id, String grouping, String[] names, long[] lengths, String organelle) {
            this(id, grouping, names, lengths, organelle, new String[names.length], new String[names.length]);
        }
        
        Genome(String id, String grouping, String[] names, long[] lengths, String organelle,
               String[] types, String[] labels) {
            this.id = id;
            this.moleculeTypes = types;
            this.moleculeLabels = labels;
            this.grouping = grouping;
            this.organelle = organelle;
            this.moleculeNames = names;
            this.moleculeLengths = lengths;
            this.moleculeOffsets = new long[lengths.length];
            long offset = 0;
            int largest = 0;
            for (int i=0; i<lengths.length; i++) {
                moleculeOffsets[i] = offset;
                offset += lengths[i];
                if (lengths[i] > lengths[largest]) {
                    largest = i;
                }
            }
            this.length = offset;
            this.largestMolecule = largest;
        }

        public String getId() { return id; }
        public String getGrouping() { return grouping; }
        public long getLength() { return length; }
        public int getNumberOfContigs() { return moleculeNames.length; }
        public String getContigName(int i) { return moleculeNames[i]; }
        public long getContigOffset(int i) { return moleculeOffsets[i]; }
        public long getContigLength(int i) { return moleculeLengths[i]; }
        public int getLargestContig() { return largestMolecule; }
        /** KIND_MITOCHONDRION or KIND_PLASTID for an organelle genome, otherwise null. */
        public String getOrganelle() { return organelle; }
        public boolean isOrganelle() { return organelle != null; }
        /** Type of a sequence (TYPE_CHROMOSOME, TYPE_PLASMID, an organelle kind) or null if unknown. */
        public String getContigType(int i) { return moleculeTypes[i]; }
        /** Short name of a sequence ("1", "X", "pO157") or null if unknown. */
        public String getContigLabel(int i) { return moleculeLabels[i]; }
        /**
         * TYPE_CHROMOSOME if every sequence of the genome is known to be a chromosome, so it can be
         * described as chromosomes rather than sequences; otherwise null.
         */
        public String getSequenceType() {
            for (String t : moleculeTypes) {
                if (!TYPE_CHROMOSOME.equals(t)) {
                    return null;
                }
            }
            return moleculeTypes.length > 0 ? TYPE_CHROMOSOME : null;
        }
    }

    /**
     * A reference sequence (accession) and its place in a genome.
     */
    public static class Contig {
        private final Genome genome;
        private final int index;

        Contig(Genome g, int i) {
            genome = g;
            index = i;
        }

        public Genome getGenome() { return genome; }
        public int getIndex() { return index; }
        public long getLength() { return genome.getContigLength(index); }

        /**
         * Convert a 1-based position on this contig to a 0-based position in genome coordinates.
         */
        public long toGenomePosition(long position) {
            long p = Math.max(1, Math.min(position, getLength())) - 1;
            return genome.getContigOffset(index) + p;
        }
    }

    private static class Row {
        String accession;
        String molecule;
        long length;
        String kind;
        String type;
        String label;

        Row(String a, String m, long l, String k, String t, String n) {
            accession = a;
            molecule = m;
            length = l;
            kind = k;
            type = t;
            label = n;
        }
    }

    /**
     * Load a table.
     *
     * @param filename            table file (may be gzipped)
     * @param minContigLength     contigs shorter than this are left out of genomes
     * @param minReferenceLength  genomes shorter than this (after leaving out short contigs) are dropped
     */
    public GenomeTable(String filename, long minContigLength, long minReferenceLength) throws IOException {
        // Group key -> rows. LinkedHashMap keeps contig order as in the file.
        LinkedHashMap<String, ArrayList<Row>> groups = new LinkedHashMap<String, ArrayList<Row>>();
        
        try (BufferedReader br = openReader(filename)) {
            String line;
            while ((line = br.readLine()) != null) {
                if (header.parse(line)) {
                    continue;
                }
                if (line.startsWith("#") || line.trim().isEmpty()) {
                    continue;
                }
                String[] f = line.split("\t");
                if (f.length < 4) {
                    continue;
                }
                long length;
                try {
                    length = Long.parseLong(f[3].trim());
                } catch (NumberFormatException e) {
                    continue;
                }
                String accession = f[0].trim();
                String group = f[1].trim();
                String taxid = f[2].trim();
                String molecule = (f.length > 4 && !f[4].trim().isEmpty()) ? f[4].trim() : accession;
                String kind = parseKind(f);
                String key = groupKey(group, taxid, molecule, header.taxidGrouping, kind);
                
                ArrayList<Row> rows = groups.get(key);
                if (rows == null) {
                    rows = new ArrayList<Row>(1);
                    groups.put(key, rows);
                }
                rows.add(new Row(accession, molecule, length, kind, parseType(f), parseName(f)));
            }
        }

        for (Map.Entry<String, ArrayList<Row>> e : groups.entrySet()) {
            buildGenome(e.getKey(), e.getValue(), minContigLength, minReferenceLength);
        }
    }
    
    private void buildGenome(String key, ArrayList<Row> rows, long minContigLength, long minReferenceLength) {
        // Unique molecules in file order
        LinkedHashMap<String, Row> molecules = new LinkedHashMap<String, Row>();
        for (Row r : rows) {
            molecules.putIfAbsent(r.molecule, r);
        }
        ArrayList<Long> lengths = new ArrayList<Long>();
        ArrayList<String> types = new ArrayList<String>();
        ArrayList<String> labels = new ArrayList<String>();
        for (Row r : molecules.values()) {
            lengths.add(r.length);
            types.add(r.type);
            labels.add(r.label);
        }
        
        Genome genome = makeGenome(key, new ArrayList<String>(molecules.keySet()), lengths, types, labels,
                                   minContigLength, minReferenceLength, rows.get(0).kind);
        if (genome == null) {
            return;
        }
        nGenomes++;
        
        HashMap<String, Integer> indexOf = new HashMap<String, Integer>();
        for (int i=0; i<genome.getNumberOfContigs(); i++) {
            indexOf.put(genome.getContigName(i), i);
        }
        for (Row r : rows) {
            Integer i = indexOf.get(r.molecule);
            if (i != null) {
                contigs.putIfAbsent(normaliseAccession(r.accession), new Contig(genome, i));
            }
        }
    }
    
    static BufferedReader openReader(String filename) throws IOException {
        InputStream is = new FileInputStream(filename);
        if (filename.endsWith(".gz")) {
            is = new GZIPInputStream(is, 1 << 16);
        }
        return new BufferedReader(new InputStreamReader(is, StandardCharsets.US_ASCII), 1 << 16);
    }

    /**
     * Reduce an accession to the form used as a table key: no database prefix and no version.
     * "gi|123|ref|NZ_CP012345.1|" and "NZ_CP012345.1" both become "NZ_CP012345".
     */
    public static String normaliseAccession(String accession) {
        String a = accession.trim();

        if (a.indexOf('|') >= 0) {
            String[] parts = a.split("\\|");
            String found = null;
            for (int i=0; i<parts.length - 1; i++) {
                String tag = parts[i];
                if (tag.equals("ref") || tag.equals("gb") || tag.equals("emb") || tag.equals("dbj") ||
                    tag.equals("tpg") || tag.equals("tpe") || tag.equals("tpd") || tag.equals("pdb")) {
                    found = parts[i + 1];
                    break;
                }
            }
            if (found == null) {
                // Last non-empty part
                for (int i=parts.length - 1; i>=0; i--) {
                    if (!parts[i].isEmpty()) {
                        found = parts[i];
                        break;
                    }
                }
            }
            if (found != null) {
                a = found;
            }
        }

        int dot = a.lastIndexOf('.');
        if (dot > 0 && dot < a.length() - 1) {
            boolean digits = true;
            for (int i=dot + 1; i<a.length(); i++) {
                if (!Character.isDigit(a.charAt(i))) {
                    digits = false;
                    break;
                }
            }
            if (digits) {
                a = a.substring(0, dot);
            }
        }

        return a;
    }

    /**
     * Find the contig for an accession as it appears in a BLAST hit.
     *
     * @return the contig, or null if the accession isn't in the table (or its genome was dropped)
     */
    public Contig getContig(String accession) {
        return contigs.get(normaliseAccession(accession));
    }

    public int getNumberOfAccessions() {
        return contigs.size();
    }

    public int getNumberOfGenomes() {
        return nGenomes;
    }

    public boolean usesTaxidGrouping() {
        return header.taxidGrouping;
    }
    
    public String getSource() {
        return header.source;
    }
    
    public String describe() {
        return "in memory: " + contigs.size() + " accessions in " + nGenomes + " genomes";
    }
}
