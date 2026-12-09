/*
 * Author: Richard M. Leggett
 * © Copyright 2021-26 Earlham Institute
 */
package uk.ac.earlham.marti.spread;

/**
 * Finds the genome a reference sequence (BLAST subject) belongs to. Implemented by GenomeTable,
 * which holds a whole genome reference table in memory, and GenomeTableIndex, which reads a large
 * table from disk on demand.
 */
public interface GenomeLookup {
    /**
     * Find the contig for an accession as it appears in a BLAST hit.
     *
     * @return the contig, or null if the accession isn't in the table (or its genome was dropped)
     */
    GenomeTable.Contig getContig(String accession);

    /**
     * @return the table's source, from its header
     */
    String getSource();

    /**
     * @return short description for logging, e.g. "in memory: 120 accessions in 40 genomes"
     */
    String describe();
}
