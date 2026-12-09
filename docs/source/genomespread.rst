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

How the spread ratio is calculated
----------------------------------

Genome spread is calculated by the MARTi engine as each chunk of reads is classified, using the positions of the
reads' BLAST alignments on the reference sequences. It is worked out separately for each barcode, and for every taxon
at species level or below.

Step 1: choose the reads
^^^^^^^^^^^^^^^^^^^^^^^^

Only reads that the LCA step assigns to a species, or to a taxon below a species (such as a strain), are used. Reads
assigned to a genus or higher can't be tied to one genome, so they are left out. Each read counts for the taxon it
was assigned to and for every taxon above it up to and including the species, in the same way as the summed read
counts. A read assigned to *Escherichia coli* K-12 therefore counts towards both *E. coli* K-12 and *E. coli*.

Step 2: place each read on a genome
^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^

A read's BLAST hits are considered if the hit's taxon is the read's assigned taxon (or a taxon below it) and the
reference sequence hit is in the genome reference table (see `Genome reference tables`_). From those hits, MARTi
uses:

* the best-scoring hit on the species' **leading genome**, if there is one. The leading genome is the genome the
  species' reads are currently measured on (see step 6), kept up to date as reads arrive;
* otherwise, the best-scoring hit.

With databases holding many strains of a species, such as nt, a read typically hits several strain genomes almost
equally well. Preferring the leading genome puts most of a species' reads on one genome rather than splitting them
between many, so the ratio is based on more reads. The read is still placed where it actually aligns on that genome,
so reads that only match conserved regions still show up as clustered.

The read's position is the **midpoint of the alignment** on the reference sequence (alignments on the reverse strand
are handled the same way). The alignment's length on the reference is also recorded, for step 5.

Step 3: line the genome up end to end
^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^

A genome is usually made of several sequences: a chromosome and plasmids, several chromosomes, or the contigs of a
draft assembly. Which sequences belong to which genome comes from the genome reference table: they are grouped by
assembly where the table knows the assembly, by strain taxon ID where the table allows it, and otherwise each sequence
is a genome on its own (as in nt).

The genome's sequences are placed end to end, in the order they appear in the table, to give one coordinate running
from 0 to the genome length *L*. A read's midpoint on a sequence is converted to this coordinate by adding the lengths
of the sequences before it. The order makes no difference to the result.

Some sequences are left out:

* Sequences shorter than 2 kb (``GenomeSpreadMinContigLength``) are left out of genomes of 100 kb or more, because long
  reads can't align to them properly. Genomes under 100 kb, such as segmented viruses, keep all their sequences.
* Mitochondrial and plastid sequences are never part of a nuclear genome; they form genomes of their own (see
  `Organelles`_).
* Genomes shorter than 1 kb (``GenomeSpreadMinReferenceLength``) are ignored.

Step 4: count reads in bins
^^^^^^^^^^^^^^^^^^^^^^^^^^^

The genome is split into *N* equal bins. *N* is 1000 (``GenomeSpreadBins``), or fewer for small genomes so that no
bin is shorter than 100 bp (``GenomeSpreadMinBinWidth``): a 16.5 kb mitochondrial genome gets 165 bins. A read at
position *p* goes into bin ⌊ *p* × *N* / *L* ⌋, and MARTi counts the reads in each bin.

The number of bins with at least one read is *B*\ :sub:`obs`.

Step 5: work out how many bins should have reads
^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^

If *n* reads had landed at random positions across *N* bins, the expected number of bins with at least one read
would be

   *N* × (1 − (1 − 1/*N*)\ :sup:`n`)

This is the standard result for placing *n* items at random into *N* equal boxes. With few reads, almost every read
should land in a bin of its own; as reads accumulate, more of them share bins, and the expected number levels off
at *N*.

One correction is needed for long reads. An alignment's midpoint can't fall within half an alignment length of either
end of a sequence, so the bins at the ends of each sequence fill less often than the others. MARTi therefore uses the
number of bins a midpoint can actually reach, *N*\ :sub:`eff`, in place of *N*:

   *N*\ :sub:`eff` = *N* × Σ max( *L*\ :sub:`c` − *ā*, *L* / *N* ) / *L*

where the sum is over the genome's sequences, *L*\ :sub:`c` is a sequence's length and *ā* is the mean length of
the reads' alignments on the genome. Each sequence keeps at least one bin's length. The expected number of filled
bins is then

   *B*\ :sub:`exp` = *N*\ :sub:`eff` × (1 − (1 − 1/*N*\ :sub:`eff`)\ :sup:`n`)

For a bacterial genome the correction is tiny (well under 1%); for a small genome such as a virus or a mitochondrion
it matters.

Step 6: the spread ratio
^^^^^^^^^^^^^^^^^^^^^^^^

   **spread ratio** = *B*\ :sub:`obs` / *B*\ :sub:`exp`

* **About 1**: the reads are spread across the genome as expected for an organism that is really there. Values a
  little above 1 happen by chance.
* **0.5 to 0.75**: the reads are somewhat clustered.
* **Below 0.5**: the reads are concentrated in a few regions, a sign of misclassification.

The GUI colours the ratio green (0.75 or more), amber (0.5 to 0.75) or red (below 0.5). These boundaries are a guide,
not a statistical test.

A taxon's reads may land on several genomes (for example different strains in nt, or a nuclear and a mitochondrial
genome). The ratio reported for the taxon is the one for its **representative genome**, chosen in this order:

#. a nuclear (non-organelle) genome with at least 10 reads, the one with the most reads;
#. otherwise, the genome with the most reads, which may be an organelle genome;
#. ties go to the longer genome.

The other genomes hit are listed with their read counts.

No ratio is reported when:

* the representative genome has fewer than 10 reads (``GenomeSpreadMinReads``), because a handful of reads can't show a
  pattern. The table shows the read count instead (for example *n=4*);
* the mean alignment covers more than half of the genome. Midpoints of such long alignments all fall near the middle
  of the genome whatever the reads' origin, so they say nothing about spread. The table shows *n/a*.

Worked examples
^^^^^^^^^^^^^^^

Both come from a test run with 1 kb alignments.

**Reads spread out.** 100 reads on an *E. coli* genome made of a 4.6 Mb chromosome and a 100 kb plasmid
(*L* = 4.7 Mb, *N* = 1000 bins).

* *N*\ :sub:`eff` = 1000 × ((4,600,000 − 1,000) + (100,000 − 1,000)) / 4,700,000 = 999.57
* *B*\ :sub:`exp` = 999.57 × (1 − (1 − 1/999.57)\ :sup:`100`) = 95.2
* 94 bins had reads, so the spread ratio is 94 / 95.2 = **0.99**.

**Reads clustered.** 60 reads on a 5.3 Mb *Klebsiella pneumoniae* genome, all from two 3 kb regions.

* *B*\ :sub:`exp` = 58.3 (with this few reads in 1000 bins, nearly every read should have a bin of its own)
* Only 3 bins had reads, so the spread ratio is 3 / 58.3 = **0.05**.

Why this measure
^^^^^^^^^^^^^^^^

The obvious alternative, the percentage of the genome covered by reads, doesn't work well for real-time metagenomics.
With a few dozen reads on a 5 Mb genome, coverage is a fraction of a percent whether the reads are genuine or not, so
it can't tell the two apart. The spread ratio compares what the reads did with what the same number of reads should
do, so it is meaningful from about 10 reads upwards, it updates as each chunk arrives, and it doesn't depend on genome
size. It also needs very little memory: a read count per bin for each genome hit.

Things to bear in mind
^^^^^^^^^^^^^^^^^^^^^^

* A plasmid or phage at high copy number attracts extra reads and can lower the ratio of an organism that is really
  present. For genomes with more than one sequence, the share of reads on the largest sequence (usually the
  chromosome) and that sequence's share of the genome length are reported, to help spot this.
* A low ratio suggests misclassification but doesn't prove it. A genuine organism whose closest database genome is
  only distantly related may also give clustered hits.
* Genome spread is only available for BLAST classification with a genome reference table. Kraken2 and Centrifuge do
  not report where on a genome a read matched, and DIAMOND searches protein databases.
* With nt, each sequence is a genome of its own and many strains of a species are present, so genome spread is most
  informative with genome databases such as RefSeq. Because nt doesn't record which sequences belong together, the
  chromosomes of an organism with more than one (such as *Vibrio cholerae*) are separate genomes there, and the ratio
  is measured on one of them; the others are listed among the other genomes hit.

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

The table also records what each sequence is (chromosome, plasmid, mitochondrion or plastid) and its short name, such
as *1*, *X* or *pO157*. These come from the assembly reports (the molecule's location and Sequence-Name), or from
sequence titles in BLAST databases and FASTA files (for example "... chromosome II, complete sequence"). They are only
used to describe genomes in the GUI (see `Where to see it`_). Tables built with earlier versions of the script still
work, but without them; rebuild a table to get the names and types.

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

.. _genomespread-where:

Where to see it
---------------

* The taxa table on the dashboard has a **Genome spread** column: green (0.75 or more), amber (0.5 to 0.75), red
  (below 0.5), or the read count when there are too few reads. Hover for details. The column appears automatically
  when the sample has genome spread data and is hidden when it hasn't. To hide it anyway, untick *Genome spread* in
  the *Columns* menu above the table; your browser remembers this until you tick it again.
* Click a taxon in the taxa table to see a coverage strip showing where its reads landed on the genome:

  * The genome's sequences (chromosomes, plasmids or contigs) run along the strip in order, with a dashed line where
    each new one starts. Hover over a line for the sequence's name, accession and length.
  * When the genome has up to 10 sequences, each is named above the strip, by its short name (such as *1*, *X* or
    *pO157*) or otherwise its accession. A name is left out if its sequence is too short on the strip for it to fit.
  * The largest sequence has a shaded background when it makes up more than 80% of the genome, as a chromosome does
    next to small plasmids. Genomes made of several similar-sized chromosomes aren't shaded.
  * The left axis gives the scale: its top is the most reads in any one column of the strip (each column can cover
    several bins).

  Below the strip, the details say how many of the genome's sequences have reads, and list the reads on each
  sequence (all of them when there are up to 10, otherwise the 10 with most reads). Genomes whose sequences are all
  known to be chromosomes are described as chromosomes, others as sequences, with plasmids and organelles marked.
* The sample export on the Samples page can include the spread ratio, read count and reference genome.
* ``tree_ms*.json`` has a ``genomeSpread`` object on each taxon with data, and ``genome_spread.json`` in the sample
  folder has the per-bin read counts (see `Output fields`_).
* The MCP ``unusual_features`` tool lists taxa with low genome spread and marks elevated or new taxa that contain one.
* If genome spread doesn't appear, see :ref:`genomespread-problems`.

.. _genomespread-output:

Output fields
-------------

``genomeSpread`` in ``tree_ms*.json``
^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^

Taxa at species level or below with at least one read placed on a genome have a ``genomeSpread`` object. Its values
are the same in every ``tree_ms*.json`` file, since genome spread doesn't depend on the minimum abundance cutoff.

.. list-table::
   :header-rows: 1
   :widths: 28 72

   * - Field
     - Meaning
   * - ``genome``
     - The representative genome: an assembly accession, a taxon ID, or a single sequence's accession. Organelle
       genomes end in ``:MT`` or ``:PT``.
   * - ``grouping``
     - How the genome's sequences were grouped: ``assembly``, ``taxid`` or ``contig`` (a single sequence).
   * - ``organelle``
     - Only for an organelle genome: ``mitochondrion`` or ``plastid``.
   * - ``sequenceType``
     - ``chromosome`` when every sequence of the genome is known to be a chromosome.
   * - ``refLength``
     - Genome length used (*L*), leaving out any short sequences.
   * - ``nContigs``, ``contigsHit``
     - Number of sequences in the genome, and how many of them have reads.
   * - ``reads``
     - Reads placed on the genome (*n*).
   * - ``bins``
     - Number of bins (*N*).
   * - ``binsOccupied``, ``binsExpected``
     - Bins with reads (*B*\ :sub:`obs`) and the number expected if the reads were spread at random
       (*B*\ :sub:`exp`).
   * - ``meanAlignedLength``
     - Mean alignment length on the reference (*ā*), used for the edge correction.
   * - ``spreadRatio``
     - *B*\ :sub:`obs` / *B*\ :sub:`exp`. Left out when there are fewer than ``GenomeSpreadMinReads`` reads.
   * - ``informative``
     - Only present, as ``false``, when the mean alignment covers more than half of the genome; there is then no
       ``spreadRatio``.
   * - ``nGenomes``
     - Number of genomes the taxon's reads were placed on.
   * - ``largestContigReadShare``, ``largestContigLengthShare``
     - For genomes of more than one sequence: the largest sequence's share of the reads and of the genome length.

``genome_spread.json``
^^^^^^^^^^^^^^^^^^^^^^

Written to the sample's folder after every chunk, for the GUI's coverage strip. It holds every taxon with at least
``GenomeSpreadMinReads`` reads on its representative genome:

* ``meta``: the MARTi version, when the file was written, the genome reference table used, and three read counts:
  ``readsPlaced`` (species-level reads placed on a genome), ``readsNotPlaced`` (species-level reads none of whose hits
  were in the table) and ``readsPlacedOnLeadingGenome`` (reads placed on their species' leading genome rather than on
  a better-scoring hit to another genome). A high ``readsNotPlaced`` usually means the table doesn't match the BLAST
  database.
* ``maxBins`` and ``minReads``: the settings used.
* ``taxa``: keyed by NCBI taxon ID. Each entry has the taxon's ``name``, all the fields above, and:

  * ``contigs``: each sequence's accession (``id``), the bin it starts at (``startBin``), ``length``, ``reads``,
    whether it is the ``largest``, and its ``type`` (chromosome, plasmid, mitochondrion, plastid) and short ``name``
    where known. Up to 200 sequences are listed; ``contigsNotShown`` says how many more there are.
  * ``counts``: ``[bin, reads]`` pairs for the bins with reads.
  * ``otherGenomes``: up to five other genomes the taxon's reads were placed on, with their read counts.
