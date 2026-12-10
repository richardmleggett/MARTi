.. _lca:

How BLAST reads are assigned to taxa (LCA)
==========================================

When reads are classified with BLAST (or Diamond), MARTi assigns each read to a taxon using a Lowest Common Ancestor
(LCA) algorithm. A read often matches several reference sequences almost equally well, for example several species in
the same genus. Instead of picking one of these, MARTi assigns the read to the most specific taxon that all the good
matches share. A read that matches three *Escherichia coli* strains equally well is assigned to *E. coli*. A read
that matches *E. coli* and *Shigella flexneri* equally well is assigned to the family Enterobacteriaceae.

This page explains the steps MARTi follows and which config file settings control each one. The settings are listed
in :ref:`configfiles` under *LCA classification settings*. Centrifuge and Kraken2 do their own taxonomic assignment,
so these settings don't apply to them.

Overview
--------

Each chunk of reads is BLASTed against the database of the BLAST process that has ``UseToClassify`` set. MARTi
then works through the BLAST hits one read at a time:

1. Reads shorter than ``LCAMinReadLength`` are set aside.
2. Each hit is checked against the alignment filters. Hits that fail are discarded.
3. Of the hits that remain, the one with the highest bit score becomes the read's best hit.
4. Hits whose bit scores fall below ``LCAScorePercent`` of the best hit's are discarded.
5. The read is assigned to the lowest common ancestor of the first ``LCAMaxHits`` hits left.

After the reads are assigned, MARTi builds the taxonomic tree. Taxa with too few reads are then merged upwards using
the minimum abundance cutoff (step 6 below).

Step 1: read length
-------------------

Reads shorter than ``LCAMinReadLength`` (default 0, so off) are not classified. This happens after the
``ReadFilterMinLength`` pre-filter, so it only has an effect if set higher than that. These reads are counted
separately in the sample's statistics.

Step 2: filtering each alignment
--------------------------------

Each BLAST hit for the read is checked against these thresholds:

.. list-table::
   :header-rows: 1
   :widths: 30 70

   * - Setting
     - A hit is discarded if...
   * - ``LCAMinIdentity`` (default 70)
     - its percent identity (BLAST ``pident``) is below this value.
   * - ``LCAMinLength`` (default 150)
     - its alignment length in bases is below this value. This is the length of the aligned region, not the read.
   * - ``LCAMinQueryCoverage`` (default 0)
     - its query coverage (BLAST ``qcovs``) is below this value.
   * - ``LCAMinCombinedScore`` (default 0)
     - its percent identity plus its query coverage is below this value. For example, with a value of 170, a hit with
       90% identity needs at least 80% query coverage.

The query coverage checks are only made when the BLAST output includes query coverage.

The checks are made on every hit separately, before the best hit is chosen. A hit that fails can't become the
best hit, and it can't affect the read's assignment. If no hits pass, the read is not assigned. It is counted with
the reads that failed the alignment filters, not with the reads that had no BLAST hits.

.. note::
   Before MARTi Engine v1.1.1, the thresholds were applied only to the read's best hit, after it had been chosen. If
   the best hit failed, the whole read was left unassigned, even if other hits passed. When two hits had equal scores,
   which one counted as best depended on their order in the BLAST output, so the result could change with row order.
   Hits that failed the thresholds could also still contribute to the LCA when the best hit passed. From v1.1.1,
   every hit is filtered first. Re-running an older analysis with v1.1.1 (for example with ``-dontrunblast``, see
   :ref:`continuing`) may assign some reads that were previously unassigned. A few reads may also move to a more
   specific taxon.

Step 3: choosing the best hit
-----------------------------

Of the hits that passed the filters, the one with the highest bit score becomes the read's best hit. If two hits
have the same bit score, the one with the lower E-value is preferred. If the E-values are also equal, the one with
the higher identity is preferred. The best hit sets the bit score cutoff for step 4. The best-hit identity and query
coverage in :ref:`readstats` also come from the highest-scoring hit that passed the filters.

Step 4: the bit score window
----------------------------

Only hits scoring close to the best hit are considered for the LCA. A hit is kept if its bit score is at least
``LCAScorePercent`` (default 90) percent of the best hit's bit score. With the default of 90 and a best bit score of
500, hits scoring 450 or more are kept.

The window is measured from the best hit that passed the alignment filters in step 2. A hit with a higher bit score
that failed the filters doesn't move the window.

Lowering ``LCAScorePercent`` lets more distant matches into the LCA, so reads tend to be assigned higher up the tree.
Raising it towards 100 keeps only near-equal matches, so reads tend to be assigned to more specific taxa.

Step 5: finding the lowest common ancestor
------------------------------------------

MARTi looks up each remaining hit's taxon in the NCBI taxonomy and follows it up to the root. It then walks down from
the root one level at a time. It stops at the first level where the hits don't all share the same taxon. The read is
assigned to the last taxon they all shared.

* Only the first ``LCAMaxHits`` (default 100) remaining hits are used, in the order BLAST wrote them. BLAST lists
  hits for a read from best to worst, so these are the highest-scoring hits.
* Hits whose accession couldn't be matched to a taxon are ignored.
* If ``LCALimitToSpecies`` is set, MARTi stops at species level, so reads are never assigned to a strain or other
  rank below species.

The assignment for each read is written to the ``_perread.txt`` files, with the taxon's ID, name and rank, and the
best and mean identity of the hits used.

Step 6: the minimum abundance cutoff
------------------------------------

After all the reads in a sample are assigned, MARTi can merge rare taxa upwards. Any taxon with fewer reads assigned
to it than the cutoff has those reads moved up to its parent. This repeats up the tree until every taxon shown meets
the cutoff. The cutoff is a percentage of either all reads that passed the pre-filters or only the assigned reads, as
set by ``LCAMinSupportDenominator``.

The Engine writes results at cutoffs of 0, 0.005, 0.05, 0.1, 1 and 2%, and the GUI's options bar chooses between
them. See the :ref:`FAQs <faqs>` for advice on which cutoff to use.

Worked example
--------------

This read had two BLAST hits to rock pigeon (*Columba livia*) with the same bit score and E-value. The run used
``LCAMinIdentity:75`` and ``LCAMinLength:150``.

.. list-table::
   :header-rows: 1

   * - BLAST order
     - Identity
     - Length
     - Bit score
     - E-value
     - Passes filters?
   * - 1
     - 72.7%
     - 458 bp
     - 134
     - 2.98e-26
     - No (identity below 75%)
   * - 2
     - 78.4%
     - 222 bp
     - 134
     - 2.98e-26
     - Yes

From v1.1.1, hit 1 is discarded in step 2, hit 2 becomes the best hit, and the read is assigned to *Columba livia*.
The result is the same whichever order BLAST writes the hits in.

In earlier versions, hit 1 became the best hit because it came first and nothing broke the tie. It then failed the
identity threshold, so the whole read was left unassigned. With the rows in the opposite order, the read would have
been assigned to *Columba livia*.
