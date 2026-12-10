/*
 * Author: Richard M. Leggett
 * © Copyright 2021-25 Earlham Institute
 */
package uk.ac.earlham.marti.core;

import java.io.File;
import java.io.FileWriter;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.io.Writer;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import javax.json.Json;
import javax.json.JsonArrayBuilder;
import javax.json.JsonObject;
import javax.json.JsonObjectBuilder;
import javax.json.JsonWriterFactory;
import javax.json.stream.JsonGenerator;

/**
 * List of alerts, written to alerts.json for the GUI.
 *
 * Repeats (same code and barcode, or same message if there is no code) are
 * merged into one entry with a count. Each sample's alerts.json contains the
 * alerts for that barcode plus alerts that apply to all samples.
 *
 * @author leggettr
 */
public class MARTiAlertsList {
    // Insertion order is the order alerts were first raised
    private LinkedHashMap<String, MARTiAlert> alertsByKey = new LinkedHashMap<String, MARTiAlert>();
    private boolean dirty = false;

    public MARTiAlertsList(MARTiEngineOptions o) {
    }

    /**
     * Write alerts.json for one sample.
     * 
     * @param alertsFilename  file to write
     * @param barcode         barcode of the sample (0 if not barcoded)
     * @param knownBarcodes   all barcodes being written; an alert for a barcode not in
     *                        this set is written to every sample so it isn't lost. May be null.
     */
    public synchronized void writeAlertsFile(String alertsFilename, int barcode, Set<Integer> knownBarcodes) {
        if (alertsFilename != null) {
            // Build top-level object
            JsonObjectBuilder objectBuilder = Json.createObjectBuilder();

            JsonArrayBuilder alertsBuilder = Json.createArrayBuilder();
            for (MARTiAlert a : alertsByKey.values()) {
                boolean unknownBarcode = (knownBarcodes != null) && (!knownBarcodes.contains(a.getBarcode()));
                if (!a.appliesToBarcode(barcode) && !unknownBarcode) {
                    continue;
                }

                JsonObjectBuilder thisAlertBuilder = Json.createObjectBuilder();
                thisAlertBuilder.add("time", a.getTimeString());
                thisAlertBuilder.add("type", a.getTypeString());
                thisAlertBuilder.add("content", a.getMessageText());
                thisAlertBuilder.add("count", a.getCount());

                if (a.getCount() > 1) {
                    thisAlertBuilder.add("firstTime", a.getFirstTimeString());
                }

                if (a.getCode() != null) {
                    thisAlertBuilder.add("code", a.getCode());
                }

                if (a.getSampleID() != null) {
                    thisAlertBuilder.add("id", a.getSampleID());
                } else if (a.getRunID() != null) {
                    thisAlertBuilder.add("id", a.getRunID());
                }

                alertsBuilder.add(thisAlertBuilder.build());
            }

            objectBuilder.add("alerts", alertsBuilder);
            JsonObject jsonObject = objectBuilder.build();

            // Print it with pretty printing (pacing etc.)
            Map<String, Boolean> config = new HashMap<>();
            config.put(JsonGenerator.PRETTY_PRINTING, true);
            JsonWriterFactory writerFactory = Json.createWriterFactory(config);

            try {
                Writer writer = new StringWriter();
                writerFactory.createWriter(writer).write(jsonObject);
                String jsonString = writer.toString();

                // Write to a temporary file and rename, so the GUI never reads a half-written file
                File tmpFile = new File(alertsFilename + ".tmp");
                PrintWriter pw = new PrintWriter(new FileWriter(tmpFile));
                pw.write(jsonString);
                pw.close();
                File finalFile = new File(alertsFilename);
                if (!tmpFile.renameTo(finalFile)) {
                    finalFile.delete();
                    if (!tmpFile.renameTo(finalFile)) {
                        System.out.println("Warning: couldn't rename " + tmpFile.getPath());
                    }
                }
            } catch (Exception e) {
                e.printStackTrace();
                System.exit(1);
            }
        }
    }

    /**
     * Add an alert, or merge it with an existing alert with the same key
     * (incrementing that alert's count).
     */
    public synchronized void addAlert(MARTiAlert a) {
        MARTiAlert existing = alertsByKey.get(a.getKey());
        if (existing != null) {
            existing.mergeRepeat(a);
        } else {
            alertsByKey.put(a.getKey(), a);
        }
        dirty = true;
    }

    public synchronized boolean alertExistsAlready(MARTiAlert a) {
        return alertsByKey.containsKey(a.getKey());
    }

    public synchronized boolean isDirty() {
        return dirty;
    }

    public synchronized void clearDirty() {
        dirty = false;
    }

    public synchronized int size() {
        return alertsByKey.size();
    }
}
