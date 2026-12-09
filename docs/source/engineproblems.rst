.. _engineproblems:

Engine problems
===============

Troubleshooting principles
--------------------------

If the MARTi Engine doesn't seem to be working, there are a number of places to go to work out what is going wrong:

* The output to screen, or if using SLURM, the out/err log files.
* The MARTiEngine log - found as sampledir/logs/engine.txt.
* The MARTiEngine scheduler log - found as sampledir/logs/scheduler.txt.

BLAST problems
--------------

BLAST problems can often be diagnosed by looking at the screen output. For example::

   Warning: Error message found in /mnt/shared/projects/LocationSampling/LonCol_Pool2_12092019/marti/logs/megablast_nt/barcode06/fastq_runid_1fec5f69d7b44c09bd896163c8d8b9fd176f2adb_0_filtered_812.log
   Message is BLAST Database error: No alias or index file found for nucleotide database [/mnt/shared/projects/LocationSampling/240615_rerun/3_marti/blast_nt_ln/nt] in search path [/mnt/shared/projects/LocationSampling/240615_rerun/3_marti::]
   Please check results carefully.

Messages like these come straight from BLAST and problems can be diagnosed without reference to MARTi. In the example above, there are missing BLAST files in the specified database path.

.. _genomespread-problems:

Genome spread problems
----------------------

:ref:`Genome spread <genomespread>` is a development feature. If it doesn't appear, look for these messages in the
engine log (``logs/engine.txt`` in the sample's folder):

* ``Genome spread: no GenomeTable for the classifying BLAST process, so not calculated`` - the config file you ran with
  has no ``GenomeTable:`` line in the BLAST process marked ``UseToClassify``. The engine doesn't look for a table on its
  own. Add the line (and add it to ``marti_engine_options.txt`` too, so new config files include it).
* ``Warning: couldn't load genome reference table ...`` - the path is wrong or the file can't be read; the message
  gives the reason. Keep the table's ``.groups`` file next to it.
* ``Timing: Genome spread for barcode ... placed 0 of N reads`` - the table loaded but no reads matched it. Compare the
  second column of a BLAST output file with the first column of the table. IDs like ``gnl|BL_ORD_ID|1234`` mean the
  database was built without ``-parse_seqids`` (see :ref:`blastdbs`); otherwise the table was probably built from a
  different database or version. ``readsNotPlaced`` in ``genome_spread.json`` counts reads that couldn't be placed.

If the engine output has ``genomeSpread`` in the tree files but the Dashboard doesn't show it, check that the GUI is the
current version and has been restarted, and that the taxa table is at species level: genome spread is only
calculated for species and strains.

To add genome spread to an analysis that has already run, add the ``GenomeTable`` line and run it again on the same
sample folder with ``-dontrunblast``. The existing BLAST results are reused, as long as they haven't been deleted
(``AutodeleteBlastResults``) and the chunking settings (``ReadsPerBlast`` and the read filters) are unchanged.

Java heap problems
------------------

For large samples, it's possible that the Java heap size will be exceeded. This might result in exceptions similar to the example below::

   Exception in thread "pool-1-thread-1" java.lang.OutOfMemoryError: Java heap space
           at java.base/java.util.Arrays.copyOf(Arrays.java:3481)
           at java.base/java.util.ArrayList.grow(ArrayList.java:238)
           at java.base/java.util.ArrayList.grow(ArrayList.java:245)
           at java.base/java.util.ArrayList.add(ArrayList.java:484)
           at java.base/java.util.ArrayList.add(ArrayList.java:497)
           at uk.ac.earlham.marti.filter.ReadFilterSample.processFile(ReadFilterSample.java:340)
           ...

In this case, you may need to edit the Java heap parameters which are specified in the marti file found in the bin directory of the MARTi code. Use a text editor to edit the line that looks something like this::

   JAVA_ARGS="-Xms1g -Xmx16g"

The xms parameter specifies the minimum heap size (in this case 1Gb) and the xmx parameter specifies the maximum heap size (16Gb here). 

