/*
 * Author: Richard M. Leggett
 * © Copyright 2021-22 Earlham Institute
 */
package uk.ac.earlham.marti.core;

import java.util.Hashtable;
import java.util.Arrays;

/**
 *
 * @author martins
 */
public class ReadStatistics {
    
    private MARTiEngineOptions options;
    private Hashtable<Integer,Hashtable<String,ReadInfo>> failLengthsByBarcode = new Hashtable<Integer, Hashtable<String,ReadInfo>>();
    private Hashtable<Integer,Hashtable<String,ReadInfo>> passLengthsByBarcode = new Hashtable<Integer, Hashtable<String,ReadInfo>>();
    
    private Hashtable<Integer,Integer> maxPassLengthByBarcode = new Hashtable<Integer,Integer>();
    private Hashtable<Integer,Integer> maxFailLengthByBarcode = new Hashtable<Integer,Integer>();
    
    /**
     * What we keep for each read: its length and its mean quality (NaN if not known).
     * One small object per read, so keeping the quality costs little over keeping the length alone.
     */
    private static final class ReadInfo {
        final int length;
        final float quality;
        ReadInfo(int l, float q) {
            length = l;
            quality = q;
        }
    }

    public ReadStatistics(MARTiEngineOptions o) {
        options = o;
    }
    
    public void addReadLength(int bc, String readId, int length, boolean pass) {
        addRead(bc, readId, length, Double.NaN, pass);
    }

    /**
     * Record a read's length and mean quality.
     *
     * @param  quality  mean Q of the read, worked out as the read filter does (NaN if not known)
     */
    public void addRead(int bc, String readId, int length, double quality, boolean pass) {
        ReadInfo info = new ReadInfo(length, (float)quality);
        if(pass) {
            if(!passLengthsByBarcode.containsKey(bc)) {
                passLengthsByBarcode.put(bc, new Hashtable<String,ReadInfo>());
                maxPassLengthByBarcode.put(bc, 0);
            }
            Hashtable<String,ReadInfo> hashtable = passLengthsByBarcode.get(bc);
            if(hashtable.containsKey(readId)) {
                options.getLog().printlnLogAndScreen("Warning: Duplicate pass read/sequence ID: " + readId);
                options.getLog().printlnLogAndScreen("Results based on read length may not be accurate.");
            }
            hashtable.put(readId, info);
            int max = maxPassLengthByBarcode.get(bc);
            if(length > max) {
                maxPassLengthByBarcode.put(bc, length);
            }
        } else {
            if(!failLengthsByBarcode.containsKey(bc)) {
                failLengthsByBarcode.put(bc, new Hashtable<String,ReadInfo>());
                maxFailLengthByBarcode.put(bc, 0);
            }
            Hashtable<String,ReadInfo> hashtable = failLengthsByBarcode.get(bc);
            if(hashtable.containsKey(readId)) {
                options.getLog().printlnLogAndScreen("Warning: Duplicate fail read/sequence ID: " + readId);
                options.getLog().printlnLogAndScreen("Results based on read length may not be accurate.");
            }
            hashtable.put(readId, info);
            int max = maxFailLengthByBarcode.get(bc);
            if(length > max) {
                maxFailLengthByBarcode.put(bc, length);
            }
        }
        
    }
       
        public int getReadLength(int bc, String queryid, boolean pass) {
        if(pass) {
            if (passLengthsByBarcode.containsKey(bc)) {
                if (passLengthsByBarcode.get(bc).containsKey(queryid)) {
                    return passLengthsByBarcode.get(bc).get(queryid).length;
                } else {
                    options.getLog().printlnLogAndScreen("Error: can't find pass length of "+queryid);
                    options.getLog().printlnLogAndScreen("This usually occurs if you are using -dontrunblast and have changed settings e.g. chunk size, filtering. You need to use exactly the same settings if using dontrunblast.");
                    System.exit(1);
                }
            } else {
                options.getLog().printlnLogAndScreen("Error: can't find pass barcode "+bc);
                System.exit(1);
            }
        } else {
            if (failLengthsByBarcode.containsKey(bc)) {
                if (failLengthsByBarcode.get(bc).containsKey(queryid)) {
                    return failLengthsByBarcode.get(bc).get(queryid).length;
                } else {
                    options.getLog().printlnLogAndScreen("Error: can't find fail length of "+queryid);
                    System.exit(1);
                }
            } else {
                options.getLog().printlnLogAndScreen("Error: can't find fail barcode "+bc);
                System.exit(1);
            }
        }
        
        options.getLog().printlnLogAndScreen("Error: shouldn't have got here in getReadLength "+bc+" "+queryid+" " +pass);
        return 0;
    }
    
    /**
     * Mean quality of a read that passed the filter.
     *
     * @return the read's mean Q, or NaN if the read or its quality isn't known
     */
    public double getReadQuality(int bc, String queryid) {
        Hashtable<String,ReadInfo> hashtable = passLengthsByBarcode.get(bc);
        if (hashtable == null) {
            return Double.NaN;
        }
        ReadInfo info = hashtable.get(queryid);
        return info == null ? Double.NaN : info.quality;
    }

    public int getN50(int bc, boolean pass) {
        if(pass) {
            return getN50(passLengthsByBarcode.get(bc));
        } else {
            return getN50(failLengthsByBarcode.get(bc));
        }
    }
    
    public int getMaxLength(int bc, boolean pass) {
        if(pass) {
            return maxPassLengthByBarcode.get(bc);       
        } else {
            return maxFailLengthByBarcode.get(bc);
        }
       
    }
    
    private int getN50(Hashtable<String,ReadInfo> lengthTable) {
        int[] lengths = new int[lengthTable.size()];
        int i = 0;
        int totalLength = 0;
        for(ReadInfo info : lengthTable.values()) {
            lengths[i++] = info.length;
            totalLength += info.length;
        }     
        Arrays.sort(lengths);
        int count = 0;
        for(int j = lengths.length - 1; j >= 0; j--) {
            count += lengths[j];
            if(count >= totalLength/2) {
                return lengths[j];
            }
        }     
        return -1;
    }
}
