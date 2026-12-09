.. _readstats:

Read statistics
===============

For each taxon, MARTi reports the mean length and mean quality of its reads, and how well those reads match the
reference sequences they were assigned from: the mean percent identity and mean query coverage of each read's best
BLAST hit. Comparing these with the same values for the whole sample helps to spot assignments that may be wrong:

* **Low identity**: the reads match their best references less well than the sample's reads usually do. This
  usually means the organism itself isn't in the database, and its reads are landing on the closest relative that
  is. The taxon is then probably right at a higher rank (such as genus) but not at species level.
* **Low query coverage**: only part of each read matches. This points to chimeric reads, or to reads that match
  only a mobile element or a conserved gene (such as an rRNA gene) shared with the assigned taxon.
* **Unusual length or quality**: a taxon whose reads are much shorter or of lower quality than the rest of the
  sample may be an artefact, or a contaminant that came from a different library preparation.

None of these proves an assignment is wrong, but they are worth checking alongside :ref:`genome spread
<genomespread>`.

Read statistics need no extra settings or files. Read length and quality are calculated for every classifier
(BLAST, Kraken2 and Centrifuge). Identity, query coverage and the identity histogram come from BLAST alignments, so
they are only available for BLAST classifications: Kraken2 matches k-mers and Centrifuge reports a score, and
neither gives a percent identity.

How the values are calculated
-----------------------------

The values are worked out by the MARTi engine as each chunk of reads is classified, separately for each barcode.

**Which reads count.** Each read counts towards the taxon it was assigned to and every taxon above it, the same reads
as the summed read count. A genus's values therefore cover the reads assigned to the genus itself and to all its
species and strains.

**Read length and quality.** The length is the read's length in bases. The quality is the read's mean Q, worked out
the same way as for the ``ReadFilterMinQ`` filter: each base's quality score is turned into an error probability, the
probabilities are averaged, and the average is turned back into a Q value. This is lower than a plain average of the
quality scores, because a few poor bases count for more. The taxon's mean Q is the average of its reads' mean Qs.
Reads below ``ReadFilterMinQ`` or ``ReadFilterMinLength`` never reach classification, so they are not included.

**Identity and query coverage.** For each read, MARTi takes its best-scoring BLAST hit (highest bitscore) among the
hits that passed the LCA filters (``LCAMinIdentity``, ``LCAMinQueryCoverage`` and so on). That is the closest
reference the database has for the read. It isn't always a hit to the taxon the read was assigned to: for a read
assigned to a genus, it may be a hit to any species in that genus, and a species-level read's best hit may be to one
of its strains.

The identity is BLAST's percent identity (``pident``), which is measured over the aligned part of the read only. A
4,000 bp read whose best hit covers 500 bp at 99% identity counts as 99%. The query coverage is BLAST's percent of
the read covered by alignments to that reference sequence (``qcovs``, or ``qcovhsp`` with some BLAST versions), so
the two columns are best read together: high identity with low coverage points to a partial match (a shared gene or
mobile element), while low identity with high coverage points to a relative of the true organism.

The taxon's values are plain averages over its reads, with every read counting equally. For example, a species with
three reads whose best hits have 98%, 97% and 90% identity has a best-hit identity of 95%.

**Identity histogram.** For taxa with at least 10 reads, MARTi also counts how many reads' best hits fall into each
1% band of identity from 70% to 100%, with reads below 70% counted separately. A mixture of a close relative and a
more distant one shows up as two peaks, which an average hides.

**Sample values.** The same averages over every classified read in the sample (for BLAST, every read with a hit)
are written to ``sample.json``.

Judging the values
------------------

Read accuracy limits identity: with reads around Q12, even a perfect reference gives identities in the low to mid 90s.
So the GUI compares each taxon with its own sample rather than with fixed values. In the Dashboard, for taxa with at
least 10 reads:

.. list-table::
   :header-rows: 1
   :widths: 30 35 35

   * - Value
     - Amber when below the sample by
     - Red when below the sample by
   * - Best-hit identity
     - 2 to 5 percentage points
     - 5 or more percentage points
   * - Best-hit query coverage
     - 10 to 25 percentage points
     - 25 or more percentage points

These thresholds are rules of thumb. Read length and quality are not coloured, but their tooltips give the sample's
values for comparison.

Where to see them
-----------------

* **Dashboard taxa table.** The *Columns* menu above the table adds *Mean read length*, *Mean read quality*,
  *Best-hit identity* and *Best-hit query coverage* columns. They are hidden by default, and the choice is remembered
  in your browser. Hover over a value to compare it with the sample. Shown columns are included when the table is
  exported. Values the sample doesn't have (identity and coverage for Kraken2 and Centrifuge, or all four for runs
  from earlier MARTi versions) are greyed out in the menu; your choice is kept for samples that have them. See
  :ref:`guidashboard`.
* **Taxon panel.** Click a row in the taxa table to open the panel below it. The *Reads* section sits beside *Genome
  coverage* when the window is wide enough, and below it otherwise. It shows the identity histogram (with the
  sample's mean identity marked by a dashed red line), and under it the four values next to the sample's. For Kraken2
  and Centrifuge it shows only read length and quality, and the *Genome coverage* section is left out.
* **Samples page export.** The *Export data* card has *Mean read length*, *Mean read quality*, *Best-hit identity* and
  *Best-hit query coverage* columns. See :ref:`guisamples`.
* **AI assistant.** The ``unusual_features`` tool lists taxa that align much worse than the rest of the sample. See
  :ref:`mcp`.

The tree files also have older ``meanIdentity`` and ``meanMaxIdentity`` fields. These differ from the read statistics:
they cover only the reads assigned directly to the taxon (not its descendants), and they average each read's mean
identity over all its hits, and its best identity, respectively.

.. _readstats-output:

Output fields
-------------

Each node in the tree files (``tree_ms*.json``) that has reads gets a ``readStats`` object, and ``sample.json`` gets
one for the whole sample:

.. code-block:: json

   "readStats": {
     "reads": 412,
     "meanLength": 3812.6,
     "meanQ": 13.42,
     "meanIdentity": 95.87,
     "meanQueryCoverage": 91.3,
     "identityHistogram": {
       "min": 70,
       "binWidth": 1,
       "below": 2,
       "counts": [0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 2, 3, 4, 8, 12, 20, 25, 41, 60, 88, 92, 41, 10, 2, 0, 0]
     }
   }

.. list-table::
   :header-rows: 1
   :widths: 28 72

   * - Field
     - Meaning
   * - ``reads``
     - Classified reads at or below the taxon (or in the sample). For BLAST, reads with hits.
   * - ``meanLength``
     - Mean read length in bases.
   * - ``meanQ``
     - Mean of the reads' mean quality. Left out if no read has a quality.
   * - ``meanIdentity``
     - Mean percent identity of each read's best hit. BLAST only.
   * - ``meanQueryCoverage``
     - Mean percent query coverage of each read's best hit. BLAST only, and left out if the BLAST output has no query
       coverage.
   * - ``identityHistogram``
     - Only with at least 10 reads. ``counts`` has the number of reads whose best hit's identity falls in each band:
       the first is ``min`` to ``min`` + ``binWidth`` percent, and 100% goes in the last. ``below`` counts reads
       below ``min``.
