/*
 * Author: Richard M. Leggett
 * © Copyright 2021 Earlham Institute
 */

package uk.ac.earlham.lcaparse;

import java.util.ArrayList;
import java.util.Collections;

/**
 * Container for all BLAST hits for a query.
 * 
 * @author Richard M. Leggett
 */
public class BlastHitSet implements LCAHitSet {    
    private String queryName;
    private ArrayList<BlastHit> alignments = new ArrayList<BlastHit>();
    private ArrayList<BlastHit> rejectedAlignments = new ArrayList<BlastHit>();
    private double bestBitScore = 0;
    private double bitScoreThreshold = 0;
    private double bestIdentity = 0;
    private double bestEValue = 0;
    private int bestLength = 0;
    private double bestQueryCoverage = 0;
    private LCAParseOptions options;
    private long assignedTaxon = -2;
    private boolean keepRejectedAlignments = false;
    private boolean applyAlignmentFilters = true;

    public BlastHitSet(String query, LCAParseOptions o) {
        this(query, o, true);
    }

    /**
     * @param query                 query (read) name
     * @param o                     LCA options
     * @param applyFilters          if true, each alignment must pass the LCA
     *                              identity, length, query coverage and combined
     *                              score thresholds before it is considered
     */
    public BlastHitSet(String query, LCAParseOptions o, boolean applyFilters) {
        queryName = query;
        options = o;
        applyAlignmentFilters = applyFilters;
    }

    /**
     * Check an individual alignment against the LCA identity, length, query
     * coverage and combined score thresholds.
     */
    public boolean passesAlignmentFilters(BlastHit bh) {
        if (bh.getIdentity() < options.getMinIdentity()) {
            return false;
        }

        if (bh.getLength() < options.getMinLength()) {
            return false;
        }

        if (bh.getQueryCover() != BlastHit.UNKNOWN) {
            if (bh.getQueryCover() < options.getMinQueryCoverage()) {
                return false;
            }

            if ((bh.getQueryCover() + bh.getIdentity()) < options.getMinCombinedScore()) {
                return false;
            }
        }

        return true;
    }

    public void addAlignment(LCAHit hit) {
        BlastHit bh = (BlastHit)hit;
        boolean addAlignment = false;
        boolean updateBest = false;

        if (!hit.getQueryName().equals(queryName)) {
            System.out.println("Error in addAlignment: queryName doesn't match");
            System.exit(1);
        }

        // Filter each alignment before it can become the best hit or contribute
        // to the LCA. Previously the thresholds were only applied to the best
        // hit, so a failing hit that tied with (or narrowly beat) a passing one
        // could cause the whole read to be rejected, depending on BLAST row order.
        if (applyAlignmentFilters && !passesAlignmentFilters(bh)) {
            if (keepRejectedAlignments) {
                rejectedAlignments.add(bh);
            }
            return;
        }

        if (alignments.size() > 0) {
            // Is this better than our best?

            if (bh.getAlignmentScore() > bestBitScore) {
                updateBest = true;
            } else if (bh.getAlignmentScore() == bestBitScore) {
                if (bh.getEValue() < bestEValue) {
                    updateBest = true;
                } else if ((bh.getEValue() == bestEValue) && (bh.getIdentity() > bestIdentity)) {
                    updateBest = true;
                }
            }
                        
            if (bh.getAlignmentScore() >= bitScoreThreshold) {               
                addAlignment = true;
            }
        } else {
            addAlignment = true;
            updateBest = true;
        }
        
        if (addAlignment) {
            alignments.add(bh);
        } else if (keepRejectedAlignments) {
            rejectedAlignments.add(bh);
        }
        
        if (updateBest) {
            bestBitScore = bh.getAlignmentScore();
            bitScoreThreshold = (options.getScorePercent() * bestBitScore) / 100;
            bestIdentity = bh.getIdentity();
            bestEValue = bh.getEValue();
            bestLength = bh.getLength();
            bestQueryCoverage = bh.getQueryCover();
            
            // Remove any other hits that are below the new bit score threshold
            removeHitsBelowThreshold();
        }
    }
    
    private void removeHitsBelowThreshold() {
        ArrayList<BlastHit> alignmentsToRemove = new ArrayList<BlastHit>();
        for (int i=0; i<alignments.size(); i++) {
            BlastHit bh = alignments.get(i);
            if (bh.getAlignmentScore() < bitScoreThreshold) { 
                alignmentsToRemove.add(bh);
            }
        }
        
        if (keepRejectedAlignments) {
            rejectedAlignments.addAll(alignmentsToRemove);
        }
        
        if (alignmentsToRemove.size() > 0) {
            //System.out.println("Removing "+alignmentsToRemove.size()+ " alignments from "+queryName+" which fail bitscore threshold");
            alignments.removeAll(alignmentsToRemove);
        }
    }
    
    public boolean hasGoodAlignment() {
        boolean goodAlignment = true;
        
        if (alignments.size() == 0) {
            goodAlignment = false;
        } else {
            // When applyAlignmentFilters is set, the best hit has already passed
            // these checks in addAlignment, so they act only as a safeguard here.

            // Only accept alignment if read long enough
            //if (bestLength < options.getMinLength()) {
            //    goodAlignment = false;
            //}
            
            // Only accept alignment if long enough
            if (bestLength < options.getMinLength()) {
                goodAlignment = false;
            }

            // Only accept if high enough identity
            if (bestIdentity < options.getMinIdentity()) {
                goodAlignment = false;
            }

            // Only accept if query coverage high enough and combined high enough
            if (bestQueryCoverage != BlastHit.UNKNOWN) { 
                if (bestQueryCoverage < options.getMinQueryCoverage()) {
                    goodAlignment = false;
                }

                double combined = bestQueryCoverage + bestIdentity;
                if (combined < options.getMinCombinedScore()) {
                    goodAlignment = false;
                }
            }        
        }
        
        return goodAlignment;
    }
    
    public int getNumberOfAlignments() {
        return alignments.size();
    }
    
    public BlastHit getAlignment(int n) {
        BlastHit ph = null;
        
        if (n < alignments.size()) {
            ph = alignments.get(n);
        }
        
        return ph;
    }
    
    public String getQueryName() {
        return queryName;
    }
    
    public void printEntry() {
        for (int i=0; i<alignments.size(); i++) {
            System.out.println(queryName +
                               "\t" + alignments.get(i).getTargetName() +
                               "\t" + alignments.get(i).getTaxonId() +
                               "\t" + alignments.get(i).getQueryCover() + 
                               "\t" + alignments.get(i).getIdentity());
        }
    }
    
     public boolean hasUnknownTaxa() {
         return false;
     }
     
     public void setAssignedTaxon(long id) {
         assignedTaxon = id;
     }
     
     public long getAssignedTaxon() {
         return assignedTaxon;
     }
     
     public void sortHits() {
         Collections.sort(alignments);
     }
     
     public void setKeepRejectedAlignments() {
         keepRejectedAlignments = true;
     }
     
     public void removeRejectedAlignments() {
         rejectedAlignments.clear();
     }
     
     public ArrayList<BlastHit> getRejectedAlignments() {
         return rejectedAlignments;
     }
     
     public double getBestBitscore() {
         return bestBitScore;
     }
     
     public double getBestIdentity() {
         return bestIdentity;
     }

     public double getMeanIdentity() {
         double total = 0.0;
         double meanId = 0.0;
         for (int i=0; i<alignments.size(); i++) {
             total += alignments.get(i).getIdentity();
         }
         
         meanId = total / alignments.size();
         
         return meanId;
     }
}
