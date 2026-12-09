/*
 * Author: Richard M. Leggett
 * © Copyright 2021-26 Earlham Institute
 */
package uk.ac.earlham.marti.spread;

import java.io.FileWriter;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.io.Writer;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.Map;
import javax.json.Json;
import javax.json.JsonArrayBuilder;
import javax.json.JsonObject;
import javax.json.JsonObjectBuilder;
import javax.json.JsonWriterFactory;
import javax.json.stream.JsonGenerator;
import uk.ac.earlham.lcaparse.LCAHit;
import uk.ac.earlham.lcaparse.LCAHitSet;
import uk.ac.earlham.lcaparse.Taxonomy;
import uk.ac.earlham.lcaparse.TaxonomyNode;

/**
 * Genome spread for every taxon in every barcode: how evenly the reads assigned to a taxon are
 * spread across its genome. See GenomeCoverage for the measure.
 *
 * Only reads whose LCA is at species level or below are used. Each read is placed using one of its
 * hits whose taxon is the assigned taxon or below it, and counted for the assigned taxon and each
 * of its ancestors up to and including the species (in the same way as summedValue).
 *
 * Which hit: if one of those hits is on the species' leading genome (the genome its reads are
 * currently measured on, see rankedGenomes), the best-scoring such hit is used; otherwise the
 * best-scoring hit. A read from a species with many sequenced strains (e.g. in nt) typically hits
 * several strain genomes almost equally well; preferring the leading genome puts most of the
 * species' reads on one genome rather than splitting them between many, which gives the measure
 * more reads to work with. The read is still placed where it actually aligns on that genome, so
 * clustering caused by reads matching only conserved regions is still seen.
 *
 * Calls are made from inside the synchronized results block in ReadClassifier, but the methods
 * are synchronized as well so the class is safe on its own.
 */
public class GenomeSpreadStats {
    private final GenomeLookup table;
    private final int maxBins;
    private final int minBinWidth;
    private final int minReads;
    // barcode -> taxon -> genome id -> coverage
    private final HashMap<Integer, HashMap<Long, HashMap<String, GenomeCoverage>>> coverage = new HashMap<>();
    // barcode -> species -> leading genome (kept up to date as reads are added)
    private final HashMap<Integer, HashMap<Long, GenomeCoverage>> leaders = new HashMap<>();
    // barcode -> {reads placed, reads not placed (no hit in table), reads placed on the leading
    // genome in place of a better-scoring hit on another genome}
    private final HashMap<Integer, int[]> placedCounts = new HashMap<>();

    public static final int MAX_CONTIG_MARKS = 200;
    public static final int MAX_OTHER_GENOMES = 5;

    public GenomeSpreadStats(GenomeLookup t, int maxBins, int minBinWidth, int minReads) {
        table = t;
        this.maxBins = Math.max(1, maxBins);
        this.minBinWidth = Math.max(1, minBinWidth);
        this.minReads = Math.max(1, minReads);
    }

    public GenomeLookup getTable() {
        return table;
    }

    public int getMinReads() {
        return minReads;
    }

    /**
     * Record one read.
     *
     * @param bc        barcode
     * @param hs        the read's hits
     * @param assigned  taxon the read was assigned to by the LCA
     * @param taxonomy  taxonomy
     * @return true if the read was placed on a genome
     */
    public synchronized boolean registerRead(int bc, LCAHitSet hs, long assigned, Taxonomy taxonomy) {
        if (assigned <= 1 || hs == null || hs.getNumberOfAlignments() == 0) {
            return false;
        }

        TaxonomyNode node = taxonomy.getNodeFromTaxonId(assigned);
        if (node == null || !taxonomy.isSpeciesOrBelow(assigned)) {
            return false;
        }

        long species = speciesOf(assigned, taxonomy);
        HashMap<Long, GenomeCoverage> bcLeaders = leaders.computeIfAbsent(bc, k -> new HashMap<>());
        GenomeCoverage leader = bcLeaders.get(species);
        String leaderId = leader == null ? null : leader.getGenome().getId();
        
        // Best-scoring hit to the assigned taxon or below it on a reference in the table, and the
        // best-scoring such hit on the species' leading genome
        LCAHit best = null;
        GenomeTable.Contig bestContig = null;
        LCAHit bestOnLeader = null;
        GenomeTable.Contig bestOnLeaderContig = null;
        for (int i=0; i<hs.getNumberOfAlignments(); i++) {
            LCAHit hit = hs.getAlignment(i);
            if (hit == null || hit.getTargetStart() <= 0) {
                continue;
            }
            boolean couldBeBest = best == null || hit.getAlignmentScore() > best.getAlignmentScore();
            boolean couldBeBestOnLeader = leaderId != null &&
                (bestOnLeader == null || hit.getAlignmentScore() > bestOnLeader.getAlignmentScore());
            if (!couldBeBest && !couldBeBestOnLeader) {
                continue;
            }
            long hitTaxon = hit.getTaxonId();
            if (hitTaxon <= 0) {
                continue;
            }
            if (hitTaxon != assigned && !taxonomy.isSecondAnAncestorOfFirst(hitTaxon, assigned)) {
                continue;
            }
            GenomeTable.Contig contig = table.getContig(hit.getTargetName());
            if (contig == null) {
                continue;
            }
            if (couldBeBest) {
                best = hit;
                bestContig = contig;
            }
            if (couldBeBestOnLeader && contig.getGenome().getId().equals(leaderId)) {
                bestOnLeader = hit;
                bestOnLeaderContig = contig;
            }
        }

        int[] counts = placedCounts.computeIfAbsent(bc, k -> new int[3]);
        if (best == null) {
            counts[1]++;
            return false;
        }
        counts[0]++;
        if (bestOnLeader != null) {
            if (bestOnLeader != best && !bestContig.getGenome().getId().equals(leaderId)) {
                counts[2]++;
            }
            best = bestOnLeader;
            bestContig = bestOnLeaderContig;
        }

        long midpoint = ((long)best.getTargetStart() + (long)best.getTargetEnd()) / 2;
        long genomePosition = bestContig.toGenomePosition(midpoint);
        long alignedLength = (long)best.getTargetEnd() - (long)best.getTargetStart() + 1;
        GenomeTable.Genome genome = bestContig.getGenome();
        HashMap<Long, HashMap<String, GenomeCoverage>> byTaxon = coverage.computeIfAbsent(bc, k -> new HashMap<>());

        // Count for the assigned taxon and each ancestor up to and including the species
        long taxon = assigned;
        while (taxon > 1) {
            HashMap<String, GenomeCoverage> byGenome = byTaxon.computeIfAbsent(taxon, k -> new HashMap<>());
            GenomeCoverage gc = byGenome.get(genome.getId());
            if (gc == null) {
                gc = new GenomeCoverage(genome, maxBins, minBinWidth);
                byGenome.put(genome.getId(), gc);
            }
            gc.addRead(bestContig.getIndex(), genomePosition, alignedLength);
            if (taxon == species) {
                GenomeCoverage current = bcLeaders.get(species);
                if (current == null || REPRESENTATIVE_ORDER_FOR(minReads).compare(gc, current) < 0) {
                    bcLeaders.put(species, gc);
                }
            }

            TaxonomyNode n = taxonomy.getNodeFromTaxonId(taxon);
            if (n == null || n.getRank() == TaxonomyNode.RANK_SPECIES || n.getParent() == null) {
                break;
            }
            taxon = n.getParent();
        }

        return true;
    }

    /**
     * The species a taxon at species level or below belongs to (the taxon itself if no species
     * is found above it).
     */
    static long speciesOf(long taxon, Taxonomy taxonomy) {
        long t = taxon;
        while (t > 1) {
            TaxonomyNode n = taxonomy.getNodeFromTaxonId(t);
            if (n == null || n.getParent() == null) {
                break;
            }
            if (n.getRank() == TaxonomyNode.RANK_SPECIES) {
                return t;
            }
            t = n.getParent();
        }
        return taxon;
    }
    
    /**
     * @return {reads placed on a genome; reads at species level or below that couldn't be placed
     *         because none of their hits were in the table; reads placed on the species' leading
     *         genome rather than on a better-scoring hit to another genome}
     */
    public synchronized int[] getPlacedCounts(int bc) {
        int[] c = placedCounts.get(bc);
        return c == null ? new int[3] : c.clone();
    }

    private HashMap<String, GenomeCoverage> getGenomes(int bc, long taxon) {
        HashMap<Long, HashMap<String, GenomeCoverage>> byTaxon = coverage.get(bc);
        if (byTaxon == null) {
            return null;
        }
        return byTaxon.get(taxon);
    }

    /**
     * Genomes hit for a taxon, representative first, then the rest by most reads (ties: longer
     * genome first, then by id). The representative is the nuclear genome with most reads, if it
     * has at least the minimum number of reads; otherwise the genome with most reads, which may
     * be an organelle (e.g. a species only represented by its mitochondrial genome).
     */
    private ArrayList<GenomeCoverage> rankedGenomes(HashMap<String, GenomeCoverage> genomes) {
        ArrayList<GenomeCoverage> list = new ArrayList<GenomeCoverage>(genomes.values());
        Collections.sort(list, REPRESENTATIVE_ORDER_FOR(minReads));
        return list;
    }
    
    /**
     * Order in which genomes are chosen as representative (first = representative): nuclear
     * genomes with at least minReads reads before all others, then most reads, then longer genome,
     * then id. Also used to keep each species' leading genome up to date as reads are added:
     * a genome only moves up this order when it gets a read, so comparing it with the current
     * leader after each read is enough.
     */
    static Comparator<GenomeCoverage> REPRESENTATIVE_ORDER_FOR(int minReads) {
        return (a, b) -> {
            boolean qa = !a.getGenome().isOrganelle() && a.getReads() >= minReads;
            boolean qb = !b.getGenome().isOrganelle() && b.getReads() >= minReads;
            if (qa != qb) {
                return qa ? -1 : 1;
            }
            if (a.getReads() != b.getReads()) {
                return Integer.compare(b.getReads(), a.getReads());
            }
            if (a.getGenome().getLength() != b.getGenome().getLength()) {
                return Long.compare(b.getGenome().getLength(), a.getGenome().getLength());
            }
            return a.getGenome().getId().compareTo(b.getGenome().getId());
        };
    }

    private static double round(double v, int places) {
        double f = Math.pow(10, places);
        return Math.round(v * f) / f;
    }

    private void addSummary(JsonObjectBuilder b, GenomeCoverage gc, int nGenomes) {
        GenomeTable.Genome g = gc.getGenome();
        b.add("genome", g.getId());
        b.add("grouping", g.getGrouping());
        if (g.isOrganelle()) {
            b.add("organelle", g.getOrganelle());
        }
        if (g.getSequenceType() != null) {
            b.add("sequenceType", g.getSequenceType());
        }
        b.add("refLength", g.getLength());
        b.add("nContigs", g.getNumberOfContigs());
        b.add("contigsHit", gc.getContigsHit());
        b.add("reads", gc.getReads());
        b.add("bins", gc.getNumberOfBins());
        b.add("binsOccupied", gc.getBinsOccupied());
        b.add("binsExpected", round(gc.getBinsExpected(), 1));
        b.add("meanAlignedLength", Math.round(gc.getMeanAlignedLength()));
        if (!gc.isInformative()) {
            // Alignments cover most of the genome, so midpoints can't show spread
            b.add("informative", false);
        } else if (gc.getReads() >= minReads) {
            b.add("spreadRatio", round(gc.getSpreadRatio(), 2));
        }
        b.add("nGenomes", nGenomes);
        if (g.getNumberOfContigs() > 1) {
            int largest = g.getLargestContig();
            b.add("largestContigReadShare", round((double)gc.getContigReads(largest) / gc.getReads(), 3));
            b.add("largestContigLengthShare", round((double)g.getContigLength(largest) / g.getLength(), 3));
        }
    }

    /**
     * Summary for a node of tree_ms*.json, or null if the taxon has no placed reads.
     * spreadRatio is left out when there are fewer reads than the minimum, or when the alignments
     * are too long compared with the genome to be informative ("informative": false).
     */
    public synchronized JsonObjectBuilder getTreeJson(int bc, long taxon) {
        HashMap<String, GenomeCoverage> genomes = getGenomes(bc, taxon);
        if (genomes == null || genomes.isEmpty()) {
            return null;
        }
        ArrayList<GenomeCoverage> ranked = rankedGenomes(genomes);
        JsonObjectBuilder b = Json.createObjectBuilder();
        addSummary(b, ranked.get(0), ranked.size());
        return b;
    }

    /**
     * Full entry for genome_spread.json: the summary plus bin counts and contig positions.
     */
    private JsonObjectBuilder getFileEntry(long taxon, String name, ArrayList<GenomeCoverage> ranked) {
        GenomeCoverage gc = ranked.get(0);
        GenomeTable.Genome g = gc.getGenome();
        JsonObjectBuilder b = Json.createObjectBuilder();
        b.add("name", name);
        addSummary(b, gc, ranked.size());

        // Contig boundaries: contigs at least one bin long, largest first, capped
        long binLength = Math.max(1, g.getLength() / gc.getNumberOfBins());
        ArrayList<Integer> marks = new ArrayList<Integer>();
        for (int i=0; i<g.getNumberOfContigs(); i++) {
            if (g.getContigLength(i) >= binLength || g.getNumberOfContigs() <= MAX_CONTIG_MARKS) {
                marks.add(i);
            }
        }
        Collections.sort(marks, (x, y) -> Long.compare(g.getContigLength(y), g.getContigLength(x)));
        if (marks.size() > MAX_CONTIG_MARKS) {
            marks = new ArrayList<Integer>(marks.subList(0, MAX_CONTIG_MARKS));
        }
        Collections.sort(marks);
        JsonArrayBuilder contigs = Json.createArrayBuilder();
        for (int i : marks) {
            JsonObjectBuilder c = Json.createObjectBuilder()
                .add("id", g.getContigName(i))
                .add("startBin", (int)((g.getContigOffset(i) * gc.getNumberOfBins()) / g.getLength()))
                .add("length", g.getContigLength(i))
                .add("reads", gc.getContigReads(i))
                .add("largest", i == g.getLargestContig());
            if (g.getContigType(i) != null) {
                c.add("type", g.getContigType(i));
            }
            if (g.getContigLabel(i) != null) {
                c.add("name", g.getContigLabel(i));
            }
            contigs.add(c);
        }
        b.add("contigs", contigs);
        if (g.getNumberOfContigs() > marks.size()) {
            b.add("contigsNotShown", g.getNumberOfContigs() - marks.size());
        }

        // Sparse counts: [bin, count] for bins with reads
        JsonArrayBuilder counts = Json.createArrayBuilder();
        int[] c = gc.getBinCounts();
        for (int i=0; i<c.length; i++) {
            if (c[i] > 0) {
                counts.add(Json.createArrayBuilder().add(i).add(c[i]));
            }
        }
        b.add("counts", counts);

        JsonArrayBuilder others = Json.createArrayBuilder();
        for (int i=1; i<ranked.size() && i<=MAX_OTHER_GENOMES; i++) {
            JsonObjectBuilder other = Json.createObjectBuilder()
                .add("genome", ranked.get(i).getGenome().getId())
                .add("reads", ranked.get(i).getReads());
            if (ranked.get(i).getGenome().isOrganelle()) {
                other.add("organelle", ranked.get(i).getGenome().getOrganelle());
            }
            others.add(other);
        }
        b.add("otherGenomes", others);

        return b;
    }

    /**
     * Build the genome_spread.json content for a barcode: every taxon with at least the minimum
     * number of reads on its representative genome.
     */
    public synchronized JsonObject buildFileJson(int bc, Taxonomy taxonomy, String martiVersion) {
        JsonObjectBuilder meta = Json.createObjectBuilder();
        meta.add("martiVersion", martiVersion);
        meta.add("fileWritten", LocalDateTime.now().truncatedTo(ChronoUnit.SECONDS).format(DateTimeFormatter.ISO_LOCAL_DATE_TIME));
        meta.add("referenceTable", table.getSource());
        int[] placed = getPlacedCounts(bc);
        meta.add("readsPlaced", placed[0]);
        meta.add("readsNotPlaced", placed[1]);
        meta.add("readsPlacedOnLeadingGenome", placed[2]);

        JsonObjectBuilder taxa = Json.createObjectBuilder();
        HashMap<Long, HashMap<String, GenomeCoverage>> byTaxon = coverage.get(bc);
        if (byTaxon != null) {
            ArrayList<Long> ids = new ArrayList<Long>(byTaxon.keySet());
            Collections.sort(ids);
            for (long taxon : ids) {
                ArrayList<GenomeCoverage> ranked = rankedGenomes(byTaxon.get(taxon));
                if (ranked.isEmpty() || ranked.get(0).getReads() < minReads) {
                    continue;
                }
                String name = taxonomy.getNameFromTaxonId(taxon);
                taxa.add(Long.toString(taxon), getFileEntry(taxon, name == null ? Long.toString(taxon) : name, ranked));
            }
        }

        return Json.createObjectBuilder()
            .add("meta", meta)
            .add("maxBins", maxBins)
            .add("minReads", minReads)
            .add("taxa", taxa)
            .build();
    }

    /**
     * Write genome_spread.json content to a file.
     */
    public void writeFile(int bc, Taxonomy taxonomy, String martiVersion, String filename) throws Exception {
        JsonObject json = buildFileJson(bc, taxonomy, martiVersion);
        Map<String, Boolean> config = new HashMap<>();
        config.put(JsonGenerator.PRETTY_PRINTING, false);
        JsonWriterFactory writerFactory = Json.createWriterFactory(config);
        Writer writer = new StringWriter();
        writerFactory.createWriter(writer).write(json);
        try (PrintWriter pw = new PrintWriter(new FileWriter(filename))) {
            pw.write(writer.toString());
        }
    }
}
