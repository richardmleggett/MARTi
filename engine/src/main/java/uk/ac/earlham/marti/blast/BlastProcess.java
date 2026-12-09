 /*
 * Author: Richard M. Leggett
 * © Copyright 2021 Earlham Institute
 */
package uk.ac.earlham.marti.blast;

import uk.ac.earlham.marti.megan.MeganFileSet;
import java.io.BufferedReader;
import java.io.File;
import uk.ac.earlham.marti.core.MARTiAlert;
import uk.ac.earlham.marti.core.MARTiEngineOptions;
import uk.ac.earlham.marti.schedule.SlurmScheduler;

/**
 * Represents a BLAST process in the config file - parses and stores options.
 * 
 * @author Richard M. Leggett
 */

public class BlastProcess {
    private MARTiEngineOptions options;
    private String blastName = null;
    private String blastTask = null;
    private String blastDatabase = null;
    private String blastMemory = null;
    private String jobQueue = null;
    private String taxaFilter = "";
    private String negativeTaxaFilter = "";
    private String maxE = "0.001";
    private String maxTargetSeqs = "100";
    private String dustString = "";
    private String processOptions = "";
    private int runMeganEvery = 0;
    private int numThreads = 1;
    private boolean classifyThis = false;
    private String genomeTable = null;
    private MeganFileSet meganFileSet = null;
    
    public BlastProcess(MARTiEngineOptions meo) {
        options = meo;
        meganFileSet = new MeganFileSet(options);
    }
    
    public MeganFileSet getMeganFileSet() {
        return meganFileSet;
    }

    public String readConfigFile(BufferedReader br) {
        String line = null;
        
        // Default job queue
        jobQueue = options.getQueue();
        
        boolean keepReading = true;
        try {
            do {
                line = br.readLine();
                if (line != null) {
                    line = line.trim();
                    if (line.length() > 1) {
                        if (!line.startsWith("#")) {
                            String[] tokens = line.split(":");
                            if (tokens[0].compareToIgnoreCase("Name") == 0) {
                                blastName = tokens[1];
                            } else if (tokens[0].compareToIgnoreCase("Program") == 0) {
                                blastTask = tokens[1];
                            } else if (tokens[0].compareToIgnoreCase("Database") == 0) {
                                blastDatabase = tokens[1];
                            } else if (tokens[0].compareToIgnoreCase("Memory") == 0) {
                                blastMemory = tokens[1];
                            } else if (tokens[0].compareToIgnoreCase("Queue") == 0) {
                                jobQueue = tokens[1];
                            } else if (tokens[0].compareToIgnoreCase("TaxaFilter") == 0) {
                                taxaFilter = tokens[1];
                            } else if (tokens[0].compareToIgnoreCase("NegativeTaxaFilter") == 0) {
                                negativeTaxaFilter = tokens[1];
                            } else if (tokens[0].compareToIgnoreCase("MaxE") == 0) {
                                maxE = tokens[1];
                            } else if (tokens[0].compareToIgnoreCase("MaxTargetSeqs") == 0) {
                                maxTargetSeqs = tokens[1];
                            } else if (tokens[0].compareToIgnoreCase("RunMeganEvery") == 0) {
                                runMeganEvery = Integer.parseInt(tokens[1]);
                            } else if (tokens[0].compareToIgnoreCase("BlastThreads") == 0) {
                                numThreads = Integer.parseInt(tokens[1]);
                            } else if (tokens[0].compareToIgnoreCase("UseToClassify") == 0) {
                                classifyThis = true;
                            } else if (tokens[0].compareToIgnoreCase("Dust") == 0) {
                                //dustString = "'" + tokens[1].replaceAll("^'+", "").replaceAll("'+$", "") + "'";
                                dustString = tokens[1].replaceAll("^'+", "").replaceAll("'+$", "");
                            } else if (tokens[0].compareToIgnoreCase("GenomeTable") == 0) {
                                // Path may contain ':' (e.g. Windows drive), so take everything after the first one
                                genomeTable = line.substring(line.indexOf(':') + 1).trim();
                                if (genomeTable.isEmpty()) {
                                    genomeTable = null;
                                }
                            } else if (tokens[0].compareToIgnoreCase("options") == 0) {
                                processOptions = tokens[1];
                            } else {
                                keepReading = false;
                            }
                        }
                    }
                }              
            } while ((line != null) && (keepReading));
        } catch (Exception e) {
            System.out.println("readConfigFile Exception:");
            e.printStackTrace();
            System.exit(1);
        }
        
        if (blastName == null) {
            System.out.println("Error: missing BLAST name.");
            options.addAlert(new MARTiAlert(MARTiAlert.TYPE_ERROR, "Error: missing BLAST name in BLAST process. Analysis stopped."));
            options.writeAlertsFile();
            System.exit(1);
        }

        if (blastTask == null) {
            System.out.println("Error: missing BLAST program.");
            options.addAlert(new MARTiAlert(MARTiAlert.TYPE_ERROR, "Error: missing BLAST program in BLAST process. Analysis stopped."));
            options.writeAlertsFile();
            System.exit(1);
        }

        if (blastDatabase == null) {
            System.out.println("Error: missing BLAST database.");
            options.addAlert(new MARTiAlert(MARTiAlert.TYPE_ERROR, "Error: missing BLAST database in BLAST process. Analysis stopped."));
            options.writeAlertsFile();
            System.exit(1);
        }

        if (options.getJobScheduler() instanceof SlurmScheduler) {    
            if (blastMemory == null) {
                System.out.println("Error: missing memory in BLAST process config.");
                options.addAlert(new MARTiAlert(MARTiAlert.TYPE_ERROR, "Error: missing memory in BLAST process. Analysis stopped."));
                options.writeAlertsFile();
                System.exit(1);
            }
            
            if (jobQueue == null) {
                System.out.println("Error: missing job queue in BLAST process config.");
                options.addAlert(new MARTiAlert(MARTiAlert.TYPE_ERROR, "Error: missing job queue in BLAST process. Analysis stopped."));
                options.writeAlertsFile();
                System.exit(1);
            }
        }
        
        //if (blastName.equalsIgnoreCase("nt")) {
        //    classifyThis = true;
        //    System.out.println("Blast process "+blastName+" will provide classifications");
        //} else {
        //    System.out.println("Blast process "+blastName);
        //}
        
        if (blastName.equalsIgnoreCase("card")) {
            File dbFile = new File(blastDatabase);
            String dbDir = dbFile.getParent();
            options.registerCARDDatabase(dbDir);
        }

        return line;
    }
    
    public boolean useForClassifying() {
        return classifyThis;
    }
    
    public String getBlastName() {
        return blastName;
    }
    
    public int getNumThreads() {
        return numThreads;
    }
    
    public String getBlastTask() {
        return blastTask;
    }
    
    /**
     * Genome reference table for the genome spread measure (built by scripts/build_genome_table.py),
     * or null if none was given.
     */
    public String getGenomeTable() {
        return genomeTable;
    }
    
    public String getBlastDatabase() {
        return blastDatabase;
    }
    
    public String getBlastMemory() {
        return blastMemory;
    }
    
    public String getJobQueue() {
        return jobQueue;
    }
    
    public String getTaxaFilter() {
        return taxaFilter;
    }
    
    public String getNegativeTaxaFilter(){
        return negativeTaxaFilter;
    }
    
    public String getMaxE() {
        return maxE;
    }
    
    public String getMaxTargetSeqs() {
        return maxTargetSeqs;
    }
       
    public int getRunMeganEvery() {
        return runMeganEvery;
    }    
    
    public void checkForMeganInitiation() {
        meganFileSet.checkForMeganInitiation(this);
    }
    
    public void setClassifyThis() {
        classifyThis = true;
    }
    
    public String getDustString() {
        return dustString;
    }
    
    public String getProcessOptions() {
        return processOptions;
    }
}
