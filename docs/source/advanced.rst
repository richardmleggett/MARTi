.. _advanced:

Advanced features
=================

Re-running analysis without running BLAST
-----------------------------------------

Sometimes you might want to re-run the analysis without re-running all the BLAST jobs - for example, if there is a new version of MARTi, or if you change some of the analysis parameters. You can do this using the -dontrunblast option on the command line when launching the MARTi Engine.

When you do this, the BLAST results will not be overwritten but other files will. If you want to keep the previous analysis results for comparison, the easiest way is to make a copy of the marti and lcaparse directories within the sample directory. This options will also work for Centrifuge and Kraken2 processes.

.. _analysisdir:

Re-running analysis into a new sample directory
-----------------------------------------------

To keep the previous results untouched, use ``-analysisdir`` with the path of a new sample directory. MARTi reads the
existing BLAST, Kraken2 and Centrifuge output from the sample directory in the config file (``SampleDir``) and writes
everything else to the new directory, which is created if needed::

    marti -config config.txt -analysisdir /path/to/new_sample -runname NewSampleName

* ``-analysisdir`` implies ``-dontrunblast``. Nothing is written to the original sample directory: BLAST is not run
  and BLAST files are not compressed.
* The reads are filtered again from the raw data directory into the new sample directory, so, as with
  ``-dontrunblast``, you need the same read filter and chunk settings (``ReadFilterMinQ``, ``ReadFilterMinLength``,
  ``ReadsPerBlast``) as the original run. Chunks whose BLAST, Kraken2 or Centrifuge output can't be found are skipped.
* The LCA parse files, MEGAN files, AMR results and MARTi results are all made fresh in the new sample directory.
* ``-runname`` overrides ``RunName``/``SampleName`` in the config file. Give the new run a different name if both
  sample directories are in folders watched by the same MARTi GUI: the GUI tells samples apart by name, so two with
  the same name would clash. (``-sampledir`` likewise overrides ``SampleDir``.)
* If ``-analysisdir`` is the same as the sample directory, it is treated as ``-dontrunblast``.
