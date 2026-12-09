.. _genomespread:

Genome spread
=============

.. note::
   Genome spread is a development feature, and its results should be approached with caution.

Genome spread shows how evenly the reads assigned to a taxon are spread across that organism's genome. Reads from an
organism that is really in the sample land all over its genome. Reads that are bunched into one or two places usually
come from something else: a conserved region such as an rRNA operon, a mobile element shared with other organisms,
or contamination in the reference database. A taxon with a low genome spread should be treated as a possible
misclassification until checked.

How it is measured
------------------

For each taxon at species level or below, MARTi picks a representative genome: the one with most of the taxon's
reads. The genome's contigs are lined up end to end and split into equal bins (1000 by default). Each read adds one to
the bin holding the midpoint of its best alignment to that taxon.

With *n* reads and *N* bins, the number of bins expected to have reads if the reads had landed at random is

   *N* × (1 − (1 − 1/*N*)\ :sup:`n`)

and the **spread ratio** is the number of bins that actually have reads divided by that expected number. About 1 means
the reads are spread as expected; below about 0.5 means they are clustered.

An alignment's midpoint can't fall within half an alignment length of either end of a sequence, so with long reads
the bins near the ends fill less often. The expected number is therefore worked out over the part of each sequence a
midpoint can reach (its length minus the mean aligned length). This matters for small genomes such as viruses and
mitochondria and makes almost no difference for bacterial ones. When the alignments cover more than half of a genome,
midpoints can't show whether reads are spread out, so no ratio is given and the GUI shows *n/a*. Because the ratio compares against what
*n* reads should achieve, it works with the low read counts typical of real-time analysis, where only a tiny
fraction of a genome is covered either way. Below 10 reads (``GenomeSpreadMinReads``) no ratio is reported.

Things to bear in mind:

* Reads whose LCA is above species level are not used. A read is counted for its assigned taxon and each taxon above it
  up to the species.
* A read is placed using one of its hits to the assigned taxon or a taxon below it. If one of those hits is on the
  species' leading genome (the one its reads are currently measured on), that hit is used; otherwise the best-scoring
  hit. With databases holding many strains of a species, such as nt, a read typically hits several strain genomes
  almost equally well. Preferring the leading genome puts most of the species' reads on one genome rather than
  splitting them between many, so the ratio is based on more reads. The read is still placed where it actually aligns,
  so reads that only match conserved regions still show up as clustered.
* A plasmid or phage at high copy number attracts extra reads and can lower the ratio of an organism that is really
  present. For genomes with more than one contig, the share of reads on the largest contig (usually the chromosome)
  is reported to help spot this.

Organelles
----------

Mitochondria and plastids are present in many copies per cell, so a large share of a eukaryote's reads can land on
its organelle genome. If the organelle were treated as part of the nuclear genome, those reads would make a genuine
organism look clustered. Organelle genomes are therefore kept apart, as genomes of their own:

* When a species has at least 10 reads (``GenomeSpreadMinReads``) on a nuclear genome, that is the one used. Its
  organelle genome is listed among the other genomes hit.
* When a species is only represented by its organelle genome, or has too few nuclear reads, the organelle genome is
  used and labelled (*MT* or *PT* in the taxa table, "mitochondrial genome only" in the details). Clustering on an
  organelle genome usually means reads only match its conserved genes (such as COI or 12S/16S rRNA) and may come from
  a related species.

The build script recognises organelles from NCBI assembly reports (the molecule location, e.g. *Mitochondrion*,
*Chloroplast*) and from sequence titles in BLAST databases and FASTA files.
* Genome spread is only available for BLAST classification with a genome reference table. Kraken2 and Centrifuge do
  not report where on a genome a read matched, and DIAMOND searches protein databases.

Genome reference tables
-----------------------

The engine needs to know which genome each reference sequence belongs to and how long every contig is, including
contigs no read hit. This comes from a genome reference table, built once per database version with
``scripts/build_genome_table.py`` and given as ``GenomeTable`` in the BLAST process (see :ref:`configfiles`). The
easiest place for it is the BlastProcess block in ``marti_engine_options.txt``, so new config files pick it up.

For a genome database built from NCBI assemblies::

    build_genome_table.py --assembly-summary assembly_summary.txt \
        --assembly-reports reports_dir --output refseq.genometable

For FASTA files, one genome per file::

    build_genome_table.py --fasta genomes/*.fna.gz --output mydb.genometable

For nt or core_nt, which have no genome grouping::

    build_genome_table.py --blastdb /path/to/core_nt --output core_nt.genometable

The script writes two files, ``<output>`` and ``<output>.groups``. Keep them together in the same directory.

nt holds a very large number of short gene sequences, so the nt table keeps only sequences of at least 100 kb
(``--min-length``), plus shorter ones whose title says they are a complete genome, such as viruses, mitochondria and
plastids, down to 1 kb (``--complete-genome-min-length``; ``--no-complete-genomes`` leaves them out). Each is
treated as a genome on its own. Sequences of one strain are not grouped together in
nt, because one strain taxon can cover a complete chromosome as well as separate gene entries for the same strain.
Genome spread is therefore most informative with genome databases such as RefSeq.

Large tables
------------

When a run starts, MARTi estimates how much memory the table would take (about 600 bytes per row while
loading, so roughly 3.5 million rows per 2 GB). If that is less than ``GenomeSpreadMaxTableMemory`` (2 GB by default)
and less than half the Java heap, the whole table is loaded into memory. Otherwise it is read from disk on demand:
each reference sequence is looked up with a binary search the first time a read hits it, and the answer is kept, so
a run only ever reads the small part of the table it needs. Both ways give the same results. The engine log says
which was chosen and how long opening the table took (``Timing:`` lines).

Reading on demand needs an uncompressed table built by the current ``build_genome_table.py``. A gzipped table is
always loaded into memory, with a warning if it is large.

Where to see it
---------------

* The taxa table on the dashboard has a **Genome spread** column: green (0.75 or more), amber (0.5 to 0.75), red
  (below 0.5), or the read count when there are too few reads. Hover for details.
* Click a taxon in the taxa table to see a coverage strip showing where its reads landed on the genome, with contig
  boundaries marked. The left axis gives the scale: its top is the most reads in any one column of the strip (each
  column can cover several bins).
* The sample export on the Samples page can include the spread ratio, read count and reference genome.
* ``tree_ms*.json`` has a ``genomeSpread`` object on each taxon with data, and ``genome_spread.json`` in the sample
  folder has the per-bin read counts.
* The MCP ``unusual_features`` tool lists taxa with low genome spread and marks elevated or new taxa that contain one.
