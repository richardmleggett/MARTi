/*
 * Author: Richard M. Leggett
 * © Copyright 2021 Earlham Institute
 */
package uk.ac.earlham.marti.core;

import uk.ac.earlham.marti.classify.*;
import uk.ac.earlham.marti.watcher.*;
import uk.ac.earlham.marti.blast.*;
import uk.ac.earlham.marti.centrifuge.*;
import uk.ac.earlham.marti.kraken2.*;
import uk.ac.earlham.marti.schedule.*;
import java.io.*;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import static java.nio.file.StandardCopyOption.REPLACE_EXISTING;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Hashtable;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

/**
 * Representation of program options and some global constants.
 * 
 * @author Richard M. Leggett
 */
public class MARTiEngineOptions implements Serializable {
    public enum MinSupportDenominator {
        FILTERED_READS,
        ASSIGNED_READS
    }    

    public static final boolean DEBUG_DONT_SUBMIT_JOB = false;
    private static final long serialVersionUID = MARTiEngine.SERIAL_VERSION;
    public final static int MAX_BARCODES = 100;
    public final static int MAX_KMER = 20000;
    public final static int MAX_READ_LENGTH = 1000000;
    public final static int MAX_READS = 1000000;
    public final static int FASTA = 1;
    public final static int FASTQ = 2;
    public final static int TYPE_TEMPLATE = 0;
    public final static int TYPE_COMPLEMENT = 1;
    public final static int TYPE_2D = 2;
    public final static int TYPE_ALL = -1;
    public final static int TYPE_INSERTION = 0;
    public final static int TYPE_DELETION = 1;
    public final static int TYPE_SUBSTITUTION = 2;
    public final static int READTYPE_COMBINED = 0;
    public final static int READTYPE_PASS = 1;
    public final static int READTYPE_FAIL = 2;
    public final static int MIN_ALIGNMENTS = 10;
    public final static int PROGRESS_WIDTH = 50;
    private MARTiProgress progressReport = new MARTiProgress(this);
    private String sampleDirectory = null;
    private String analysisDirectory = null;     // where existing BLAST/Kraken2/Centrifuge output is read from, if not sampleDirectory
    private String newSampleDirectory = null;    // from -analysisdir
    private boolean sampleDirectoryFromCommandLine = false;
    private boolean sampleDirectoryCreated = false;
    private String sampleName = null;
    private boolean sampleNameFromCommandLine = false;
    private String schedulerName="local";
    private String configFile = null;
    private String optionsFile = null;
    private RawDataDirectory rawDataDir = null;
    private int maxReads = 0;
    private boolean fixRandom = false;
    private long randomSeed = 0;
    private boolean extractingReads = false;
    private boolean convertingFastQ = false;
    private boolean aligningReads = false;
    private boolean parsingReads = false;
    private boolean blastingReads = false;
    private boolean centrifugingReads = false;
    private boolean kraken2ingReads = false;
    private boolean classifyingReads = true;
    private boolean mergeFastaFiles = false;
    private boolean force = false;
    private boolean testMode = false;
    private double minQForPass = -1;
    private int maxSchedulerJobs = 4;
    private int runMode = 0;
    private int readFormat = FASTA;
    private int numThreads = 8; // For ThreadPoolExecutor
    private int fileWatcherTimeout = 10;
    private int readsPerMultiFastq = 1;
    private String jobQueue = null;
    private MARTiLog logFile = new MARTiLog();
    private String readsDir = "fast5";
    private int returnValue = 0;
    private int readsPerBlast = 4000;
    private boolean clearLogsOnStart = true;
    private JobScheduler jobScheduler = null;
    private transient WatcherLog watcherReadLog = new WatcherLog(this);
    private transient WatcherLog watcherCardFileLog = new WatcherLog(this);
    private transient WatcherLog watcherntFileLog = new WatcherLog(this);
    private transient WatcherLog watcherCardCommandLog = new WatcherLog(this);
    private transient WatcherLog watcherntCommandLog = new WatcherLog(this);
    private transient ThreadPoolExecutor executor;
    private BlastHandler blastHandler = new BlastHandler(this);
    private CentrifugeHandler centrifugeHandler = new CentrifugeHandler(this);
    private Kraken2Handler kraken2Handler = new Kraken2Handler(this);
    private ReadClassifier readClassifier = null;
    private CentrifugeClassifier centrifugeClassifier = new CentrifugeClassifier(this);
    private Kraken2Classifier kraken2Classifier = new Kraken2Classifier(this);
    private ArrayList<BlastProcess> blastProcesses = new ArrayList<BlastProcess>();
    private ArrayList<CentrifugeProcess> centrifugeProcesses = new ArrayList<CentrifugeProcess>();
    private ArrayList<Kraken2Process> kraken2Processes = new ArrayList<Kraken2Process>();
    private boolean isMac = false;
    private String meganCmdLine = "MEGAN";
    private String meganLicense = "MEGAN5-academic-license.txt";
    //private String meganCmdLine="source MEGAN-5.11.3 ; /tgac/software/testing/MEGAN/5.11.3/x86_64/xvfb-run -d MEGAN";
    //private String meganLicense="/tgac/software/testing/MEGAN/5.11.3/x86_64/megan/MEGAN5-academic-license.txt";
    private BarcodesList barcodesList = null;
    private int maxJobs = 0;
    private boolean doingMeganMinSupport = false;
    private boolean doingMeganMinSupportPercent = true;
    private int meganMinSupport = 1;
    private double meganMinSupportPercent = 0.1;
    private boolean useXvfb = false;
    private String meganPropertiesFile = null;
    private int stopProcessingAfter = 0;
    private int timeLimit = 0;
    private boolean stopFlag = false;
    private boolean runBlastCommand = true;
    private boolean dontRunNt = false;
    private String taxonomyDir = null;
    private String accessionMapFile = "0";
    private int lcaMaxHits = 100;
    private double lcaScorePercent = 90;
    private int lcaMinIdentity = 70;
    private int lcaMinQueryCoverage = 0;
    private int lcaMinCombinedScore = 0;
    private int lcaMinLength = 150;
    private int lcaMinReadLength = 0;
    private int readFilterMinQ = 8;
    private int readFilterMinLength = 150;
    private MARTiResults martiResults = new MARTiResults(this);
    private String resultsFile = null;
    private boolean initMode = false;
    private boolean writeConfigMode = false;
    private boolean writeOptionsMode = false;
    private String initDir = null;
    private boolean haveReachedReadOrTimeLimit = false;
    private long startTime = System.nanoTime();
    private double walkoutMaxE = 0.001;
    private double walkoutMinID = 80.0;
    private int walkoutMinAlignmentLength = 100;  
    private int walkoutMinDistance = 50;
    private boolean runningCARD = false;
    private boolean autodeleteBlastFiles = false;
    private boolean autodeleteFastaChunks = false;
    private boolean autodeleteFastqChunks = false;
    private boolean autodeleteMetaMapsFiles = false;
    private String blastProcessNames = null;
    private String centrifugeProcessNames = null;
    private String kraken2ProcessNames = null;
    private String cardDBPath = null;
    private Hashtable<Integer, String> barcodeIDs = new Hashtable<Integer, String>();
    private Hashtable<Integer, String> barcodeUUIDs = new Hashtable<Integer, String>();
    private Hashtable<Integer, SampleMetaData> sampleMetaData = new Hashtable<Integer, SampleMetaData>();
    private BlastProcess vfdbBlastProcess = null;    
    private HashMap<Integer, String> sampleIdByBarcode = new HashMap<Integer,String>();
    private String optionsFilename = null;
    private MARTiEngineOptionsFile engineOptionsFile = null;
    private String classifyingProcessName = null;
    private boolean compressBlastFiles = true;
    private boolean limitToSpecies = false;
    private ReadStatistics readStatistics = new ReadStatistics(this);
    private int schedulerFileWriteDelay = 30 * 1000; // Allow 30s for file writing to finish before marking job as complete
    private int schedulerFileTimeout = 10 * 60 * 1000; // Allow 10 minutes between job completing and file appearing
    private int schedulerResubmissionAttempts = 2;
    private boolean rmlDebug = false;
    private ArrayList<MetaData> metaDataList = new ArrayList<MetaData>();
    private boolean continueFromPreviousPlace = true;
    private MARTiAlertsList alertsList = new MARTiAlertsList(this);
    private long lastWriteTime = 0L;
    private String AIModel = null;
    private String AIAPIKey = null;
    private int queryAIEvery = 0;
    private int genomeSpreadBins = 1000;
    private int genomeSpreadMinBinWidth = 100;
    private int genomeSpreadMinContigLength = 2000;
    private int genomeSpreadMinReferenceLength = 1000;
    private int genomeSpreadMinReads = 10;
    private long genomeSpreadMaxTableMemory = 2L << 30;   // 2 GB
    private int lastAIQuery = 0;
    private MinSupportDenominator minSupportDenominator = MinSupportDenominator.ASSIGNED_READS;
    
    public MARTiEngineOptions() {
        String osName = System.getProperty("os.name").toLowerCase();
        if (osName.startsWith("mac os x")) { 
            isMac = true;
            System.out.println("Mac OS X detected");
            meganCmdLine="/Applications/MEGAN5.11.3/MEGAN.app/Contents/MacOS/JavaApplicationStub";
            meganLicense="/Applications/MEGAN5/MEGAN5-academic-license.txt";
        }                                
    }
        
    public boolean isMac() {
        return isMac;
    }
    
    public String getMeganCmdLine() {
        return meganCmdLine;
    }
    
    public String getMeganLicense() {
        return meganLicense;
    }
        
    public void setReturnValue(int r) {
        returnValue = r;
    }
    
    public int getReturnValue() {
        return returnValue;
    }
    
    /**
     * Parse command line arguments.
     * @param args array of command line arguments
     */
    public void parseArgs(String[] args) {
        int i=0;
        boolean helpRequested = false;

        if (args.length < 1) {
            helpRequested = true;
        }
        
        if (args.length == 1) {
            if ((args[0].equalsIgnoreCase("-help")) || (args[0].equalsIgnoreCase("-h"))) {
                helpRequested = true;
            }
        }
        
        if (helpRequested) {
            System.out.println("To run a MARTi analysis:");
            System.out.println("");
            System.out.println("    marti -config <file> [options]");
            System.out.println("");
            System.out.println("Options:");
            System.out.println("-init to enter initialisation mode and output version information.");
            System.out.println("-options <filename> to specify the location of a marti_engine_options.txt file to use.");
            //System.out.println("-t|-numthreads <number> specifies the number of threads to use for external processes (default 5)");
            //System.out.println("-force to force ignore warnings");
            System.out.println("-loglevel <int> to set the level of logging to logs/engine.txt from 0 (none) to " + MARTiLog.LOGLEVEL_MAX +" (maximum) (default "+MARTiLog.LOGLEVEL_DEFAULT+")");           
            //System.out.println("-timeout to set the number of seconds before giving up waiting for new reads (default 2)");
            System.out.println("-fixrandom <long> to fix the random number seed used for debugging");
            System.out.println("-dontrunblast to re-run the analysis using existing BLAST, Kraken2 and Centrifuge output in the sample directory");
            System.out.println("-analysisdir <dir> to re-run the analysis using existing BLAST, Kraken2 and Centrifuge output in the sample directory,");
            System.out.println("    writing results to <dir> instead (implies -dontrunblast; the sample directory is not changed)");
            System.out.println("-sampledir <dir> to set the sample directory (overrides SampleDir in the config file)");
            System.out.println("-runname <name> to set the sample name (overrides SampleName in the config file)");
            System.out.println("-queue <name> to set default SLURM partition");            
            System.out.println("");
            System.out.println("To generate a new config file");
            System.out.println("");
            System.out.println("    marti -writeconfig <file> [options]");
            System.out.println("");
            System.out.println("To generate a new options file");
            System.out.println("");
            System.out.println("    marti -writeoptions <file>");
            System.out.println("");
            System.exit(0);
        }
                                                
        while (i < (args.length)) {
            if (args[i].equalsIgnoreCase("-config")) {
                configFile = args[i+1];
                i+=2;
            } else if (args[i].equalsIgnoreCase("-queue")) {
                jobQueue = args[i+1];
                i+=2;
            } else if (args[i].equalsIgnoreCase("-writeconfig")) {
                configFile = args[i+1];
                writeConfigMode = true;
                i+=2;
            } else if (args[i].equalsIgnoreCase("-writeoptions")) {
                if (args.length >= i+2) {
                    optionsFile = args[i+1];
                }
                writeOptionsMode = true;
                i+=2;
            } else if (args[i].equalsIgnoreCase("-test")) {
                testMode = true;
                i++;
            } else if (args[i].equalsIgnoreCase("-force")) {
                force = true;
                i++;
            } else if (args[i].equalsIgnoreCase("-maxreads")) {
                maxReads = Integer.parseInt(args[i+1]);
                i+=2;
            } else if (args[i].equalsIgnoreCase("-fasta") || args[i].equalsIgnoreCase("-a")) {
                    readFormat = FASTA;
                i++;
            } else if (args[i].equalsIgnoreCase("-fastq") || args[i].equalsIgnoreCase("-q")) {
                    readFormat = FASTQ;
                i++;
            } else if (args[i].equalsIgnoreCase("-fixrandom")) {
                fixRandom = true;
                randomSeed = Long.parseLong(args[i+1]);
                i+=2;                
            } else if (args[i].equalsIgnoreCase("-numthreads") || args[i].equalsIgnoreCase("-t")) {
                System.out.println("WARNING: -numthreads is deprecated and shouldn't be used.");
                numThreads = 3 + Integer.parseInt(args[i+1]);
                i+=2;
            } else if (args[i].equalsIgnoreCase("-keeplogs")) {
                clearLogsOnStart = false;
                i++;
            } else if (args[i].equalsIgnoreCase("-mergereads")) {
                mergeFastaFiles = true;
                i++;
            } else if (args[i].equalsIgnoreCase("-minquality")) {
                minQForPass = Double.parseDouble(args[i+1]);
                i+=2;
            } else if (args[i].equalsIgnoreCase("-loglevel")) {
                int l = Integer.parseInt(args[i+1]);
                logFile.setLogLevel(l);
                i+=2;
            } else if (args[i].equalsIgnoreCase("-dontrunblast")) {
                runBlastCommand = false;
                i++;
            } else if (args[i].equalsIgnoreCase("-dontrunnt")) {
                dontRunNt = true;
                i++;
            } else if (args[i].equalsIgnoreCase("-dontcontinue")) {
                continueFromPreviousPlace = false;
                i++;
            } else if (args[i].equalsIgnoreCase("-init")) {
                initMode = true;
                i++;
            } else if (args[i].equalsIgnoreCase("-rawdir")) {
                rawDataDir = new RawDataDirectory(this, args[i+1]);
                i+=2;                
            } else if (args[i].equalsIgnoreCase("-sampledir")) {
                sampleDirectory = args[i+1];
                sampleDirectoryFromCommandLine = true;
                i+=2;                
            } else if (args[i].equalsIgnoreCase("-analysisdir")) {
                newSampleDirectory = args[i+1];
                i+=2;
            } else if (args[i].equalsIgnoreCase("-runname")) {
                sampleName = args[i+1];
                sampleNameFromCommandLine = true;
                i+=2;                
            } else if (args[i].equalsIgnoreCase("-barcodes")) {
                if (args[i+1].length() > 0) {
                    barcodesList = new BarcodesList(args[i+1]);
                }
                i+=2; 
            } else if (args[i].equalsIgnoreCase("-blast")) {                
                blastProcessNames = args[i+1];
                i+=2; 
            } else if (args[i].equalsIgnoreCase("-centrifuge")) {                
                centrifugeProcessNames = args[i+1];
                i+=2; 
            } else if (args[i].equalsIgnoreCase("-kraken2")) {                
                kraken2ProcessNames = args[i+1];
                i+=2; 
            } else if (args[i].equalsIgnoreCase("-options")) {
                optionsFilename = args[i+1];
                i+=2;
            } else if (args[i].equalsIgnoreCase("-compressblast")) {
                compressBlastFiles = true;
                i++;
            } else if (args[i].equalsIgnoreCase("-dontcompressblast")) {
                compressBlastFiles = false;
                i++;
            } else if (args[i].equalsIgnoreCase("-rmldebug")) {
                rmlDebug = true;
                i++;
            } else {
                int iCurrent = i;
                
                if (i == iCurrent) {
                    System.out.println("Unknown parameter: " + args[i]);
                    System.exit(1);
                }
            }            
        }
        
        engineOptionsFile = new MARTiEngineOptionsFile(this);

        if (writeOptionsMode == true) {
            engineOptionsFile.writeOptionsFile(optionsFile);
            return;
        }
        
        engineOptionsFile.readOptionsFile();
                        
        if (writeConfigMode == true) {
            MARTiConfigFile mcf = new MARTiConfigFile(this);
            mcf.writeConfigFile(configFile);
            return;
        } else if (initMode == true) {
            if (initDir == null) {
                System.out.println("Error: you must specify an init directory in the config file");
                System.exit(1);
            }
        } else {            
            if (configFile != null) {
                readConfigFile();
            } else {
                System.out.println("Error: you must specify a config file");
                System.exit(1);
            }

            // -sampledir given but no SampleDir line in the config file
            if ((sampleDirectory != null) && (!sampleDirectoryCreated)) {
                setUpSampleDirectory();
            }

            checkAnalysisDirectory();

            readClassifier = new ReadClassifier(this);
            
            if (rawDataDir == null) {
                System.out.println("Error: you must specify a raw data directory in the config file");
                System.exit(1);
            } 

            if (rawDataDir.checkDirExists() == false) {
                System.exit(1);
            }        

            if (sampleName == null) {
                System.out.println("Error: you must specify a sample name in the config file");
                System.exit(1);
            }
            
            if (this.isClassifyingReads()) {
                if (taxonomyDir == null) {
                    System.out.println("Error: you must specify a TaxonomyDir in the config file if running a classifier.");
                    System.exit(1);
                }
            }

            if (sampleDirectory == null) {
                System.out.println("Error: You must specify a sample");
                System.exit(1);
            }

            // Check we have maxJobs set for this job scheduler
            if (maxJobs == 0) {
                if (schedulerName.equalsIgnoreCase("slurm")) {
                    maxJobs = 20;
                } else {
                    maxJobs = 2;
                }
                System.out.println("Warning: MaxJobs not defined, so setting to "+maxJobs);
            }

            // Create the job scheduler
            if ((schedulerName.equalsIgnoreCase("local") || (schedulerName.equals(""))) || (schedulerName.equals("debug"))) {
                jobScheduler = new SimpleJobScheduler(maxJobs, this);
                if (schedulerName.equals("debug")) {
                    jobScheduler.setDontRunCommand();
                }
                System.out.println("Using local scheduler");
            } else if (schedulerName.equalsIgnoreCase("slurm")) {
                jobScheduler = new SlurmScheduler(this);
                jobScheduler.setMaxJobs(maxJobs);
                System.out.println("Using SLURM scheduler");
            }
            
            if(resultsFile != null) {
                Path path = Paths.get(resultsFile);
                if(!Files.exists(path.getParent())) {
                    System.out.println("Error: Path to Results file does not exist.");
                    System.out.println(resultsFile);
                    System.exit(1);
                }
            }
            
            System.out.println("Number of cores: "+Runtime.getRuntime().availableProcessors()+"\n");
                
            executor = new ThreadPoolExecutor(numThreads, numThreads, 10, TimeUnit.SECONDS, new LinkedBlockingQueue<Runnable>());
        }
                 
        String cmdLineArgs="";
        for (int j=0; j<args.length; j++) {
            if (j>0) {
                cmdLineArgs+=" ";
            }
            cmdLineArgs+=args[j];
        }
        logFile.println("Arguments: "+cmdLineArgs);
    }    
    
    public void createSampleDirectory() {
        File s = new File(sampleDirectory);
        if (!s.exists()) {
            System.out.println("Warning: sample directory doesn't exist. Creating.");
            s.mkdir();
            if (!s.exists()) {
                System.out.println("Error: failed to create sample directory.");
                System.exit(1);
            }
        }

        if (!s.isDirectory()) {
            System.out.println("Error: sample doesn't point to a directory");
            System.exit(1);
        }

        sampleDirectory = s.getAbsolutePath();
        sampleDirectoryCreated = true;
            
        checkAndMakeDirectory(this.getLogsDir());
        logFile.open(this.getLogsDir() + "/engine.txt");        
    }

    /**
     * Called once the sample directory from the config file (or -sampledir) is known. If -analysisdir was
     * given, that sample directory becomes the analysis directory, which existing BLAST, Kraken2 and Centrifuge
     * output is read from, and results are written to the -analysisdir directory instead.
     */
    private void setUpSampleDirectory() {
        if (newSampleDirectory != null) {
            File a = new File(sampleDirectory);
            if (!a.isDirectory()) {
                System.out.println("Error: sample directory "+sampleDirectory+" (to read existing analysis files from) doesn't exist or isn't a directory");
                System.exit(1);
            }

            try {
                String existing = a.getCanonicalPath();
                String n = new File(newSampleDirectory).getCanonicalPath();
                if (existing.equals(n)) {
                    System.out.println("Warning: -analysisdir is the same as the sample directory, so treating it as -dontrunblast");
                    runBlastCommand = false;
                } else {
                    analysisDirectory = existing;
                    sampleDirectory = newSampleDirectory;
                }
            } catch (IOException e) {
                System.out.println("Error: couldn't resolve directory "+sampleDirectory+" or "+newSampleDirectory);
                System.exit(1);
            }
        }

        createSampleDirectory();
    }

    /**
     * If -analysisdir was given, nothing is written to the directory with the existing analysis files,
     * so BLAST is not run and BLAST files are not compressed.
     */
    private void checkAnalysisDirectory() {
        if (analysisDirectory == null) {
            return;
        }

        runBlastCommand = false;
        compressBlastFiles = false;

        System.out.println("Reading BLAST, Kraken2 and Centrifuge output from "+analysisDirectory);
        System.out.println("Writing results to "+sampleDirectory);
        System.out.println("(-analysisdir implies -dontrunblast; BLAST files won't be compressed)");
        logFile.println("Analysis directory: "+analysisDirectory);
        logFile.println("Sample directory: "+sampleDirectory);
    }

    /**
     * Directory containing BLAST, Kraken2 and Centrifuge output. This is the sample directory unless
     * -analysisdir was given.
     * @return directory name as String
     */
    public String getAnalysisDirectory() {
        if (analysisDirectory != null) {
            return analysisDirectory;
        }
        return sampleDirectory;
    }

    public boolean usingSeparateAnalysisDirectory() {
        return analysisDirectory != null;
    }
            
    public void setReadFormat(int f) {
        readFormat = f;
        //System.out.println("Read format "+f);
    }
        
    /**
     * Get sample name.
     * @return name String
     */
    public String getSampleName() {
        return sampleName;
    }
                
    /**
     * Get a type string (Template, Complement, 2D) from an integer.
     * @param n integer to convert
     * @return type String
     */
    public static String getTypeFromInt(int n) {
        String typeString;
        
        switch(n) {
            case TYPE_TEMPLATE: typeString = "Template"; break;
            case TYPE_COMPLEMENT: typeString = "Complement"; break;
            case TYPE_2D: typeString = "2D"; break;
            default: typeString = "Unknown"; break;
        }
        
        return typeString;
    }
    
    public static String getPassFailFromInt(int n) {
        String typeString;
        
        switch(n) {
            case READTYPE_PASS: typeString = "pass"; break;
            case READTYPE_FAIL: typeString = "fail"; break;
            default: typeString = "Unknown"; break;
        }
        
        return typeString;
    }

    /**
     * Get an error type string (Insertion, Deletion, Substitution) from an integer.
     * @param n error type integer
     * @return type String
     */
    public static String getErrorTypeFromInt(int n) {
        String typeString;
        
        switch(n) {
            case TYPE_INSERTION: typeString = "Insertion"; break;
            case TYPE_DELETION: typeString = "Deletion"; break;
            case TYPE_SUBSTITUTION: typeString = "Substitution"; break;
            default: typeString = "Unknown"; break;
        }
        
        return typeString;
    }
            
    public String getSampleDirectory() {
        return sampleDirectory;
    }

    public String getFastaDir() {
        return sampleDirectory + File.separator + "fasta";
    }

    public String getFastqDir() {
        return sampleDirectory + File.separator + "fastq";
    }    
    
    public String getFast5Dir() {
        // Check for full path
        if ((readsDir.startsWith("/")) || (readsDir.startsWith("~")) || (readsDir.startsWith("."))) {
            return readsDir;
        } else {
            return sampleDirectory + File.separator + readsDir;
        }
    }
        
    /**
     * Get FASTA directory.
     * @return directory name as String
     */
    public String getReadDir() {
        String dir;
        
        if (readFormat == FASTQ) {
            dir = getFastqDir();
        } else {
            dir = getFastaDir(); 
        }
                
        return dir;
    } 
    
    public String getExpectedReadFormat() {
        String format;
        
        if (readFormat == FASTQ) {
            format = "FASTQ";
        } else {
            format = "FASTA"; 
        }
        
        return format;
    }
    
    /**
     * Get logs directory.
     * @return directory name as String
     */
    public String getLogsDir() {
        return sampleDirectory + File.separator + "logs";
    } 
    
    public String getLCAParseDirectory() {
        return sampleDirectory + File.separator + "lcaparse";
    }

    public String getMARTiDirectory() {
        return sampleDirectory + File.separator + "marti";
    }
    
    public String getAMRDirectory() {
        return sampleDirectory + File.separator + "amr";
    }
                                   
    /**
     * Get maximum number of reads (used for debugging)
     * @return maximum number of reads
     */
    public int getMaxReads() {
        return maxReads;
    }
    
    public int getReadFormat() {
        return readFormat;
    }
        
    public int getRunMode() {
        return runMode;
    }
            
    public String getSchedulerName() {
        return schedulerName;
    }
    
    public int getNumberOfThreads() {
        return numThreads;
    }
    
    public String getQueue() {
        return jobQueue;
    }
    
    public MARTiLog getLog() {
        return logFile;
    }
    
    public boolean isBarcoded() {
        return barcodesList == null ? false:true;
    }
                                    
    public WatcherLog getWatcherReadLog() {
        return watcherReadLog;
    }

    public WatcherLog getWatcherCardFileLog() {
        return watcherCardFileLog;
    }
    
    public WatcherLog getWatcherCardCommandLog() {
        return watcherCardCommandLog;
    }

    public WatcherLog getWatcherntFileLog() {
        return watcherntFileLog;
    }
    
    public WatcherLog getWatcherntCommandLog() {
        return watcherntCommandLog;
    }    
    
    public boolean clearLogsOnStart() {
        return clearLogsOnStart;
    }
    
    public int getReadsPerMultiFastq() {
        return readsPerMultiFastq;
    }

    public int getReadsPerBlast() {
        return readsPerBlast;
    }
    
    public ThreadPoolExecutor getThreadExecutor() {
        return executor;
    }
    
    public boolean keepRunning() {
        return true;
    }
    
    public boolean isExtractingReads() {
        return extractingReads;
    }
    
    public boolean isConvertingFastQ() {
        return convertingFastQ;
    }
    
    public boolean isAligningRead() {
        return aligningReads;
    }

    public boolean isParsingRead() {
        return parsingReads;
    }    
    
    public boolean isBlastingRead() {
        return blastingReads;
    }
    
    public boolean isCentrifugingReads() {
        return centrifugingReads;
    }
    
    public boolean isKraken2ingReads() {
        return kraken2ingReads;
    }
    
    public int getFileWatcherTimeout() {
        return fileWatcherTimeout;
    }

    public void checkAndMakeDirectory(String dir) {
        File f = new File(dir);
        if (f.exists()) {
            if (!f.isDirectory()) {
                System.out.println("Error: " + dir + " is a file, not a directory!");
                System.exit(1);
            }
        } else {
            this.getLog().println("Making directory " + dir);
            f.mkdir();
        }
    }      
    
    // Directory structure
    // fast5
    //     - pass
    //         - BC01
    //         - BC02
    //     - fail
    //         - unaligned
    // fasta
    //     - pass
    //         - BC01
    //             - 2D
    //             - Template
    //             - Complement
    //         - BC02
    //         ...
    //     - fail
    public void makeDirectories() {
        checkAndMakeDirectory(this.getLogsDir());
        
        if (this.isExtractingReads()) {
            checkAndMakeDirectory(this.getReadDir());
            
            //if (this.isNewStyleDir()) {
            //    for (int i=READTYPE_PASS; i<=READTYPE_FAIL; i++) {
            //        String pf = NanoOKOptions.getPassFailFromInt(i);
            //        checkAndMakeDirectoryWithChildren(this.getReadDir() + File.separator + pf);
            //        if (this.processSubdirs()) {
            //            File inputDir = new File(this.getFast5Dir());
            //            File[] listOfFiles = inputDir.listFiles();
            //            for (File file : listOfFiles) {
            //                if (file.isDirectory()) {
            //                    checkAndMakeDirectoryWithChildren(this.getReadDir() + File.separator + file.getName());
            //                }
            //            }
            //        }
            //    }
            //}                
        }

        //if (this.isConvertingFastQ()) {
        //    checkAndMakeDirectory(this.getFastaDir());
        //}
        
        checkAndMakeDirectory(this.getFastqDir() + "_chunks");
        checkAndMakeDirectory(this.getFastaDir() + "_chunks");

        checkAndMakeDirectory(getMARTiDirectory());        
        
        if (this.isBlastingRead()) {
            //checkAndMakeDirectory(this.getReadDir() + "_chunks");
            checkAndMakeDirectory(this.getSampleDirectory() + File.separator + "megan");
        }
        
        if (this.classifyingReads) {
            checkAndMakeDirectory(getLCAParseDirectory());
        }
        
        if (runningCARD) {
            checkAndMakeDirectory(getAMRDirectory());
        }
             
        if (this.isBlastingRead()) {
            for (int i=0; i<blastProcesses.size(); i++) {
                BlastProcess bp = blastProcesses.get(i);                
                checkAndMakeDirectory(getSampleDirectory() + File.separator + bp.getBlastTask() + "_" + bp.getBlastName() + File.separator);
                checkAndMakeDirectory(getLogsDir() + File.separator + bp.getBlastTask() + "_" + bp.getBlastName() + File.separator);
            }
        }
        
        if(this.isCentrifugingReads()) {
            for(int i=0; i<centrifugeProcesses.size(); i++) {
                CentrifugeProcess cp = centrifugeProcesses.get(i);
                checkAndMakeDirectory(this.getSampleDirectory() + File.separator + "centrifuge_" + cp.getName() + File.separator);
                checkAndMakeDirectory(getLogsDir() + File.separator + "centrifuge_" + cp.getName() + File.separator);
            }
        }
        
        if(this.isKraken2ingReads()) {
            for(int i = 0; i < kraken2Processes.size(); i++) {
                Kraken2Process k2p = kraken2Processes.get(i);
                checkAndMakeDirectory(this.getSampleDirectory() + File.separator + "kraken2_" + k2p.getName() + File.separator);
                checkAndMakeDirectory(getLogsDir() + File.separator + "kraken2_" + k2p.getName() + File.separator);
            }        
        }
    }
    
    private void processBarcodeId(String tag, String value) {
        int bc = Integer.parseInt(tag.substring(9));
        
        if (bc > 0) {
            if (barcodeIDs.containsKey(bc)) {
                getLog().printlnLogAndScreen("Warning: already seen ID for barcode "+bc);
            } 
            
            barcodeIDs.put(bc, value);
            getLog().println("Got barcode ID: "+value);
        }
    }

    private void processBarcodeUUID(String tag, String value) {
        int bc = Integer.parseInt(tag.substring(11));
        
        if (bc > 0) {
            if (barcodeUUIDs.containsKey(bc)) {
                getLog().printlnLogAndScreen("Warning: already seen UUID for barcode "+bc);
            } 
            
            barcodeUUIDs.put(bc, value);
            getLog().println("Got barcode UUID: "+value);
        }
    }
    
    public String getSampleIdByBarcode(int bc) {
        String id = sampleName;
        
        if (bc > 0) {
            if (barcodeIDs.containsKey(bc)) {
                id = barcodeIDs.get(bc);
            } else {
                id = sampleName + "_bc"+bc;
            }
        }
        
        return id;
    }

    public String getSampleUUIDByBarcode(int bc) {
        String id = null;
        
        if (barcodeUUIDs.containsKey(bc)) {
            id = barcodeUUIDs.get(bc);
        } else {
            String s = sampleName + "_bc" + bc;
            UUID uuid = UUID.nameUUIDFromBytes(s.getBytes());
            id = uuid.toString();
        }
        
        return id;
    }    
    
    
    void readConfigFile() {
        BufferedReader br;
        boolean readNextLine = true;
        
        File f = new File(configFile);
        if (!f.exists()) {
            System.out.println("Error: file "+configFile+" doesn't exist...\n");
            System.exit(1);
        }
                
        System.out.println("\nReading process file "+configFile);
        try {
            br = new BufferedReader(new FileReader(configFile));        
            String line = null;

            do {
                if (readNextLine) {
                    line = br.readLine();
                } 
                
                readNextLine = true;
                
                if (line != null) {
                    if (line.length() > 1) {
                        if (!line.startsWith("#")) {
                            String[] tokens = line.split(":");
                            if (tokens[0].compareToIgnoreCase("Extract") == 0) {
                                extractingReads = true;
                                System.out.println("  Extract "+tokens[1]);
                            } else if (tokens[0].compareToIgnoreCase("Fast5Dir") == 0) {
                                readsDir = tokens[1];
                                System.out.println("  Fast5Dir "+tokens[1]);
                            } else if (((tokens[0].compareToIgnoreCase("SampleName") == 0) ||
                                        (tokens[0].compareToIgnoreCase("RunName")) == 0)) { 
                                if (sampleNameFromCommandLine) {
                                    System.out.println("  Ignoring SampleName "+tokens[1]+" in config file - using "+sampleName+" from command line");
                                } else {
                                    sampleName = tokens[1];
                                }
                            } else if (tokens[0].compareToIgnoreCase("ConvertFastQ") == 0) {
                                if (tokens.length > 1) {
                                    int value = Integer.parseInt(tokens[1]);
                                    if (value == 1) {
                                        convertingFastQ = true;
                                    }
                                } else {
                                    convertingFastQ = true;
                                }
                            } else if (tokens[0].compareToIgnoreCase("RawDataDir") == 0) {
                                if (tokens[1].startsWith("/")) {
                                    rawDataDir = new RawDataDirectory(this, tokens[1]);
                                } else {
                                    System.out.println("Error: Raw data directory must be an absolute path");
                                    System.exit(1);
                                }
                            } else if (tokens[0].compareToIgnoreCase("ProcessBarcodes") == 0) {
                                if (tokens.length > 1) {
                                    if (tokens[1].length() > 0) {
                                        barcodesList = new BarcodesList(tokens[1]);
                                        barcodesList.listActiveBarcodes();
                                    }
                                }
                            } else if (tokens[0].compareToIgnoreCase("Scheduler") == 0) {
                                schedulerName = tokens[1];
                            } else if (tokens[0].compareToIgnoreCase("Queue") == 0) {
                                if (jobQueue == null) {
                                    jobQueue = tokens[1];
                                }
                            } else if (tokens[0].compareToIgnoreCase("InactivityTimeout") == 0) {
                                fileWatcherTimeout = Integer.parseInt(tokens[1]);
                            } else if ((tokens[0].compareToIgnoreCase("LocalSchedulerMaxJobs") == 0) ||
                                       (tokens[0].compareToIgnoreCase("MaxJobs") == 0)) {
                                maxJobs = Integer.parseInt(tokens[1]);
                            } else if (tokens[0].compareToIgnoreCase("SampleDir") == 0) {
                                if (sampleDirectoryFromCommandLine) {
                                    System.out.println("  Ignoring SampleDir "+tokens[1]+" in config file - using "+sampleDirectory+" from command line");
                                } else {
                                    sampleDirectory = tokens[1];
                                }
                                setUpSampleDirectory();
                            } else if (tokens[0].compareToIgnoreCase("Analysis") == 0) {
                                parsingReads = true;
                                System.out.println("  Analysis "+tokens[1]);
                            } else if (tokens[0].compareToIgnoreCase("BlastProcess") == 0) {
                                BlastProcess bp = new BlastProcess(this);
                                line = bp.readConfigFile(br);
                                readNextLine = false;
                                blastingReads = true;                        
                                
                                if (bp.getBlastName().equalsIgnoreCase("card")) {
                                    runningCARD = true;
                                }
                                
                                // Force VFDB and CARD to be first run BLAST - ensures results always available when nt finished
                                if ((bp.getBlastName().equalsIgnoreCase("vfdb")) ||
                                    (bp.getBlastName().equalsIgnoreCase("card"))) {
                                    blastProcesses.add(0, bp);
                                    vfdbBlastProcess = bp;
                                } else {
                                    blastProcesses.add(bp);
                                }
                                                                
                                if (bp.useForClassifying()) {
                                    if (classifyingProcessName != null) {
                                        System.out.println("Error: you can't have more than one process with useToClassify set");
                                        System.exit(1);
                                    } else {
                                        classifyingProcessName = bp.getBlastName();
                                        System.out.println("Using " + classifyingProcessName + " for classification");
                                    }
                                }
                            } else if (tokens[0].compareToIgnoreCase("CentrifugeProcess") == 0) {
                                CentrifugeProcess cp =  new CentrifugeProcess(this);
                                centrifugeProcesses.add(cp);
                                line = cp.readConfigFile(br);
                                readNextLine = false;
                                centrifugingReads = true;
                                if (cp.useForClassifying()) {
                                    if (classifyingProcessName != null) {
                                        System.out.println("Error: you can't have more than one process with useToClassify set");
                                        System.exit(1);
                                    } else {
                                        classifyingProcessName = cp.getName();
                                        System.out.println("Using " + classifyingProcessName + " for classification");
                                    }
                                }
                            
                            } else if (tokens[0].compareToIgnoreCase("Kraken2Process") == 0) {
                                Kraken2Process k2p =  new Kraken2Process(this);
                                kraken2Processes.add(k2p);
                                line = k2p.readConfigFile(br);
                                readNextLine = false;
                                kraken2ingReads = true;
                                if (k2p.useForClassifying()) {
                                    if (classifyingProcessName != null) {
                                        System.out.println("Error: you can't have more than one process with useToClassify set");
                                        System.exit(1);
                                    } else {
                                        classifyingProcessName = k2p.getName();
                                        System.out.println("Using " + classifyingProcessName + " for classification");
                                    }
                                }
                            
                            } else if (tokens[0].compareToIgnoreCase("MetaData") == 0) {
                                MetaData md = new MetaData(this);
                                line = md.readConfigFile(br);
                                metaDataList.add(md);
                                readNextLine = false;
                            } else if (tokens[0].compareToIgnoreCase("ReadsPerBlast") == 0) {
                                readsPerBlast = Integer.parseInt(tokens[1]);
                            } else if (tokens[0].compareToIgnoreCase("ReadsPerMultiFastQ") == 0) {
                                readsPerMultiFastq = Integer.parseInt(tokens[1]);
                                System.out.println("  ReadsPerMultiFastQ "+readsPerMultiFastq);
                            } else if ((tokens[0].compareToIgnoreCase("Megan5Executable") == 0) ||
                                       (tokens[0].compareToIgnoreCase("MeganExecutable") == 0)) {
                                meganCmdLine = tokens[1];
                            } else if ((tokens[0].compareToIgnoreCase("Megan5License") == 0) ||
                                       (tokens[0].compareToIgnoreCase("MeganLicense") == 0)) {
                                meganLicense = tokens[1];
                            } else if (tokens[0].compareToIgnoreCase("MeganMinSupport") == 0) {
                                doingMeganMinSupport = true;
                                meganMinSupport = Integer.parseInt(tokens[1]);
                            } else if (tokens[0].compareToIgnoreCase("MeganPropertiesFile") == 0) {
                                meganPropertiesFile = tokens[1];
                                System.out.println("Got it "+meganPropertiesFile);
                            } else if (tokens[0].compareToIgnoreCase("MeganMinSupportPercent") == 0) {
                                doingMeganMinSupportPercent = true;
                                meganMinSupportPercent = Double.parseDouble(tokens[1]);
                            } else if (tokens[0].compareToIgnoreCase("UseXvfb")==0) {
                                useXvfb = true;
                            } else if (tokens[0].compareToIgnoreCase("StopProcessingAfter")==0) { 
                                stopProcessingAfter = Integer.parseInt(tokens[1]);
                            } else if (tokens[0].compareToIgnoreCase("TimeLimit")==0) { 
                                timeLimit = Integer.parseInt(tokens[1]);
                            } else if (tokens[0].compareToIgnoreCase("TaxonomyDir")==0) { 
                                taxonomyDir = tokens[1];
                            } else if (tokens[0].compareToIgnoreCase("AccessionMap")==0) { 
                                accessionMapFile = tokens[1];
                            } else if (tokens[0].compareToIgnoreCase("LCAMaxHits") == 0) {
                                lcaMaxHits = Integer.parseInt(tokens[1]);
                            } else if (tokens[0].compareToIgnoreCase("LCAScorePercent") == 0) {
                                lcaScorePercent = Double.parseDouble(tokens[1]);
                            } else if (tokens[0].compareToIgnoreCase("LCAMinIdentity") == 0) {
                                lcaMinIdentity = Integer.parseInt(tokens[1]);
                            } else if (tokens[0].compareToIgnoreCase("LCAMinQueryCoverage") == 0) {
                                lcaMinQueryCoverage = Integer.parseInt(tokens[1]);
                            } else if (tokens[0].compareToIgnoreCase("LCAMinCombinedScore") == 0) {
                                lcaMinCombinedScore = Integer.parseInt(tokens[1]);
                            } else if (tokens[0].compareToIgnoreCase("LCALimitToSpecies") == 0) {
                                limitToSpecies = true;
                            } else if (tokens[0].compareToIgnoreCase("LCADontLimitToSpecies") == 0) {
                                limitToSpecies = false;
                            } else if (tokens[0].compareToIgnoreCase("LCAMinLength") == 0) {
                                lcaMinLength = Integer.parseInt(tokens[1]);
                            } else if (tokens[0].compareToIgnoreCase("LCAMinReadLength") == 0) {
                                lcaMinReadLength = Integer.parseInt(tokens[1]);
                            } else if (tokens[0].compareToIgnoreCase("ResultsFile") == 0) {
                                resultsFile = tokens[1];
                            } else if (tokens[0].compareToIgnoreCase("InitDir") == 0) {
                                initDir = tokens[1];
                            } else if (tokens[0].compareToIgnoreCase("ReadFilterMinQ") == 0) {
                                readFilterMinQ = Integer.parseInt(tokens[1]);
                            } else if (tokens[0].compareToIgnoreCase("ReadFilterMinLength") == 0) {
                                readFilterMinLength = Integer.parseInt(tokens[1]);
                            } else if (tokens[0].startsWith("BarcodeId")) {
                                processBarcodeId(tokens[0], tokens[1]);
                            } else if (tokens[0].startsWith("BarcodeUUID")) {
                                processBarcodeUUID(tokens[0], tokens[1]);
                            } else if (tokens[0].compareToIgnoreCase("AutodeleteBlastResults") == 0) {
                                autodeleteBlastFiles = true;
                            } else if (tokens[0].compareToIgnoreCase("AutodeleteFastaChunks") == 0) {
                                autodeleteFastaChunks = true;
                            } else if (tokens[0].compareToIgnoreCase("AutodeleteFastqChunks") == 0) {
                                autodeleteFastqChunks = true;
                            } else if (tokens[0].compareToIgnoreCase("AutodeleteMetaMapsFiles") == 0) {
                                autodeleteMetaMapsFiles = true;
                            } else if (tokens[0].compareToIgnoreCase("SchedulerFileWriteDelay") == 0) {
                                schedulerFileWriteDelay = Integer.parseInt(tokens[1]);
                            } else if (tokens[0].compareToIgnoreCase("SchedulerFileTimeout") == 0) {
                                schedulerFileTimeout = Integer.parseInt(tokens[1]);
                            } else if (tokens[0].compareToIgnoreCase("SchedulerResubmissionAttemplts") == 0) {
                                schedulerResubmissionAttempts = Integer.parseInt(tokens[1]);
                            } else if (tokens[0].compareToIgnoreCase("WalkoutMinID") == 0) {
                                walkoutMinID = Integer.parseInt(tokens[1]);
                            } else if (tokens[0].compareToIgnoreCase("WalkoutMinLength") == 0) {
                                walkoutMinAlignmentLength = Integer.parseInt(tokens[1]);
                            } else if (tokens[0].compareToIgnoreCase("WalkoutMinDistance") == 0) {
                                walkoutMinDistance = Integer.parseInt(tokens[1]);
                            } else if (tokens[0].compareToIgnoreCase("AIModel") == 0) {
                                AIModel = tokens[1];
                            } else if (tokens[0].compareToIgnoreCase("AIAPIKey") == 0) {
                                AIAPIKey = tokens[1];
                            } else if (tokens[0].compareToIgnoreCase("AIQueryInterval") == 0) {
                                queryAIEvery = Integer.parseInt(tokens[1]);
                            } else if (tokens[0].compareToIgnoreCase("GenomeSpreadBins") == 0) {
                                genomeSpreadBins = Integer.parseInt(tokens[1].trim());
                            } else if (tokens[0].compareToIgnoreCase("GenomeSpreadMinBinWidth") == 0) {
                                genomeSpreadMinBinWidth = Integer.parseInt(tokens[1].trim());
                            } else if (tokens[0].compareToIgnoreCase("GenomeSpreadMinContigLength") == 0) {
                                genomeSpreadMinContigLength = Integer.parseInt(tokens[1].trim());
                            } else if (tokens[0].compareToIgnoreCase("GenomeSpreadMinReferenceLength") == 0) {
                                genomeSpreadMinReferenceLength = Integer.parseInt(tokens[1].trim());
                            } else if (tokens[0].compareToIgnoreCase("GenomeSpreadMinReads") == 0) {
                                genomeSpreadMinReads = Integer.parseInt(tokens[1].trim());
                            } else if (tokens[0].compareToIgnoreCase("GenomeSpreadMaxTableMemory") == 0) {
                                genomeSpreadMaxTableMemory = uk.ac.earlham.marti.spread.GenomeTableLoader.parseSize(tokens[1]);
                            } else if (tokens[0].compareToIgnoreCase("LCAMinSupportDenominator") == 0) {
                                if (tokens.length < 2) {
                                    System.out.println("Error: LCAMinSupportDenominator requires a value");
                                    System.exit(1);
                                }
                                String value = tokens[1].trim();
                                if (value.equalsIgnoreCase("filteredReads") || value.equalsIgnoreCase("allReads")) {
                                    minSupportDenominator = MinSupportDenominator.FILTERED_READS;
                                } else if (value.equalsIgnoreCase("assignedReads")) {
                                    minSupportDenominator = MinSupportDenominator.ASSIGNED_READS;
                                } else {
                                    System.out.println("Error: unknown LCAMinSupportDenominator value '" + value + "'. Expected filteredReads or assignedReads.");
                                    System.exit(1);
                                }
                            } else if (!tokens[0].startsWith("#")) {                                
                                System.out.println("ERROR: Unknown token "+tokens[0]);
                                System.exit(1);
                            }                                                     
                        }
                    }
                }
            } while (line != null);
        } catch (Exception e) {
            System.out.println("readProcessFile Exception:");
            e.printStackTrace();
            System.exit(1);
        }
                                
        checkForClassifyingBlast();

        System.out.println("");
    }
    
    public int getStopProcessingAfter() {
        return stopProcessingAfter;
    }
    
    public boolean useXvfb() {
        return useXvfb;
    }
    
    public String getMeganPropertiesFile() {
        return meganPropertiesFile;
    }
    
    public boolean isDoingMeganMinSupport() {
        return doingMeganMinSupport;
    }

    public boolean isDoingMeganMinSupportPercent() {
        return doingMeganMinSupportPercent;
    }
    
    public int getMeganMinSupport() {
        return meganMinSupport;
    }
    
    public double getMeganMinSupportPercent() {
        return meganMinSupportPercent;
    }
    
    public BlastHandler getBlastHandler() {
        return blastHandler;
    }
    
    public CentrifugeHandler getCentrifugeHandler() {
        return centrifugeHandler;
    }
    
    public Kraken2Handler getKraken2Handler() {
        return kraken2Handler;
    }
    
    public ReadClassifier getReadClassifier() {
        if (readClassifier == null) {
            System.out.println("Error: Attempt to get ReadClassifier before initialised - this appears to be a bug. Contact the authors.");
            System.exit(1);
        }
        return readClassifier;
    }
    
    public CentrifugeClassifier getCentrifugeClassifier() {
        return centrifugeClassifier;
    }
    
    public Kraken2Classifier getKraken2Classifier() {
        return kraken2Classifier;
    }
    
    public ArrayList<BlastProcess> getBlastProcesses() {
        return blastProcesses;
    }
    
    public ArrayList<CentrifugeProcess> getCentrifugeProcesses() {
        return centrifugeProcesses;
    }
    
    public ArrayList<Kraken2Process> getKraken2Processes() {
        return kraken2Processes;
    }
        
    public boolean mergeFastaFiles() {
        return mergeFastaFiles;
    }
            
    public boolean doForce() {
        return force;
    }
        
    public double getMinQ() {
        return minQForPass;
    }
        
    public boolean debugMode() {
        return false;
    }
    
    public JobScheduler getJobScheduler() {
        return jobScheduler;
    }
                
    public RawDataDirectory getRawDataDir() {
        return rawDataDir;
    }
    
    public BarcodesList getBarcodesList() {
        return barcodesList;
    }
    
    public synchronized void stopProcessing() {        
        stopFlag = true;
    }

    public synchronized void writeStopSequencingFlag() {
        String flagPathname = sampleDirectory + File.separator + "stop_sequencing.flag";
        try {
            logFile.println("Writing "+flagPathname);
            PrintWriter pw = new PrintWriter(new FileWriter(flagPathname));
            pw.close();
        } catch (Exception e) {
            System.out.println("writeStopFlag Exception:");
            e.printStackTrace();
            System.exit(1);
        }
        
        stopFlag = true;
    }

    public synchronized void writeStartedFlag() {
        String flagPathname = sampleDirectory + File.separator + "marti_started.flag";
        try {
            logFile.println("Writing "+flagPathname);
            PrintWriter pw = new PrintWriter(new FileWriter(flagPathname));
            pw.close();
        } catch (Exception e) {
            System.out.println("writeStopFlag Exception:");
            e.printStackTrace();
            System.exit(1);
        }
    }
    
    public synchronized boolean getStopFlag() {
        return stopFlag;
    }
    
    public boolean runBlastCommand() {
        return runBlastCommand;
    }
    
    public String getTaxonomyDirectory() {
        return taxonomyDir;        
    }
    
    public String getAccessionMap() {
        return accessionMapFile;
    }
    
    public int getLCAMaxHits() {
        return lcaMaxHits;
    }

    public double getLCAScorePercent() {
        return lcaScorePercent;
    }
    
    public String getResultsFile() {
        return resultsFile;
    }
    
    public String getInitDir() {
        return initDir;
    }
    
    public boolean isWriteConfigMode() {
        return writeConfigMode;
    }

    public boolean isWriteOptionsMode() {
        return writeOptionsMode;
    }
    
    public boolean isInitMode() {
        return initMode;
    }
    
    public boolean isClassifyingReads() {
        return classifyingReads;
    }
    
    public int getLCAMinIdentity() {
        return lcaMinIdentity;
    }
    
    public int getLCAMinQueryCoverage() {
        return lcaMinQueryCoverage;
    }
    
    public int getLCAMinCombinedScore() {
        return lcaMinCombinedScore;
    }

    public int getLCAMinLength() {
        return lcaMinLength;
    }
    
    public int getLCAMinReadLength() {
        return lcaMinReadLength;
    }

    public int getReadFilterMinQ() {
        return readFilterMinQ;
    }

    public int getReadFilterMinLength() {
        return readFilterMinLength;
    }

    public boolean dontRunNt() {
        return dontRunNt;
    }

    public BlastProcess getVFDBBlastProcess() {
        return vfdbBlastProcess;
    }
            
    public MARTiProgress getProgressReport() {
        return progressReport;
    }
                
    public void setHasReachedReadOrTimeLimit() {
        haveReachedReadOrTimeLimit = true;
    }
    
    public boolean reachedReadOrTimeLimit() {
        return haveReachedReadOrTimeLimit;
    }

    public boolean timeUp() {       
        boolean timeUp = false;
        
        if (timeLimit > 0) {
            long timeSince = System.nanoTime() - startTime;
            long secsSinceLast = timeSince / 1000000000;

            if (secsSinceLast > timeLimit) {
                timeUp = true;
                getLog().println("Time limit (" + timeLimit+") reached.");
            }
        }
                
        return timeUp;
    }
    
    public MARTiResults getResults() {
        return martiResults;
    }
    
    public String getMARTiJSONDirectory(int bc) {
        String dirname = this.getMARTiDirectory() + File.separator + this.getSampleIdByBarcode(bc);
        this.checkAndMakeDirectory(dirname);
        return dirname;
    }
    
    public double getWalkoutMaxE() {
        return walkoutMaxE;
    }
    
    public double getWalkoutMinID() {
        return walkoutMinID;
    }
    
    public int getWalkoutMinAlignmentLength() {
        return walkoutMinAlignmentLength;
    } 
        
    public int getWalkoutMinDistance() {
        return walkoutMinDistance;
    }
    
    public boolean runningCARD() {
        return runningCARD;
    }
    
    public void registerCARDDatabase(String dbPath) {
        if (cardDBPath != null) {
            getLog().println("Warning: already got cardDBPath "+cardDBPath);
        }
        cardDBPath = dbPath;
    }
    
    public String getCARDDatabasePath() {
        return cardDBPath;
    }

    public SampleMetaData getSampleMetaData(int bc) {
        SampleMetaData m = null;
        
        if (sampleMetaData.containsKey(bc)) {
            m = sampleMetaData.get(bc);
        } else {
            m = new SampleMetaData(this, bc);
            m.writeSampleJSON(false);
            sampleMetaData.put(bc, m);
        }
        
        return m;
    }
    
    public boolean fixRandom() {
        return fixRandom;
    }
    
    public long getRandomSeed() {
        return randomSeed;
    }

    public void copyFile(String sourcePathname, String destPathname) {
        try {
            Path source = Paths.get(sourcePathname);
            Path dest = Paths.get(destPathname);
            Files.copy(source, dest, REPLACE_EXISTING);
            getLog().println("Copy "+source);
            getLog().println("  as "+dest);
        } catch (Exception e) {
            e.printStackTrace();
        }
    }
    
    public boolean autodeleteBlastFiles() {
        return autodeleteBlastFiles;
    }
    
    public boolean autodeleteFastaChunks() {
        return autodeleteFastaChunks;
    }
    
    public boolean autodeleteFastqChunks() {
        return autodeleteFastqChunks;
    }
    
    public boolean autodeleteMetaMapsFiles() {
        return autodeleteMetaMapsFiles;
    }
    
    public int getBarcodeFromPath(String pathname) {
       int barcode = 0;
       File f = new File(pathname);
       String leafname = f.getName();

       if (isBarcoded()) {
           if (leafname.contains("barcode")) {
               String bcString = leafname.substring(leafname.indexOf("barcode")+7, leafname.indexOf("barcode")+9);
               barcode = Integer.parseInt(bcString);
           } else if (pathname.contains("barcode")) {
               String bcString = pathname.substring(pathname.indexOf("barcode")+7, pathname.indexOf("barcode")+9);
               barcode = Integer.parseInt(bcString);
           } else {
               getLog().printlnLogAndScreen("ERROR: Can't get barcode from pathname "+pathname);
           }
       }

       return barcode;
   }     
    
    public int getMaxJobs() {
        return maxJobs;
    }    
    
    public String getBlastProcessNames() {
        return blastProcessNames;
    }
    
    public String getCentrifugeProcessNames() {
        return centrifugeProcessNames;
    }
    
    public String getKraken2ProcessNames() {
        return kraken2ProcessNames;
    }
    
    public MARTiEngineOptionsFile getOptionsFile() {
        return engineOptionsFile;
    }
    
    public void setTaxonomyDir(String dir) {
        taxonomyDir = dir;
    }
    
    public void checkForClassifyingBlast() {
        if (classifyingProcessName == null) {
            // Check for nt
            for (int i=0; i<blastProcesses.size(); i++) {
                BlastProcess bp = blastProcesses.get(i);
                if (bp.getBlastName().equals("nt")) {
                    System.out.println("No Blast classification process found - using nt");
                    bp.setClassifyThis();
                    classifyingProcessName = "nt";
                }
            }
        }
        
        if (classifyingProcessName == null) {
            System.out.println("Error: couldn't find a BLAST process to classify with!");
            System.exit(1);
        }
    }
    
    public void writeAllSampleJSON(boolean martiComplete) {
        Set<Integer> keys = sampleMetaData.keySet();
        
        for (int bc : keys) {        
            SampleMetaData md = sampleMetaData.get(bc);
            md.writeSampleJSON(martiComplete);
        }
    }
    
    public String getClassifyingBlastName() {
        return classifyingProcessName;
    }
    
    public boolean inTestMode() {
        return testMode;
    }
    
    public String getOptionsFilename() {
        return optionsFilename;
    }
    
    public boolean getCompressBlastFiles() {
        return compressBlastFiles;
    }
    
    public String getBlastVersion() {
        try{
            Process process = new ProcessBuilder("blastn","-version").start();
            InputStream is = process.getInputStream();
            InputStreamReader isr = new InputStreamReader(is);
            BufferedReader br = new BufferedReader(isr);
            String version = br.readLine().split(":")[1];     
            return version.strip();          
        } catch(Exception e) {
            return "Unknown";
        }
    }
    
    public String getCentrifugeVersion() {
        try {
            Process process = new ProcessBuilder("centrifuge","--version").start();
            InputStream is = process.getInputStream();
            InputStreamReader isr = new InputStreamReader(is);
            BufferedReader br = new BufferedReader(isr);
            String version = br.readLine().split(" ")[2];     
            return version;          
        } catch(Exception e) {
            return "Unknown";
        }
    }
    
    public String getKraken2Version() {
        String version = "";
        try {
            Process process = new ProcessBuilder("kraken2","--version").start();
            InputStream is = process.getInputStream();
            InputStreamReader isr = new InputStreamReader(is);
            BufferedReader br = new BufferedReader(isr);
            version = br.readLine();
            String versionSubStrings[] = version.split(" ");
            if (versionSubStrings.length == 3) {
                version = versionSubStrings[2];     
            }          
        } catch(Exception e) {
            version = "Unknown";
        }    
        this.getLog().println("Kraken2 version string "+version);
        return version;
    }
    
    public boolean limitToSpecies() {
        return limitToSpecies;
    }
    
    public boolean isClassifyingWithBlast() {
        for (int i=0; i<blastProcesses.size(); i++) {
            BlastProcess bp = blastProcesses.get(i);
            if(bp.useForClassifying()) {
                return true;
            }
        }
        return false;
    }
    
    public ReadStatistics getReadStatistics() {
        return readStatistics;
    }
    
    public int getSchedulerFileWriteDelay() {
        return schedulerFileWriteDelay;
    }
    
    public int getSchedulerFileTimeout() {
        return schedulerFileTimeout;
    }
    
    public int getSchedulerResubmissionAttempts() {
        return schedulerResubmissionAttempts;
    }
    
    public boolean rmlDebug() {
        return rmlDebug;
    }

    public void writeMetadataJSONs() {
        for(MetaData md : metaDataList) {
            md.writeMetaDataFile();
        }
    }
    
    public int getGenomeSpreadBins() {
        return genomeSpreadBins;
    }
    
    public int getGenomeSpreadMinBinWidth() {
        return genomeSpreadMinBinWidth;
    }
    
    public int getGenomeSpreadMinContigLength() {
        return genomeSpreadMinContigLength;
    }
    
    public int getGenomeSpreadMinReferenceLength() {
        return genomeSpreadMinReferenceLength;
    }
    
    public int getGenomeSpreadMinReads() {
        return genomeSpreadMinReads;
    }
    
    /**
     * Load the genome reference table into memory only if it is estimated to use less than this
     * many bytes; otherwise read it from disk on demand.
     */
    public long getGenomeSpreadMaxTableMemory() {
        return genomeSpreadMaxTableMemory;
    }
    
    /**
     * Genome reference table of the BLAST process used for classification, or null.
     */
    public String getGenomeSpreadTable() {
        for (BlastProcess bp : blastProcesses) {
            if (bp.useForClassifying() && bp.getGenomeTable() != null) {
                return bp.getGenomeTable();
            }
        }
        return null;
    }
    
    public boolean continueFromPrevious() {
        return continueFromPreviousPlace;
    }
    
    public void writeOptionsToFile(PrintWriter pw) {
        if (pw != null) {
            pw.println("Options:");
            pw.println("barcodesList=" + barcodesList);
            pw.println("maxJobs=" + maxJobs);
            pw.println("stopProcessingAfter=" + stopProcessingAfter);
            pw.println("timeLimit=" + timeLimit);
            pw.println("stopFlag=" + stopFlag);
            pw.println("runBlastCommand=" + runBlastCommand);
            pw.println("analysisDirectory=" + getAnalysisDirectory());
            pw.println("dontRunNt=" + dontRunNt);
            pw.println("taxonomyDir=" + taxonomyDir);
            pw.println("accessionMapFile=" + accessionMapFile);
            pw.println("lcaMaxHits=" + lcaMaxHits);
            pw.println("lcaScorePercent=" + lcaScorePercent);
            pw.println("lcaMinIdentity=" + lcaMinIdentity);
            pw.println("lcaMinQueryCoverage=" + lcaMinQueryCoverage);
            pw.println("lcaMinCombinedScore=" + lcaMinCombinedScore);
            pw.println("lcaMinLength=" + lcaMinLength);
            pw.println("lcaMinReadLength=" + lcaMinReadLength);
            pw.println("readFilterMinQ=" + readFilterMinQ);
            pw.println("readFilterMinLength=" + readFilterMinLength);
            pw.println("resultsFile=" + resultsFile);
            pw.println("initMode=" + initMode);
            pw.println("writeConfigMode=" + writeConfigMode);
            pw.println("writeOptionsMode=" + writeOptionsMode);
            pw.println("initDir=" + initDir);
            pw.println("walkoutMaxE=" + walkoutMaxE);
            pw.println("walkoutMinID=" + walkoutMinID);
            pw.println("walkoutMinLength=" + walkoutMinAlignmentLength);   
            pw.println("walkoutMinDistance=" + walkoutMinDistance);   
            pw.println("runningCARD=" + runningCARD);
            pw.println("autodeleteBlastFiles=" + autodeleteBlastFiles);
            pw.println("autodeleteFastaChunks=" + autodeleteFastaChunks);
            pw.println("autodeleteFastqChunks=" + autodeleteFastqChunks);
            pw.println("autodeleteMetaMapsFiles=" + autodeleteMetaMapsFiles);
            pw.println("blastProcessNames=" + blastProcessNames);
            pw.println("centrifugeProcessNames=" + centrifugeProcessNames);
            pw.println("kraken2ProcessNames=" + kraken2ProcessNames);
            pw.println("cardDBPath=" + cardDBPath);
            pw.println("barcodeIDs=" + barcodeIDs);
            pw.println("barcodeUUIDs=" + barcodeUUIDs);
            pw.println("optionsFilename=" + optionsFilename);
            pw.println("classifyingProcessName=" + classifyingProcessName);
            pw.println("compressBlastFiles=" + compressBlastFiles);
            pw.println("limitToSpecies=" + limitToSpecies);            
            pw.println("AIModel=" + AIModel);            
            pw.println("AIAPIKey=" + AIAPIKey);            
            pw.println("queryAIEvery=" + queryAIEvery);            
            pw.println("genomeSpreadTable=" + getGenomeSpreadTable());
            pw.println("genomeSpreadBins=" + genomeSpreadBins);
            pw.println("genomeSpreadMinBinWidth=" + genomeSpreadMinBinWidth);
            pw.println("genomeSpreadMinContigLength=" + genomeSpreadMinContigLength);
            pw.println("genomeSpreadMinReferenceLength=" + genomeSpreadMinReferenceLength);
            pw.println("genomeSpreadMinReads=" + genomeSpreadMinReads);
            pw.println("genomeSpreadMaxTableMemory=" + genomeSpreadMaxTableMemory);
        }
    }
    
    public MARTiAlertsList getAlertsList() {
        return alertsList;
    }

    /**
     * Add an alert unless one with the same key (code + barcode, or message
     * if no code) already exists. Repeats are ignored entirely - use this
     * for conditions checked in a loop. Use addAlert to count repeats.
     */
    public void addAlertOnlyOnce(MARTiAlert a) {
        if (!alertsList.alertExistsAlready(a)) {
            this.addAlert(a);
        }
    }

    /**
     * Add an alert. If one with the same key exists, its count is incremented.
     * The file is written straight away if it hasn't been written for 10s;
     * otherwise flushAlertsIfNeeded (called from the main loop) writes it.
     */
    public void addAlert(MARTiAlert a) {
        alertsList.addAlert(a);
        getLog().println("Alert [" + a.getTypeString() + "] " + a.getMessageText());

        long timeSince = System.nanoTime() - lastWriteTime;
        long secsSinceWrite = timeSince / 1000000000;
        if ((lastWriteTime == 0L) || (secsSinceWrite >= 10)) {
            this.writeAlertsFile();
        }
    }

    /**
     * Write alerts.json files if any alert has been added or updated since the last write.
     */
    public void flushAlertsIfNeeded() {
        if (alertsList.isDirty()) {
            this.writeAlertsFile();
        }
    }

    public void writeAlertsFile() {
        synchronized (alertsList) {
            alertsList.clearDirty();
            if (isBarcoded()) {
                Set<Integer> keys = barcodeIDs.keySet();
                for (Integer bc : keys) {
                    this.getLog().println("Writing alerts.json for bc"+bc);
                    alertsList.writeAlertsFile(getMARTiJSONDirectory(bc) + File.separator + "alerts.json", bc, keys);
                }
            } else {
                this.getLog().println("Writing alerts.json");
                alertsList.writeAlertsFile(getMARTiJSONDirectory(0) + File.separator + "alerts.json", 0, null);
            }
            lastWriteTime = System.nanoTime();
        }
    }
    
    public MinSupportDenominator getMinSupportDenominator() {
        return minSupportDenominator;
    }

    public boolean useFilteredReadsForMinSupport() {
        return minSupportDenominator == MinSupportDenominator.FILTERED_READS;
    }    
}
