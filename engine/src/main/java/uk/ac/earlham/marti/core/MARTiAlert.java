/*
 * Author: Richard M. Leggett
 * © Copyright 2021-25 Earlham Institute
 */
package uk.ac.earlham.marti.core;

import java.util.Calendar;
import java.util.GregorianCalendar;

/**
 * A single alert shown in the GUI alerts dropdown.
 *
 * Alerts can optionally have a code (a short, fixed identifier such as
 * "JOB_OOM") and a barcode. Alerts with the same code and barcode are
 * merged by MARTiAlertsList: a repeat increments the count and updates the
 * time and message, rather than adding a new row. Alerts without a code
 * are merged on their message text instead.
 *
 * An alert with barcode ALL_SAMPLES is written to every sample's alerts.json;
 * an alert with a specific barcode only to that sample's file (barcode 0 is
 * used for non-barcoded runs).
 *
 * @author leggettr
 */
public class MARTiAlert {
    public final static int TYPE_SUCCESS = 1;
    public final static int TYPE_WARNING = 2;
    public final static int TYPE_ERROR = 3;
    public final static int TYPE_NEUTRAL = 4;

    public final static int ALL_SAMPLES = -1;

    // Alert codes
    public final static String CODE_ANALYSIS_STARTED = "ANALYSIS_STARTED";
    public final static String CODE_ANALYSIS_COMPLETED = "ANALYSIS_COMPLETED";
    public final static String CODE_ANALYSIS_ABORTED = "ANALYSIS_ABORTED";
    public final static String CODE_WATCHER_TIMEOUT = "WATCHER_TIMEOUT";
    public final static String CODE_READ_LIMIT = "READ_LIMIT";
    public final static String CODE_TIME_LIMIT = "TIME_LIMIT";
    public final static String CODE_STOP_REQUESTED = "STOP_REQUESTED";
    public final static String CODE_FAILED_JOBS = "FAILED_JOBS";
    public final static String CODE_JOB_FAILED = "JOB_FAILED";
    public final static String CODE_JOB_OOM = "JOB_OOM";
    public final static String CODE_JOB_TIMEOUT = "JOB_TIMEOUT";
    public final static String CODE_BLAST_FAILED = "BLAST_FAILED";
    public final static String CODE_BLAST_LOG_ERROR = "BLAST_LOG_ERROR";
    public final static String CODE_KRAKEN2_FAILED = "KRAKEN2_FAILED";
    public final static String CODE_CENTRIFUGE_FAILED = "CENTRIFUGE_FAILED";
    public final static String CODE_BAD_FASTQ = "BAD_FASTQ";
    public final static String CODE_LOW_PASS_RATE = "LOW_PASS_RATE";

    private String timeString;
    private String firstTimeString;
    private int alertType;
    private int count = 1;
    private String messageText = null;
    private String code = null;
    private int barcode = ALL_SAMPLES;
    private String runID = null;
    private String sampleID = null;

    public MARTiAlert(int type, String message) {
        timeString = this.getTime();
        firstTimeString = timeString;
        alertType = type;
        messageText = message;
    }

    public MARTiAlert(int type, String code, String message) {
        this(type, message);
        this.code = code;
    }

    public MARTiAlert(int type, String code, String message, int barcode) {
        this(type, message);
        this.code = code;
        this.barcode = barcode;
    }

    public MARTiAlert(int type, String message, String run, String sample) {
        this(type, message);
        runID = run;
        sampleID = sample;
    }

    public String calendarToString(GregorianCalendar gc) {
       String s = String.format("%d-%02d-%02dT%02d:%02d:%02d",
                                 gc.get(Calendar.YEAR),
                                 gc.get(Calendar.MONTH)+1,
                                 gc.get(Calendar.DAY_OF_MONTH),
                                 gc.get(Calendar.HOUR_OF_DAY),
                                 gc.get(Calendar.MINUTE),
                                 gc.get(Calendar.SECOND));

        return s;
    }

    public String getTime() {
        GregorianCalendar timeNow = new GregorianCalendar();
        return calendarToString(timeNow);
    }

    /**
     * Key used to merge repeats: code (or message if no code) plus barcode.
     */
    public String getKey() {
        return (code != null ? "C:" + code : "M:" + messageText) + "|" + barcode;
    }

    /**
     * Merge a repeat of this alert. Count goes up, time and message are
     * taken from the newer alert and the type becomes the more severe of the two.
     */
    public void mergeRepeat(MARTiAlert newer) {
        count++;
        timeString = newer.timeString;
        messageText = newer.messageText;
        if (severity(newer.alertType) > severity(alertType)) {
            alertType = newer.alertType;
        }
    }

    public void incrementCount() {
        count++;
    }

    private static int severity(int type) {
        switch (type) {
            case TYPE_ERROR: return 3;
            case TYPE_WARNING: return 2;
            case TYPE_SUCCESS: return 1;
            default: return 0;
        }
    }

    public String getTimeString() {
        return timeString;
    }

    public String getFirstTimeString() {
        return firstTimeString;
    }

    public String getMessageText() {
        return messageText;
    }

    /**
     * @deprecated use getMessageText()
     */
    @Deprecated
    public String getMessageTex() {
        return messageText;
    }

    public String getCode() {
        return code;
    }

    public int getBarcode() {
        return barcode;
    }

    public boolean appliesToBarcode(int bc) {
        return (barcode == ALL_SAMPLES) || (barcode == bc);
    }

    public int getCount() {
        return count;
    }

    public String getRunID() {
        return runID;
    }

    public String getSampleID() {
        return sampleID;
    }

    public String getTypeString() {
        String typeString = "unknown";

        switch(alertType) {
            case TYPE_SUCCESS: typeString = "success"; break;
            case TYPE_WARNING: typeString = "warning"; break;
            case TYPE_ERROR:   typeString = "error"; break;
            case TYPE_NEUTRAL: typeString = "neutral"; break;
        }

        return typeString;
    }
}
