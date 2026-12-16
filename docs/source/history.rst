Change history
==============

Version 1.1.1 (in development)
------------------------------

MARTi Engine:

* Genome spread (development feature): how evenly the reads assigned to each species are spread across its genome,
  to help spot misclassifications. Needs a genome reference table for the classifying BLAST database, built with the
  new ``scripts/build_genome_table.py``. New ``GenomeTable`` BLAST process option and ``GenomeSpread...`` settings.
  Results in the tree files and a new ``genome_spread.json``. See :ref:`genomespread`.
* Read statistics: mean read length and mean read quality for every taxon and for the whole sample, with any
  classifier; for BLAST classifications also the mean identity and query coverage of each read's best hit, with a
  histogram of best-hit identities. Results in the tree files and ``sample.json``. See :ref:`readstats`.
* Corrected the check on the number of fields in BLAST output lines.
* The ``meanIdentity`` and ``meanMaxIdentity`` values in the tree files were worked out after being written, so they
  lagged one write behind (0.0 when a taxon first appeared). They are now current.
* LCA filters (``LCAMinIdentity``, ``LCAMinLength``, ``LCAMinQueryCoverage`` and ``LCAMinCombinedScore``) are now
  applied to each BLAST hit before the read's best hit is chosen. Previously they were only applied to the best hit,
  so a read could be left unassigned when that hit failed even though other hits passed. With tied bit scores and
  E-values, the result also depended on the order of the BLAST output. Hits that fail the filters no longer
  contribute to the LCA, and the ``LCAScorePercent`` window is now measured from the best hit that passed. Some reads
  that were previously unassigned will now be assigned, and a few may be assigned to a more specific taxon. See
  :ref:`lca`.
* The identity tie-break added in v1.0.0 now only applies when the E-values are also equal.
* New ``-analysisdir <dir>`` option to re-run the analysis using the existing BLAST, Kraken2 and Centrifuge output in
  the sample directory while writing the results to ``<dir>``, leaving the original untouched. ``-sampledir`` and ``-runname`` on
  the command line now override the config file. See :ref:`analysisdir`.

MARTi GUI:

* Added a :ref:`Projects page <guiprojects>` to create and manage projects, see how many samples are loaded and open
  a project's results. The Samples page can switch projects and keep selections for comparisons across projects.
* Added a :ref:`versioned projects.json format <projects>` with stable UUIDs, display names and separate sharing
  tokens. The migration command preserves existing UUID-based project links.
* Added optional :ref:`server accounts <guiaccounts>` with administrator-managed project access for collaborators.
* Added :ref:`watched folder management <guiwatchedfolders>` in regular mode. Start the GUI without an output path,
  browse for folders on the server and add or remove watches without restarting. Use **Browse for results** to
  restore results to an empty project.
* Genome spread column in the Dashboard taxa table, and a coverage strip showing where a taxon's reads landed on its
  genome. Genome spread columns in the Samples page export.
* Read statistics columns in the Dashboard taxa table (chosen from a new *Columns* menu) and the Samples page export,
  and a *Reads* section in the taxon panel. The *Columns* menu also controls the Genome spread column, which is shown
  automatically when a sample has genome spread data. Values a sample doesn't have are greyed out in the menu.
* Added a **Taxonomic group** selector to filter Dashboard and Compare taxonomy views and the Compare UpSet plot
  to a broad group such as Bacteria, Fungi or Viruses. On narrower screens, **Taxonomy options** opens the controls
  and shows a summary of the active settings beside the button.

marti-llm:

* ``unusual_features`` lists taxa with low genome spread, and taxa whose reads align much worse than the rest of the
  sample.

Documentation:

* New page describing :ref:`how MARTi's LCA algorithm assigns BLAST reads to taxa <lca>`.
* Updated the Projects, Samples and Compare guides and refreshed the Projects and Samples screenshots. Removed
  obsolete Bioconda version notes from the installation guide, quick start and tutorial.

Version 1.0.0 (22 Oct 2026)
---------------------------

MARTi Engine:

* Diversity measures (Shannon, Pielou, Simpson, inverse Simpson, Simpson evenness and Chao1) calculated after every
  chunk and written to the accumulation files. See :ref:`diversity`.
* Taxa accumulation curves now count the taxa present at the end of the run, so they no longer dip when the LCA cutoff
  moves reads to a higher taxon.
* Trees and accumulation data also written at a 0.005% minimum abundance cutoff.
* New ``LCAMinSupportDenominator`` option, to apply the minimum abundance cutoff as a percentage of all filtered reads
  or of assigned reads.
* When BLAST hits have equal scores and E-values, the hit with the higher identity is now preferred.
* Corrected a thread synchronisation issue in classification.

MARTi GUI (versions 1.0.0 to 1.0.8, October-November 2026):

* Dashboard and Compare pages reorganised into tabs, with new Diversity, Sample relationships (PCoA, UPGMA clustering
  and distance heatmap), Taxon relationships (correlations, co-occurrence network and UpSet plot) and AMR views.
* Compare page groups, browser-only sample names, and project ``sampleGroups`` and ``heatmapTaxaPresets``.
* New Taxa heatmap options (custom taxa, presets, traffic-light colours, bubbles) and Taxon trends plot.
* Samples page search with ``taxon:`` and other filter tokens, and a new Export data card.
* Settings and Export buttons on most plots.
* Optional AI features: narrative analysis on the Dashboard and the Ask AI chat panel. See :ref:`ai`.
* The sample map reads coordinates from ``sampleLocation`` (as written by the Engine) as well as ``location``.
* Restricted mode is enforced by the server: requests to rename samples or start analyses are refused.

marti-llm (new):

* MCP server for using MARTi's results with AI assistants. See :ref:`mcp`.

Version 0.9.33 (11 June 2026)
-----------------------------

* Added new NCBI ranks for domain, realm, cellular root, acellular root.
* Writes tree at 0.05% abundance in addition to 0, 0.1, 1, 2.
* Corrected bug on parsing CARD accessions.
* Early support for AI integration (inaccessible to the user at this point).

Version 0.9.31 (7 Nov 2025)
---------------------------

* Fixed bug with obtaining Kraken version.

Version 0.9.30 (19 Oct 2025)
----------------------------

* Fixed bug with amr.json generation.

Version 0.9.29 (5 Seo 2025)
----------------------------

* Added TaxaFilter and Options to Centrifuge.

Version 0.9.27 (9 Jul 2025)
----------------------------

* Changes/bug fixes to continuation code.

Version 0.9.26 (30 Jun 2025)
----------------------------

* Now aborts when Kraken2 or Centrifuge jobs fail.

Version 0.9.25 (25 Jun 2025)
----------------------------

* Removed repeated alerts.

Version 0.9.23 (19 Feb 2025)
----------------------------

* Added alerts.json file generation to back-end.

Version 0.9.22 (16 Feb 2025)
----------------------------

* Added ability to continue from aborted position.
* Removed need for marti_engine_options.txt file.
* Reads filtered through LCAMinReadLength are now marked as unclassified.
* Better reporting of SLURM errors.
* GUI updates and fixes.

Version 0.9.20 (23 Jan 2025)
----------------------------

* GUI updates and fixes.
* Added LCAMinReadLength option.

Version 0.9.18 (17 Oct 2024)
----------------------------

* New map view in samples view.
* Changes to default options.
* Minor changes to job handling on SLURM (e.g. naming)

Version 0.9.16 (1 Mar 2024)
---------------------------

* Added DIAMOND support.
* Various GUI updates.

Version 0.9.15 (30 Nov 2023)
----------------------------

* Centrifuge support.
* Metadata support.
* Support for abundance by base pairs rather than read count.
* Better default values for parameters and updated documentation to match.
* LCALimitToSpecies option added and turned off by default (was previously turned on).
* Changed error handling so that MARTi only warns when errors appear in the BLAST log. Only stops running if SLURM return code is an error.
* Removed some legacy code.
* New GUI options in marti_engine_options.

Version 0.9.14 (16 Jun 2023)
----------------------------

* First release with SLURM support.
