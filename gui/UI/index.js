#!/usr/bin/env node
var express = require('express');
var app = express();
const { v4: uuidv4 } = require('uuid');
const fsExtra = require('fs-extra');
const homedir = require('os').homedir();
const https = require('https');
const path = require('path');
const { sampleHasTaxon, suggestTaxa } = require('./services/taxonFilter');
const { normalizeHeatmapTaxaPresets } = require('./services/heatmapTaxaPresets');
const { normalizeProjectSampleGroups } = require('./services/projectSampleGroups');
const { calculateOrdination, calculateDendrogram, calculateDistanceMatrix } = require('./services/ordination');
const { LlmSettings, defaultSettingsPath } = require('./services/llmSettings');
const { NarrativeJobs } = require('./services/narrativeJobs');
const { ChatJobs, buildContext: buildChatContext, chatPage } = require('./services/chatJobs');

var argv = require('minimist')(process.argv.slice(2));

const aliases = {
  marti: 'marti',
  taxonomy: 'taxonomy',
  minknow: 'minknow',
  port: 'port',
  p: 'port',
  https: 'https',
  key: 'key',
  cert: 'cert',
  options: 'options',
  help: 'help',
  h: 'help',
  version: 'version',
  v: 'version',
  'llm-python': 'llm-python',
  'llm-tools': 'llm-tools',
  'restricted-chat': 'restricted-chat'
};

// Fix incorrectly parsed single-dash long flags like -marti
process.argv.slice(2).forEach((arg, i, args) => {
  if (arg.startsWith('-') && !arg.startsWith('--')) {
    const key = arg.slice(1);
    if (aliases[key] && argv[aliases[key]] === undefined) {
      const value = args[i + 1] && !args[i + 1].startsWith('-') ? args[i + 1] : true;
      argv[aliases[key]] = value;
    }
  }
});

// Restricted mode only when asked for exactly. (minimist reads a single-dash word such as -marti or -port as
// separate one-letter flags, -m -a -r -t -i, so argv.r alone would switch restricted mode on by accident.)
const restrictedMode = process.argv.slice(2).some(arg => arg === '-r' || arg === '--restricted');
if (restrictedMode) {
  console.log('Restricted mode is ON: renaming samples, AI settings and generating narratives are disabled.');
}
// AI chat answers questions without changing anything, so restricted mode can allow it if asked to.
const restrictedChatRequested = process.argv.slice(2).some(arg => arg === '--restricted-chat');

const martiGuiVersion = "1.1.0";

if (argv.h || argv.help) {
  console.log(`
MARTi GUI Version: ${martiGuiVersion}

Usage: marti_gui [options]

Options:
--taxonomy <path>      Path to NCBI taxonomy directory (e.g., /path/to/taxdmp).
--minknow <path>       Path to the MinKNOW run directory or other directory containing nanopore data.
--marti <paths>        Semicolon-separated list of MARTi sample directories for the GUI to monitor.
--port, -p <number>    Port number to run the server (default: 3000).
--https <true|false>   Enable or disable HTTPS (default: false).
--key <path>           Path to the SSL key file (required if HTTPS is true).
--cert <path>          Path to the SSL certificate file (required if HTTPS is true).
--options <path>       Path to a custom marti_engine_options.txt file (overrides default locations).
--llm-python <path>    Python used for narrative analysis (default: python3; or LLMPython in the options file).
--llm-tools <path>     Folder containing the marti_llm package (default: the marti-llm folder of this MARTi
                       installation; or LLMToolsDir).
-r, --restricted       Restricted mode: hides and refuses actions that change data or settings.
--restricted-chat      In restricted mode, still offer the AI chat (off by default; or LLMChatInRestrictedMode:true).
--help, -h             Show this help message.

Examples:
marti_gui --taxonomy /path/to/taxonomy --minknow /path/to/minknow/data --marti dir1;dir2
marti_gui --help
`);
  process.exit(0); // Exit after displaying the help message
}

var serverOptions = {};
serverOptions["MinKNOWRunDirectory"] = "";
serverOptions["MARTiSampleDirectory"] = [];
serverOptions["TaxonomyDir"] = "";
serverOptions["MaxSimultaneousAnalyses"] = 10;
serverOptions["Port"] = "";
serverOptions["https"] = "false";
serverOptions["Key"] = "";
serverOptions["Certificate"] = "";
serverOptions["LLMPython"] = "python3";
serverOptions["LLMToolsDir"] = "";
serverOptions["LLMSettingsFile"] = defaultSettingsPath();
serverOptions["LLMTimeoutMinutes"] = "10";
serverOptions["LLMChatInRestrictedMode"] = "false";
var numAnalyses = 0;

var engineOptionsPath = "";
if (argv.options) {
  if(fsExtra.existsSync(argv.options)) {
    engineOptionsPath = argv.options;
  }
} else if(fsExtra.existsSync("./marti_engine_options.txt")) {
    engineOptionsPath = "./marti_engine_options.txt";
  } else if(fsExtra.existsSync(homedir + "/marti_engine_options.txt")) {
    engineOptionsPath = homedir + "/marti_engine_options.txt";
  } else if (fsExtra.existsSync(homedir + "/.marti_engine_options.txt")) {
    engineOptionsPath = homedir + "/.marti_engine_options.txt";
  } else {
    console.log("No marti_engine_options.txt file found or specified.");
  }

engineOptionsObject = {processes:[]};

try {
  const martiEngineOptions = fsExtra.readFileSync(engineOptionsPath, 'UTF-8');
  const lines = martiEngineOptions.split(/\r?\n/);
  var newProcess = false;
  var processFound = false;
  var currentProcess = {text:""};
  var processType = ""
  lines.forEach((line) => {
      if(line.charAt(0) != '#') {
        if (newProcess == true) {
          if (line == "") {
            newProcess = false;
            currentProcess.type = processType;
            engineOptionsObject.processes.push(currentProcess);
            currentProcess = {text:""};
          } else {
            var key = line.split(":")[0].trim();
            var value;
            if (key == "UseToClassify") {
              currentProcess.text += "    " + key + "\n";
              value = "true";
            } else {
              value = line.split(":")[1].trim();
              currentProcess.text += "    " + key + ":" + value + "\n";
            }
            currentProcess[key] = value;
          }
        } else if (checkForProcessType(line) != "") {
          newProcess = true;
          processFound = true;
          processType = checkForProcessType(line);
        } else {
          const fields = line.split(":");
            if(fields[0] == "MARTiSampleDirectory") {
            const dirs = fields[1].split(";");
            for (let dir of dirs) {
              dir = dir.trim();
              var finalDir;
              if (dir.endsWith('/')){
              finalDir = dir.slice(0, -1);
              } else {
              finalDir = dir;
              };
              serverOptions["MARTiSampleDirectory"].push(finalDir);
            }
            } else if (fields[0] == "MaxSimultaneousAnalyses") {
            serverOptions["MaxSimultaneousAnalyses"] = parseInt(fields[1]);
          } else {
            serverOptions[fields[0]] = fields[1];
          }
        };
      }
  });
  if( serverOptions["MinKNOWRunDirectory"] == "" ||
      serverOptions["MARTiSampleDirectory"].length < 1 ||
      serverOptions["TaxonomyDir"] == "") {
    console.log("Warning: Could not find all fields in " + serverOptionsPath + ".");
    console.log("Please check this file and restart to start new analyses.");
  }
  if (newProcess == true) {
    newProcess = false;
    engineOptionsObject.processes.push(currentProcess);
    currentProcess = {text:""};
  }

if(processFound == false) {
    console.log("Warning: Could not find any processes in " + engineOptionsPath);
}
} catch (err) {
}

function checkForProcessType(line) {
    const searchStrings = ["BlastProcess", "CentrifugeProcess", "Kraken2Process"];
    const lowerLine = line.toLowerCase();

    var processString = "";

    for (const searchString of searchStrings) {
        if (lowerLine.includes(searchString.toLowerCase())) {
            processString = searchString;
        }
    }
    return processString;
}

function checkIfValidPortnumber(num) {
  const regexExp = /^((6553[0-5])|(655[0-2][0-9])|(65[0-4][0-9]{2})|(6[0-4][0-9]{3})|([1-5][0-9]{4})|([0-5]{0,5})|([0-9]{1,4}))$/gi;
  return regexExp.test(num);
}


serverOptions["TaxonomyDir"] = argv.taxonomy || serverOptions["TaxonomyDir"];
serverOptions["MinKNOWRunDirectory"] = argv.minknow || serverOptions["MinKNOWRunDirectory"];
if (argv.marti) {
    serverOptions["MARTiSampleDirectory"] = argv.marti.split(";");
}
serverOptions["Port"] = argv.port || argv.p || serverOptions["Port"];
serverOptions["https"] = argv.https || serverOptions["https"];
serverOptions["Key"] = argv.key || serverOptions["Key"];
serverOptions["Certificate"] = argv.cert || serverOptions["Certificate"];
serverOptions["LLMPython"] = String(argv['llm-python'] || serverOptions["LLMPython"]).trim();
serverOptions["LLMToolsDir"] = String(argv['llm-tools'] || serverOptions["LLMToolsDir"]).trim();
// By default, use the marti-llm folder that ships with MARTi (MARTi/marti-llm, beside MARTi/gui)
const bundledLlmTools = path.resolve(__dirname, '..', '..', 'marti-llm');
if (!serverOptions["LLMToolsDir"] && fsExtra.existsSync(path.join(bundledLlmTools, 'marti_llm'))) {
  serverOptions["LLMToolsDir"] = bundledLlmTools;
}
serverOptions["LLMSettingsFile"] = String(serverOptions["LLMSettingsFile"]).trim();

// Narrative analysis (AI). Settings and the API key live only on this server; restricted mode refuses both
// changing them and generating narratives (see the narrative-* and llm-settings-* socket handlers).
const llmSettings = new LlmSettings({ file: serverOptions["LLMSettingsFile"] });
const narrativeJobs = new NarrativeJobs({
  python: serverOptions["LLMPython"],
  toolsDir: serverOptions["LLMToolsDir"],
  timeoutMs: (parseFloat(serverOptions["LLMTimeoutMinutes"]) || 10) * 60 * 1000,
  maxConcurrent: 2
});
for (const problem of [narrativeJobs.toolsProblem()]) {
  if (problem) console.warn('WARNING: ' + problem + ' AI narratives and chat will not work until this is fixed.');
}
const chatAllowed = !restrictedMode || restrictedChatRequested ||
  String(serverOptions["LLMChatInRestrictedMode"]).trim().toLowerCase() === 'true';
if (restrictedMode) console.log(`AI chat is ${chatAllowed ? 'ON' : 'OFF'} in restricted mode.`);
const chatJobs = new ChatJobs({
  python: serverOptions["LLMPython"],
  toolsDir: serverOptions["LLMToolsDir"],
  timeoutMs: (parseFloat(serverOptions["LLMTimeoutMinutes"]) || 10) * 60 * 1000,
  maxConcurrent: 3
});


  if (!serverOptions["Port"]) {
    var selectedPort = 3000;
    console.log("No port provided. Set to default (3000).");
} else if (!checkIfValidPortnumber(serverOptions["Port"])) {
    var selectedPort = 3000;
    console.log("Invalid port entry. Set to default (3000).");
} else {
    var selectedPort = serverOptions["Port"];
    console.log("Port set to " + selectedPort);
}

  //Check for port flag and override server options if valid port provided.
  // const portFlag = argv.p;
  // if (typeof portFlag !== 'undefined') {
  //   if (checkIfValidPortnumber(portFlag)) {
  //     var selectedPort = portFlag;
  //   }
  // }


//Check if https is true
if (serverOptions["https"].toLowerCase() === 'true') {
    //Create https server and include certificate.
    const httpsOptions = {
      key: fsExtra.readFileSync(serverOptions["Key"]),
      cert: fsExtra.readFileSync(serverOptions["Certificate"]),
    };
    var http = require('https').createServer(httpsOptions, app);
  } else {
    var http = require('http').createServer(app);
  }

 


  var io = require('socket.io')(http);



if (argv.v || argv.version) {
  console.log(martiGuiVersion);
  process.exit();
}

function getSubDirectories(path) {
  return fsExtra.readdirSync(path).filter(function (file) {
    return fsExtra.statSync(path+'/'+file).isDirectory();
  });
}

// function scanMinKNOWRunDirectory() {
//   var minKNOWSampleNames = [];
//   if(serverOptions["MinKNOWRunDirectory"] != "") {
//     try {
//       const MinKNOWRunDirectory = serverOptions["MinKNOWRunDirectory"];
//       var list = getSubDirectories(MinKNOWRunDirectory);
//       list.forEach(function(dir) {
//         var newList = getSubDirectories(MinKNOWRunDirectory + "/" + dir);
//         if(newList.includes("fastq_pass") || newList.includes("pass")) {
//           minKNOWSampleNames.push(MinKNOWRunDirectory + "/" + dir);
//         }
//         else if(newList.length == 1) {
//           const sampleDir = newList[0];
//           newList = getSubDirectories(MinKNOWRunDirectory + "/" + dir + "/" + sampleDir);
//           if(newList.length == 1) {
//             const uid_dir = newList[0];
//             newList = getSubDirectories(MinKNOWRunDirectory + "/" + dir + "/" + sampleDir + "/" + uid_dir);
//             if(newList.includes("fastq_pass")) {
//               minKNOWSampleNames.push(MinKNOWRunDirectory + "/" + dir + "/" + sampleDir + "/" + uid_dir);
//             }
//           }
//         }
//       });
//     } catch (err) {
//       console.error(err);
//     }
//   }
//   serverOptions["minKNOWSampleNames"] = minKNOWSampleNames;
// }

function scanMinKNOWRunDirectory () {
  const results = new Set();
  const root = serverOptions["MinKNOWRunDirectory"];
  if (!root) {
    serverOptions["minKNOWSampleNames"] = [];
    return;
  }

  function safeSubdirs(dir) {
    try { return getSubDirectories(dir); } catch { return []; }
  }

  function isRunDir(dir) {
    const kids = safeSubdirs(dir);
    return kids.includes("fastq_pass") || kids.includes("pass");
  }

  function walk(dir, depth = 0) {
    if (depth > 4) return;
    try {
      if (isRunDir(dir)) {
        results.add(dir);
        return;
      }
      const kids = safeSubdirs(dir);
      for (const sub of kids) {
        walk(dir + "/" + sub, depth + 1);
      }
    } catch (e) {
      console.error(e);
    }
  }

  walk(root, 0);
  serverOptions["minKNOWSampleNames"] = Array.from(results);
}

function makeConfigFileString(form_object) {
  var configFileString = "";
  configFileString += "RawDataDir:" + form_object["rawDataDir"] + "\n";
  configFileString += "SampleName:" + form_object["martiName"] + "\n";
  // configFileString += "SampleDir:" + form_object["outputDir"] + "/" + form_object["martiName"] + "\n";
  configFileString += "SampleDir:" + path.join(form_object["outputDir"], form_object["martiName"]) + "\n";
  if(form_object.hasOwnProperty('processBarcodeCheck') && form_object["processBarcodeCheck"] == "on") {
    if(Array.isArray(form_object["barcodeCheck"])) {
      configFileString += "ProcessBarcodes:";
      for(var i = 0; i < form_object["barcodeCheck"].length; i++) {
        configFileString += form_object["barcodeCheck"][i] + ",";
      }
      configFileString = configFileString.slice(0, -1) + "\n";
      for(var i = 0; i < form_object["barcodeName"].length; i++) {
        configFileString += "BarcodeId" + parseInt(form_object["barcodeCheck"][i]).toString() + ":" + form_object["barcodeName"][i] + "\n";
      }
    } else {
      configFileString += "ProcessBarcodes:" + form_object["barcodeCheck"] + "\n";
      configFileString += "BarcodeId" + parseInt(form_object["barcodeCheck"]).toString() + ":" + form_object["barcodeName"] + "\n";
    }
  }
  configFileString += "Scheduler:" + "local" + "\n";
  configFileString += "LocalSchedulerMaxJobs:" + form_object["maxJobs"] + "\n";
  configFileString += "InactivityTimeout:" + form_object["inactivityTimeout"] + "\n";
  configFileString += "StopProcessingAfter:" + form_object["stopProcessingAfter"] + "\n";
  configFileString += "TaxonomyDir:" + serverOptions["TaxonomyDir"] + "\n";
  configFileString += "LCAMaxHits:" + form_object["maxHits"] + "\n";
  configFileString += "LCAScorePercent:" + form_object["scorePercent"] + "\n";
  configFileString += "LCAMinIdentity:" + form_object["minimumIdentity"] + "\n";
  configFileString += "LCAMinQueryCoverage:" + form_object["minQueryCoverage"] + "\n";
  configFileString += "LCAMinCombinedScore:" + form_object["minCombinedScore"] + "\n";
  configFileString += "ReadsPerBlast:" + form_object["readsPerChunk"] + "\n";
  configFileString += "ReadFilterMinQ:" + form_object["readFilterMinQ"] + "\n";
  configFileString += "ReadFilterMinLength:" + form_object["minimumReadLength"] + "\n";

  if(form_object.hasOwnProperty("analysisName")) {
        if(Array.isArray(form_object["analysisName"])) {
          for (var [i, process] of form_object["analysisName"].entries()) {
              configFileString += process;
              configFileString += "\n";
            }
        } else {
              configFileString += form_object["analysisName"];
              configFileString += "\n";
        }
  }
  return configFileString;
}


var Observer = require('./services/observer');

app.use(express.static(__dirname + '/public'));

app.use(express.urlencoded({ extended: true }));

var observer = new Observer();


observer.on('id-file-added', meta => {
  metaDataUpdateId(meta);
});

observer.on('id-file-removed', meta => {

  var runId = meta.runId;

  if(sampleMetaDict[runId]){

    for (const [name, newName] of Object.entries(sampleNamesDict[runId])) {
      if (sampleMetaDict[runId][name]) {
        sampleMetaDict[runId][name]["sample"]["id"] = sampleMetaDict[runId][name]["sample"]["originalId"];
      }
    }

    io.sockets.emit('meta-update-available', {
      runId: runId,
      sampleId: ""
    });
  }

    delete sampleNamesDict[runId];

});

function metaDataUpdate(meta) {

var data = meta.content;
var sampleId = meta.id;
var runId = meta.runId;

if (!data.sample.hasOwnProperty("runId")) {
  data.sample.runId = runId;
}


  if (sampleMetaDict[runId]) {
    sampleMetaDict[runId][sampleId] = data;
  } else {
    sampleMetaDict[runId] = {};
    sampleMetaDict[runId][sampleId] = data;
  }
  if(sampleNamesDict[runId]){
    updateMetaDataSampleNames(runId);
  }

  if (sampleMetadataDict[runId]) {
    if (sampleMetadataDict[runId][sampleId]){
      sampleMetaDict[runId][sampleId]["sample"]["metadatafile"] = sampleMetadataDict[runId][sampleId];
    }
  }

  io.sockets.emit('meta-update-available', {
    runId: runId,
    sampleId: sampleId
  });
}

function updateMetaDataSampleNames(runId) {

    for (const [name, newName] of Object.entries(sampleNamesDict[runId])) {
      if (sampleMetaDict[runId][name]) {
        sampleMetaDict[runId][name]["sample"]["id"] = newName;
        sampleMetaDict[runId][name]["sample"]["originalId"] = name;

      } else {

      }
    }


}

var runIdsToUpdate = [];

function metaDataUpdateId(meta) {

  var data = meta.content;
  var runId = meta.runId;

  sampleNamesDict[runId] = data;

  if(sampleMetaDict[runId]){
  updateMetaDataSampleNames(runId);

  io.sockets.emit('meta-update-available', {
    runId: runId,
    sampleId: ""
  });
  }

}


observer.on('alerts-file-added', data => {
  updateAlertsData(data);
});

function updateAlertsData(data) {

  var sampleId = data.id;
  var runId = data.runId;

  if (!alertsDict[runId]) {
    alertsDict[runId] = {};
  }

  alertsDict[runId][sampleId] = data;

  for (const [uuid, entryData] of Object.entries(clientData)) {
    if (sampleId == entryData.selectedDashboardSample.name && runId == entryData.selectedDashboardSample.runId) {
      io.to(uuid).emit('alerts-update-available');
      console.log(`[${new Date().toLocaleString()}][${uuid}] Alerts update notification sent`);
    };
  };

}


// ---------------------------------------------------------------- narrative analysis
function narrativeKey(runId, sampleId) {
  return runId + '/' + sampleId;
}

function clientsViewingSample(runId, sampleId) {
  return Object.entries(clientData)
    .filter(([uuid, entry]) => entry.selectedDashboardSample &&
      entry.selectedDashboardSample.name == sampleId && entry.selectedDashboardSample.runId == runId)
    .map(([uuid]) => uuid);
}

function notifyNarrativeViewers(runId, sampleId, event, payload) {
  for (const uuid of clientsViewingSample(runId, sampleId)) {
    io.to(uuid).emit(event, Object.assign({ id: sampleId, runId: runId }, payload || {}));
  }
}

function storeNarrative(runId, sampleId, content) {
  if (!narrativeDict[runId]) narrativeDict[runId] = {};
  narrativeDict[runId][sampleId] = content && content.narrative ? content.narrative : null;
  notifyNarrativeViewers(runId, sampleId, 'narrative-update-available');
}

observer.on('narrative-file-added', data => {
  storeNarrative(data.runId, data.id, data.content);
});

observer.on('narrative-file-removed', data => {
  if (narrativeDict[data.runId]) delete narrativeDict[data.runId][data.id];
  notifyNarrativeViewers(data.runId, data.id, 'narrative-update-available');
});

narrativeJobs.on('progress', (key, progress) => {
  const [runId, sampleId] = key.split(/\/(.*)/s);
  notifyNarrativeViewers(runId, sampleId, 'narrative-progress', progress);
});

narrativeJobs.on('finished', (key, result) => {
  const [runId, sampleId] = key.split(/\/(.*)/s);
  if (result.ok) {
    // Read the new file now rather than waiting for the (polling) file watcher.
    const meta = sampleMetaDict[runId] && sampleMetaDict[runId][sampleId];
    const file = meta && meta.sample && meta.sample.jsonDir ? path.join(meta.sample.jsonDir, 'narrative.json') : null;
    try {
      storeNarrative(runId, sampleId, JSON.parse(fsExtra.readFileSync(file, 'utf8')));
    } catch (err) {
      notifyNarrativeViewers(runId, sampleId, 'narrative-update-available');
    }
    console.log(`[${new Date().toLocaleString()}] Narrative analysis written for ${key}`);
  } else {
    notifyNarrativeViewers(runId, sampleId, 'narrative-error', { message: result.message });
    console.log(`[${new Date().toLocaleString()}] Narrative analysis failed for ${key}: ${result.message}`);
  }
});

chatJobs.on('progress', (clientId, requestId, progress) => {
  io.to(clientId).emit('chat-progress', { requestId: requestId, message: progress.message });
});

chatJobs.on('finished', (clientId, requestId, result) => {
  if (result.ok) {
    io.to(clientId).emit('chat-answer', {
      requestId: requestId, answer: result.answer, model: result.model, actions: result.actions || []
    });
  } else {
    io.to(clientId).emit('chat-error', { requestId: requestId, message: result.message, cancelled: Boolean(result.cancelled) });
  }
});

// The samples the Samples page lists for a client: all of them, or its project's (as 'meta-request' does).
function samplesListedFor(clientId) {
  const entry = clientData[clientId];
  const project = entry && entry.project ? entry.project : defaultProject;
  const config = projectsEnabled ? projectsDatabase[project] : null;
  if (projectsEnabled && !config) return [];
  const out = [];
  for (const [runId, samples] of Object.entries(sampleMetaDict)) {
    for (const [name, meta] of Object.entries(samples)) {
      if (config && !config.runs.includes(runId) && !config.samples.includes(name) &&
          !(meta && meta.sample && config.directories.includes(meta.sample.dir))) continue;
      out.push({ runId: runId, name: name });
    }
  }
  return out;
}

// The samples a client has open on a page, with their folders: the chat only ever sees these.
function chatSamplesOf(clientId, page) {
  const entry = clientData[clientId];
  if (!entry) return [];
  const chosen = page === 'dashboard'
    ? (selectedDashboardSampleOf(clientId) ? [entry.selectedDashboardSample] : [])
    : page === 'samples' ? samplesListedFor(clientId)
    : (Array.isArray(entry.selectedCompareSamples) ? entry.selectedCompareSamples : []);
  const out = [];
  for (const s of chosen) {
    const meta = s && sampleMetaDict[s.runId] && sampleMetaDict[s.runId][s.name];
    if (meta && meta.sample && meta.sample.jsonDir) out.push({ dir: meta.sample.jsonDir, runId: s.runId, name: s.name });
  }
  return out;
}

function chatStatus() {
  const configured = llmSettings.isConfigured();
  const settings = configured ? llmSettings.publicView() : {};
  return {
    enabled: chatAllowed,
    configured: chatAllowed && configured,
    canConfigure: !restrictedMode,
    model: chatAllowed && configured ? settings.model : null
  };
}

function selectedDashboardSampleOf(clientId) {
  const entry = clientData[clientId];
  if (!entry || !entry.selectedDashboardSample || !entry.selectedDashboardSample.name ||
      !entry.selectedDashboardSample.runId) return null;
  return entry.selectedDashboardSample;
}


function handleSampleUrl(clientId,uuid) {


  let sampleFound = false;

  for (const [run, samples] of Object.entries(sampleMetaDict)) {
    for (const [sample, data] of Object.entries(samples)) {
        if (data["sample"]?.uuid === uuid) {  
            clientData[clientId].selectedDashboardSample.name = sample;
            clientData[clientId].selectedDashboardSample.runId = run;

            sampleFound = true; 
            return;
        }
    }
}

  if (!sampleFound) {
      io.to(clientId).emit('sample-not-found-url-switch', { status: "error", message: "Sample not found", sampleId: uuid });
  }


}

observer.on('meta-file-added', meta => {
  metaDataUpdate(meta);
});

observer.on('meta-file-updated', meta => {
  metaDataUpdate(meta);
});

observer.on('meta-file-removed', meta => {

  var sampleId = meta.id;
  var runId = meta.runName;

  if (sampleMetaDict.hasOwnProperty(runId) && sampleMetaDict[runId].hasOwnProperty(sampleId)) {
    delete sampleMetaDict[runId][sampleId];
  }

  if (sampleTreeDict.hasOwnProperty(runId) && sampleTreeDict[runId].hasOwnProperty(sampleId)) {
    delete sampleTreeDict[runId][sampleId];
  }

  if (sampleAccumulationDict.hasOwnProperty(runId) && sampleAccumulationDict[runId].hasOwnProperty(sampleId)) {
    delete sampleAccumulationDict[runId][sampleId];
  }

  if (sampleAmrDict.hasOwnProperty(runId) && sampleAmrDict[runId].hasOwnProperty(sampleId)) {
    delete sampleAmrDict[runId][sampleId];
  }

  if (sampleGenomeSpreadDict.hasOwnProperty(runId) && sampleGenomeSpreadDict[runId].hasOwnProperty(sampleId)) {
    delete sampleGenomeSpreadDict[runId][sampleId];
  }

  for (const [uuid, entryData] of Object.entries(clientData)) {
    if (sampleId == entryData.selectedDashboardSample.name && runId == entryData.selectedDashboardSample.runId) {
      entryData.selectedDashboardSample.name = "";
      entryData.selectedDashboardSample.runId = "";
    };

    var findSampleInCompare = entryData.selectedCompareSamples.findIndex(e => e.name == sampleId && e.runId == runId);

    if (findSampleInCompare != -1) {
      entryData.selectedCompareSamples.splice(findSampleInCompare,1);
    };

  };

  io.sockets.emit('sample-removed', {
    runId: runId,
    sampleId: sampleId
  });


});



observer.on('metadata-file-added', data => {
  metadataFileUpdate(data);
});

function metadataFileUpdate(meta) {

var data = meta.content;
var sampleId = meta.id;
var runId = meta.runId;

  if (sampleMetadataDict[runId]) {
    sampleMetadataDict[runId][sampleId] = data;
  } else {
    sampleMetadataDict[runId] = {};
    sampleMetadataDict[runId][sampleId] = data;
  }

  if (sampleMetaDict[runId]) {
    if (sampleMetaDict[runId][sampleId]){

      sampleMetaDict[runId][sampleId]["sample"]["metadatafile"] = data;

      io.sockets.emit('meta-update-available', {
        runId: runId,
        sampleId: sampleId
      });
    }
  }

}

observer.on('tree-file-added', tree => {


  if (sampleTreeDict[tree.runName]) {
    if (sampleTreeDict[tree.runName][tree.id]) {
      sampleTreeDict[tree.runName][tree.id][tree.lca]=tree.content;
    } else {
      sampleTreeDict[tree.runName][tree.id] = {};
      sampleTreeDict[tree.runName][tree.id][tree.lca]=tree.content;
    }
  } else {
    sampleTreeDict[tree.runName] = {};
    sampleTreeDict[tree.runName][tree.id] = {};
    sampleTreeDict[tree.runName][tree.id][tree.lca]=tree.content;
  }

  io.sockets.emit('sample-taxon-filter-data-updated');


});

observer.on('tree-file-updated', tree => {
  if (!sampleTreeDict[tree.runName]) {
    sampleTreeDict[tree.runName] = {};
  }
  if (!sampleTreeDict[tree.runName][tree.id]) {
    sampleTreeDict[tree.runName][tree.id] = {};
  }

  sampleTreeDict[tree.runName][tree.id][tree.lca]=tree.content;

  io.sockets.emit('sample-taxon-filter-data-updated');

  for (const [id, data] of Object.entries(clientData)) {
    if ((tree.id == data.selectedDashboardSample.name && tree.runName == data.selectedDashboardSample.runId) || (data.selectedCompareSamples.filter(e => e.name == tree.id && e.runId == tree.runName).length > 0)) {
      io.to(id).emit('tree-update-available');
      console.log(`[${new Date().toLocaleString()}][${id}] Tree update notification sent`);
    };
  };

});



observer.on('accumulation-file-added', data => {

  var accumulationData = data.content;
  var id = data.id;
  var runId = data.runName;
  var lca = data.lca;

    if (sampleAccumulationDict[runId]) {
      if (sampleAccumulationDict[runId][id]) {
        sampleAccumulationDict[runId][id][lca]=accumulationData;
      } else {
        sampleAccumulationDict[runId][id] = {};
        sampleAccumulationDict[runId][id][lca]=accumulationData;
      }
    } else {
      sampleAccumulationDict[runId] = {};
      sampleAccumulationDict[runId][id] = {};
      sampleAccumulationDict[runId][id][lca]=accumulationData;
    }

    for (const [uuid, entryData] of Object.entries(clientData)) {
      if ((id == entryData.selectedDashboardSample.name && runId == entryData.selectedDashboardSample.runId) || entryData.selectedCompareSamples.filter(e => e.name == id && e.runId == runId).length > 0) {
        io.to(uuid).emit('accumulation-update-available');
        console.log(`[${new Date().toLocaleString()}][${uuid}] Accumulation update notification sent`);
      };
    };

});

observer.on('accumulation-file-updated', data => {

  var accumulationData = data.content;
  var id = data.id;
  var runId = data.runName;
  var lca = data.lca;

  if (!sampleAccumulationDict[runId]) {
    sampleAccumulationDict[runId] = {};
  }
  if (!sampleAccumulationDict[runId][id]) {
    sampleAccumulationDict[runId][id] = {};
  }

  sampleAccumulationDict[runId][id][lca]=accumulationData;

  for (const [uuid, entryData] of Object.entries(clientData)) {
    if ((id == entryData.selectedDashboardSample.name && runId == entryData.selectedDashboardSample.runId) || entryData.selectedCompareSamples.filter(e => e.name == id && e.runId == runId).length > 0) {
      io.to(uuid).emit('accumulation-update-available');
      console.log(`[${new Date().toLocaleString()}][${uuid}] Accumulation update notification sent`);
    };
  };

});


observer.on('amr-file-added', data => {

  var amrData = data.content;
  var id = data.id;
  var runId = data.runName;

  if (sampleAmrDict[runId]) {
    sampleAmrDict[runId][id] = amrData;
  } else {
    sampleAmrDict[runId] = {};
    sampleAmrDict[runId][id] = amrData;
  }


  for (const [uuid, entryData] of Object.entries(clientData)) {
    if (id == entryData.selectedDashboardSample.name && runId == entryData.selectedDashboardSample.runId) {
      io.to(uuid).emit('amr-update-available');
      console.log(`[${new Date().toLocaleString()}][${uuid}] Amr update notification sent`);
    };
  };


});

// The coverage strip is requested on demand, and the dashboard re-requests it whenever the tree
// updates, so no update notification is needed here.
function storeGenomeSpread(data) {
  if (!data || !data.content || !data.id || !data.runName) return;
  if (!sampleGenomeSpreadDict[data.runName]) {
    sampleGenomeSpreadDict[data.runName] = {};
  }
  sampleGenomeSpreadDict[data.runName][data.id] = data.content;
}

observer.on('genome-spread-file-added', storeGenomeSpread);
observer.on('genome-spread-file-updated', storeGenomeSpread);

observer.on('amr-file-updated', data => {

  var amrData = data.content;
  var id = data.id;
  var runId = data.runName;

  sampleAmrDict[runId][id] = amrData;

  for (const [uuid, entryData] of Object.entries(clientData)) {
    if ((id == entryData.selectedDashboardSample.name && runId == entryData.selectedDashboardSample.runId) || entryData.selectedCompareSamples.filter(e => e.name == id && e.runId == runId).length > 0) {
      io.to(uuid).emit('amr-update-available');
      console.log(`[${new Date().toLocaleString()}][${uuid}] Amr update notification sent`);
    };
  };

});


var projectsEnabled = false;
var projectsDatabase = {};
var defaultProject;

if (serverOptions["MARTiSampleDirectory"].length > 0) {
  for (var dir of serverOptions["MARTiSampleDirectory"]) {
    if (!dir.endsWith("/")) {
      dir = dir + "/";
    }

    try {
      const projectsObj = fsExtra.readJsonSync(dir + "projects.json");
      
      // Read default project from the JSON
      if (projectsObj.defaultProject) {
        defaultProject = projectsObj.defaultProject;
      }

      for (const [project, selectors] of Object.entries(projectsObj)) {
        if (project !== "defaultProject") {
          var projectRuns = [];
          var projectDirectories = [];
          var projectSamples = [];
          var projectHeatmapTaxaPresets = null;
          var projectHeatmapTaxaPresetsError = null;
          var projectSampleGroups = [];
          var projectSampleGroupsError = null;

          if (Object.prototype.hasOwnProperty.call(selectors, 'heatmapTaxaPresets')) {
            try {
              projectHeatmapTaxaPresets = normalizeHeatmapTaxaPresets(selectors.heatmapTaxaPresets);
            } catch (error) {
              projectHeatmapTaxaPresets = [];
              projectHeatmapTaxaPresetsError = error.message;
              console.error(`Invalid heatmap presets for project ${project}: ${error.message}`);
            }
          }

          if (Object.prototype.hasOwnProperty.call(selectors, 'sampleGroups')) {
            try {
              projectSampleGroups = normalizeProjectSampleGroups(selectors.sampleGroups);
            } catch (error) {
              projectSampleGroupsError = error.message;
              console.error(`Invalid sample groups for project ${project}: ${error.message}`);
            }
          }

          for (const [selector, values] of Object.entries(selectors)) {
            if (selector === "directories") {
              projectDirectories = values;
            } else if (selector === "runs") {
              projectRuns = values;
            } else if (selector === "samples") {
              projectSamples = values;
            }
          }
          projectsDatabase[project] = {
            "directories": projectDirectories,
            "runs": projectRuns,
            "samples": projectSamples,
            "heatmapTaxaPresets": projectHeatmapTaxaPresets,
            "heatmapTaxaPresetsError": projectHeatmapTaxaPresetsError,
            "sampleGroups": projectSampleGroups,
            "sampleGroupsError": projectSampleGroupsError
          };
        }
      }
      projectsEnabled = true;
    } catch (err) {
      // console.error("Error reading projects.json:", err);
    }

    observer.watchFolder(dir);
  }
} else {
  console.log("MARTiSampleDirectory not specified.");
}


var sampleMetaDict = {};
var sampleMetadataDict = {};
var sampleNamesDict = {};
var sampleTreeDict = {};
var sampleAccumulationDict = {};

function availableLcasForSample(sample) {
  if (!sample || !sample.runId || !sample.name) return [];
  var trees = sampleTreeDict[sample.runId] && sampleTreeDict[sample.runId][sample.name];
  var accumulation = sampleAccumulationDict[sample.runId] && sampleAccumulationDict[sample.runId][sample.name];
  if (!trees || !accumulation) return [];
  return Object.keys(trees).filter(lca => Object.prototype.hasOwnProperty.call(accumulation, lca));
}

function commonAvailableLcas(samples) {
  if (!samples || samples.length === 0) return [];
  return samples.slice(1).reduce((common, sample) => {
    var available = new Set(availableLcasForSample(sample));
    return common.filter(lca => available.has(lca));
  }, availableLcasForSample(samples[0])).sort((a, b) => Number(a.slice(4)) - Number(b.slice(4)));
}
function commonAvailableTreeLcas(samples) {
  if (!samples || samples.length === 0) return [];
  var firstTrees = sampleTreeDict[samples[0].runId] &&
    sampleTreeDict[samples[0].runId][samples[0].name];
  return samples.slice(1).reduce((common, sample) => {
    var trees = sampleTreeDict[sample.runId] && sampleTreeDict[sample.runId][sample.name];
    return common.filter(lca => trees && Object.prototype.hasOwnProperty.call(trees, lca));
  }, Object.keys(firstTrees || {}));
}
var sampleAmrDict = {};
// genome_spread.json per run and sample: per-bin read counts for the coverage strip
var sampleGenomeSpreadDict = {};
var alertsDict = {};
var narrativeDict = {};

var clientData = {};


app.get('/', function(req, res){
  res.sendFile(__dirname + '/indexNode.html');
});


http.listen(selectedPort, '0.0.0.0', function(){
  console.log(`[${new Date().toLocaleString()}] listening on port ${selectedPort}`);
});



app.get('/:runId/:sampleId/:lca/csv', function (req, res) {
  var run = req.params.runId;
  var name = req.params.sampleId;
  var lca = req.params.lca;
  var dir = sampleMetaDict[run][name].sample.dir;
  let file = path.join(dir, run, 'marti', name, 'assignments_ms' + lca + '.csv');
  if (!fsExtra.existsSync(file)) {
    // Flat layout fallback (no marti/sample subdirectories)
    file = path.join(dir, run, 'assignments_ms' + lca + '.csv');
  }
  res.download(file);
})

app.get('/project/:project', function (req, res) {
  res.sendFile(__dirname + '/indexNode.html');
})

app.get('/sample/:sample', function (req, res) {
  res.sendFile(__dirname + '/indexNode.html');
})


app.post('/new',(req, res) => {
  if (restrictedMode) {
    console.log("Refused a new analysis request: the GUI is in restricted mode.");
    res.status(403).send('New analyses cannot be started in restricted mode.');
    return;
  }
  if(numAnalyses < serverOptions["MaxSimultaneousAnalyses"] ) {
    // check output dir exists, create if not
    // const outputDir = req.body["outputDir"] + "/" + req.body["martiName"];
    const outputDir = path.join(req.body["outputDir"], req.body["martiName"]);
    if (!fsExtra.existsSync(outputDir)) {
      fsExtra.mkdirSync(outputDir);
    }

    // write the config file
    const configFileString = makeConfigFileString(req.body);
    // fsExtra.writeFile(outputDir + "/config.txt", configFileString, err => {
    fsExtra.writeFile(path.join(outputDir, "config.txt"), configFileString, err => {
      if (err) {
        console.error(err)
      }
    })

    // start MARTi
    // var logStream = fsExtra.createWriteStream(outputDir + "/output.txt", {flags: 'a'});
    var logStream = fsExtra.createWriteStream(path.join(outputDir, "output.txt"), {flags: 'a'});
    var spawn = require('child_process').spawn,
      // marti_process = spawn('marti', ['-config', outputDir + '/config.txt']);
      marti_process = spawn('marti', ['-config', path.join(outputDir, 'config.txt')]);
      numAnalyses += 1;
      marti_process.stdout.pipe(logStream);
      marti_process.stderr.pipe(logStream);

      marti_process.on('close', function (code) {
        numAnalyses -= 1;
        console.log('child process exited with code ' + code);
      });
    } else {
    console.log("Max number of analyses reached. Could not start new analysis.");
  }

  res.end();
});

function sendHeartbeat(){
    io.sockets.emit('hb_ping', { beat : 1 });
    setTimeout(sendHeartbeat, 8000);
}


var clientCount;





io.on('connect', function(socket){

  clientCount = socket.client.conn.server.clientsCount;
  console.log(`[${new Date().toLocaleString()}] Connection added - users connected: ${clientCount}`);


  socket.on('hb_pong', function(data){
  });

  socket.on('register-request', function(data){ // a client requests registration
    var id;

    if (data.uuid == null) {
      id = uuidv4();
    } else {
      id = data.uuid;
    }

    if(!clientData.hasOwnProperty(id)) {
      clientData[id] = {
        selectedDashboardSample: {
          name: data.currentDashboardSampleName,
          runId: data.currentDashboardSampleRun
        },
        selectedCompareSamples: data.compareSampleObjectArray,
        project: data.clientProject,
        sample: data.clientSample
      };
      console.log(`[${new Date().toLocaleString()}][${id}] New client ID`);
    } else {
      console.log(`[${new Date().toLocaleString()}][${id}] Already exists in object`);
    }

      socket.join(id);

      if (data.clientSample) {
        handleSampleUrl(id, data.clientSample);
      }


      io.to(id).emit('register-response', {
        id: id,
        mode: restrictedMode
      });

      console.log(`[${new Date().toLocaleString()}][${id}] Client registered`);
      sendHeartbeat();


  });

  socket.on('client-version-request', request => {
  var id = request.clientId;
  clientCount = socket.client.conn.server.clientsCount;
  let guiVersionAndClientCount = {clientCount, martiGuiVersion};
  io.to(id).emit('current-client-count', guiVersionAndClientCount);
  });

  socket.on('meta-request', request => {
    var id = request.clientId;
    var samplesToSend;

    if (!projectsEnabled) {
        samplesToSend = sampleMetaDict;
    } else {
        var project;

      if (clientData[id] && clientData[id]["project"] !== undefined) {
        if (clientData[id]["project"] === "") {
              project = defaultProject;
          } else {
              project = clientData[id]["project"];
          }
      } else {
          console.error(`[${new Date().toLocaleString()}][${id}] Warning: clientData[${id}] is undefined. Retrying in 100ms...`);
          setTimeout(() => {
              io.to(id).emit('meta-update-available', { runId: id, sampleId: "" });
          }, 100);

          return;
      }

        // if (clientData[id]["project"] === "") {
        //     project = defaultProject;
        // } else {
        //     project = clientData[id]["project"];
        // }

        // Check if the project exists in the projectsDatabase
        if (projectsDatabase.hasOwnProperty(project)) {
            var customMetaDict = {};
            for (const [run, samples] of Object.entries(sampleMetaDict)) {
                if (projectsDatabase[project]["runs"].includes(run)) {
                    customMetaDict[run] = samples;
                } else {
                    for (const [sample, info] of Object.entries(samples)) {
                        if (projectsDatabase[project]["samples"].includes(sample)) {
                            if (customMetaDict.hasOwnProperty(run)) {
                                customMetaDict[run][sample] = info;
                            } else {
                                customMetaDict[run] = {};
                                customMetaDict[run][sample] = info;
                            }
                        } else if (projectsDatabase[project]["directories"].includes(info.sample.dir)) {
                            if (customMetaDict.hasOwnProperty(run)) {
                                customMetaDict[run][sample] = info;
                            } else {
                                customMetaDict[run] = {};
                                customMetaDict[run][sample] = info;
                            }
                        }
                    }
                }
            }
            samplesToSend = customMetaDict;
        }
    }

    // Emit the response after determining samplesToSend
    io.to(id).emit('meta-response', samplesToSend);
    console.log(`[${new Date().toLocaleString()}][${id}] Metadata sent`);
});

  socket.on('heatmap-taxa-presets-request', (request, callback) => {
    if (typeof callback !== 'function') return;
    const client = request && clientData[request.clientId];
    if (!client) {
      callback({ presets: null });
      return;
    }
    const project = client.project || defaultProject;
    const config = project && Object.prototype.hasOwnProperty.call(projectsDatabase, project) ?
      projectsDatabase[project] : null;
    callback({
      presets: config ? config.heatmapTaxaPresets : null,
      error: config ? config.heatmapTaxaPresetsError : null
    });
  });

  socket.on('compare-sample-groups-request', (request, callback) => {
    if (typeof callback !== 'function') return;
    const client = request && clientData[request.clientId];
    if (!client) {
      callback({ groups: [] });
      return;
    }
    const project = client.project || defaultProject;
    const config = project && Object.prototype.hasOwnProperty.call(projectsDatabase, project) ?
      projectsDatabase[project] : null;
    callback({
      groups: config ? config.sampleGroups : [],
      error: config ? config.sampleGroupsError : null
    });
  });

  function sampleFilterTrees(samples, clientId) {
    const client = clientData[clientId];
    if (!client) return [];
    const project = client.project || defaultProject;
    const config = projectsEnabled ? projectsDatabase[project] : null;
    if (projectsEnabled && !config) return [];
    const roots = [];
    for (const sample of samples) {
      if (!sample || typeof sample.runId !== 'string' || typeof sample.name !== 'string') continue;
      const metadata = sampleMetaDict[sample.runId] && sampleMetaDict[sample.runId][sample.name];
      if (!metadata) continue;
      if (config && !config.runs.includes(sample.runId) && !config.samples.includes(sample.name) &&
          !config.directories.includes(metadata.sample.dir)) continue;
      const trees = sampleTreeDict[sample.runId] && sampleTreeDict[sample.runId][sample.name];
      if (!trees) continue;
      const lca = Object.keys(trees).filter(key => /^lca_\d+(\.\d+)?$/.test(key))
        .sort((a, b) => Number(a.slice(4)) - Number(b.slice(4)))[0];
      if (lca && trees[lca] && trees[lca].tree) {
        roots.push({ runId: sample.runId, name: sample.name, tree: trees[lca].tree });
      }
    }
    return roots;
  }

  socket.on('sample-taxon-suggestions-request', (request, callback) => {
    if (typeof callback !== 'function') return;
    const query = String(request && request.query || '').trim().slice(0, 100);
    const samples = request && Array.isArray(request.samples) ? request.samples : [];
    callback({ suggestions: suggestTaxa(sampleFilterTrees(samples, request && request.clientId)
      .map(sample => sample.tree), query) });
  });

  socket.on('sample-taxon-filter-request', (request, callback) => {
    if (typeof callback !== 'function') return;
    const taxonId = String(request && request.taxonId || '').trim();
    const samples = request && Array.isArray(request.samples) ? request.samples : [];
    if (!/^\d+$/.test(taxonId)) {
      callback({ matches: [] });
      return;
    }

    const matches = [];
    for (const sample of sampleFilterTrees(samples, request && request.clientId)) {
      if (sampleHasTaxon(sample.tree, taxonId)) {
        matches.push({ runId: sample.runId, name: sample.name });
      }
    }
    callback({ matches });
  });


  socket.on('update-sample-name-request', request => {
    if (restrictedMode) {
      console.log("Refused a sample rename request: the GUI is in restricted mode.");
      return;
    }
    var newId = request.newId;
    var originalId = request.originalId;
    var sampleId = request.pathName;
    var runId = request.pathRun;

    var dir;
    var idFileContent={};
      if (sampleMetaDict[runId]) {
        dir = sampleMetaDict[runId][sampleId]["sample"]["dir"];
        var idFilePath = dir + "/" + runId + "/ids.json";

        if (fsExtra.existsSync(idFilePath)) {
          idFileContentTemp = fsExtra.readFileSync(idFilePath);
          try {
            idFileContentTemp = JSON.parse(idFileContentTemp);
            idFileContent = idFileContentTemp;

          } catch (error) {
            console.error(error);
          }
        }

        idFileContent[originalId] = newId;

        fsExtra.writeJson(idFilePath, idFileContent, (err) => {
          if (err) throw err;

        });

      }

  })

  socket.on('post-to-grassroots-request', request => {

    console.log("Posting " + request.sample + "...")
    const bodyString = request.body;
    console.log(bodyString);

    const options = {
      hostname: 'grassroots.tools',
      port: 443,
      path: '/grassroots/private_backend',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(bodyString)
        // Add any additional headers if required
      }
    };

    const req = https.request(options, (res) => {
      console.log(`Status: ${res.statusCode}`);
      console.log(`Headers: ${JSON.stringify(res.headers)}`);

      let data = '';
      res.on('data', (chunk) => {
        data += chunk;
      });

      res.on('end', () => {
        try {
          // const responseData = JSON.parse(data);
          // console.log('Response from API:', responseData);
          console.log('Response from API:', data);
        } catch (error) {
          console.error('Error parsing response:', error);
        }
      });
    });

    req.on('error', (error) => {
      console.error('Error making request:', error);
    });

    req.write(bodyString);
    req.end();


  })

  socket.on('default-server-options-request', request => {
    var id = request.clientId;
    scanMinKNOWRunDirectory();
    serverOptions.processes = engineOptionsObject.processes;
    io.to(id).emit('default-server-options-response', serverOptions);
    console.log(`[${new Date().toLocaleString()}][${id}] Default server options sent`);
  });

  socket.on('selected-dashboard-sample', sample => {
        var id = sample.clientId;
        var sampleId = sample.name;
        var runId = sample.runId;
        clientData[id].selectedDashboardSample = {
          name: sampleId,
          runId: runId
        };
        io.to(id).emit('current-dashboard-sample-response', clientData[id].selectedDashboardSample);
        io.to(id).emit('abundance-options-response', {
          page: 'dashboard',
          lcas: commonAvailableLcas([clientData[id].selectedDashboardSample])
        });
  });

  socket.on('selected-compare-samples', samples => {
      var id = samples.clientId;
      var samples = samples.data;
      clientData[id].selectedCompareSamples = samples;
      io.to(id).emit('current-compare-samples-response', clientData[id].selectedCompareSamples);
      io.to(id).emit('abundance-options-response', {
        page: 'compare',
        lcas: commonAvailableLcas(clientData[id].selectedCompareSamples)
      });
      var sampleNames = [];
      for (const sample of samples) {
        sampleNames.push(sample.name);
      }
  });

  socket.on('current-dashboard-sample-request', request => {
      var id = request.clientId;
      io.to(id).emit('current-dashboard-sample-response', clientData[id].selectedDashboardSample);
  });

  socket.on('current-compare-samples-request', request => {
      var id = request.clientId;
      io.to(id).emit('current-compare-samples-response', clientData[id].selectedCompareSamples);
  });

  socket.on('abundance-options-request', request => {
    var id = request.clientId;
    if (!clientData[id]) return;
    var samples = request.page === 'compare'
      ? clientData[id].selectedCompareSamples
      : [clientData[id].selectedDashboardSample];
    io.to(id).emit('abundance-options-response', {
      page: request.page,
      lcas: commonAvailableLcas(samples)
    });
  });

  socket.on('export-cutoff-options-request', (request, callback) => {
    if (typeof callback !== 'function') return;
    var client = request && clientData[request.clientId];
    var samples = client && client.selectedCompareSamples;
    callback({ lcas: commonAvailableTreeLcas(samples), sampleCount: samples ? samples.length : 0 });
  });


  socket.on('compare-taxa-id-request', (request, callback) => {

    function recursiveIds(node, taxIds = []) {
    if (node.name) {
        taxIds.push(node.name);
    }
    if (node.children) {
        for (let child of node.children) {
            recursiveIds(child, taxIds);
        }
    }
    return taxIds;
    }

    var id = request.clientId;
    var lca = "lca_0.0";
    var selectedCompareSamples = clientData[id].selectedCompareSamples;
    var compareTaxaData = [];
    for (var sample of selectedCompareSamples){
      if (sampleTreeDict.hasOwnProperty(sample.runId)) {
        if (sampleTreeDict[sample.runId].hasOwnProperty(sample.name)) {

          var tree = sampleTreeDict[sample.runId][sample.name][lca]["tree"];
          var taxIdArray = recursiveIds(tree);

          taxIdArray.shift();

          compareTaxaData.push({
            id: sample.name,
            runId: sample.runId,
            taxIds: taxIdArray
          });
          };
        };
      };

  const response = { data: compareTaxaData};
  callback(response);
});

  socket.on('dashboard-tree-request', request => {
    var id = request.clientId;
    var lca = request.lca;
    var selectedDashboardSample = clientData[id].selectedDashboardSample.name;
    var selectedDashboardRun = clientData[id].selectedDashboardSample.runId;

    if (sampleTreeDict.hasOwnProperty(selectedDashboardRun)) {
          if (sampleTreeDict[selectedDashboardRun].hasOwnProperty(selectedDashboardSample) &&
              sampleTreeDict[selectedDashboardRun][selectedDashboardSample].hasOwnProperty(lca)) {
            io.to(id).emit('dashboard-tree-response', {
              id: selectedDashboardSample,
              run: selectedDashboardRun,
              treeData: sampleTreeDict[selectedDashboardRun][selectedDashboardSample][lca],
              treeData2: sampleTreeDict[selectedDashboardRun][selectedDashboardSample][lca]
              });
            console.log(`[${new Date().toLocaleString()}][${id}] Dashboard tree data sent at lca: ${lca}`);
          }
        };

    });

  socket.on('dashboard-genomeSpread-request', request => {
    var id = request && request.clientId;
    if (!id || !clientData[id] || !clientData[id].selectedDashboardSample) return;
    var sampleName = clientData[id].selectedDashboardSample.name;
    var runId = clientData[id].selectedDashboardSample.runId;
    var taxid = Number(request.taxid);
    var spread = sampleGenomeSpreadDict[runId] && sampleGenomeSpreadDict[runId][sampleName];
    var entry = spread && spread.taxa && spread.taxa.hasOwnProperty(String(taxid)) ? spread.taxa[String(taxid)] : null;
    io.to(id).emit('dashboard-genomeSpread-response', {
      taxid: taxid,
      available: !!spread,
      minReads: spread ? spread.minReads : null,
      entry: entry
    });
    console.log(`[${new Date().toLocaleString()}][${id}] Dashboard genome spread sent for taxon ${taxid}`);
  });

  socket.on('dashboard-meta-request', request => {
    var id = request.clientId;

    if (!clientData[id] || !clientData[id].selectedDashboardSample || 
      !clientData[id].selectedDashboardSample.name || 
      !clientData[id].selectedDashboardSample.runId) {
      console.log(`[${new Date().toLocaleString()}][${id}] No selected dashboard sample, request ignored.`);
      return;
  }

    var selectedDashboardSampleName = clientData[id].selectedDashboardSample.name;
    var selectedDashboardSampleRunId = clientData[id].selectedDashboardSample.runId;
    io.to(id).emit('dashboard-meta-response', sampleMetaDict[selectedDashboardSampleRunId][selectedDashboardSampleName]);
    console.log(`[${new Date().toLocaleString()}][${id}] Dashboard meta data sent`);
    });

  // ---------------------------------------------------------------- narrative analysis
  socket.on('dashboard-narrative-request', request => {
    const id = request && request.clientId;
    const selected = selectedDashboardSampleOf(id);
    if (!selected) return;
    const runId = selected.runId, sampleId = selected.name;
    const meta = sampleMetaDict[runId] && sampleMetaDict[runId][sampleId];
    const key = narrativeKey(runId, sampleId);
    io.to(id).emit('dashboard-narrative-response', {
      id: sampleId,
      runId: runId,
      narrative: (narrativeDict[runId] && narrativeDict[runId][sampleId]) || null,
      generating: narrativeJobs.isBusy(key),
      progress: narrativeJobs.lastProgress(key),
      canGenerate: !restrictedMode,
      configured: !restrictedMode && llmSettings.isConfigured(),
      current: meta && meta.sample ? {
        readsAnalysed: meta.sample.readsAnalysed,
        martiStatus: meta.sample.martiStatus
      } : null
    });
  });

  socket.on('narrative-generate-request', request => {
    const id = request && request.clientId;
    const selected = selectedDashboardSampleOf(id);
    if (!selected) return;
    const runId = selected.runId, sampleId = selected.name;
    const fail = message => io.to(id).emit('narrative-error', { id: sampleId, runId: runId, message: message });
    if (restrictedMode) {
      fail('Narrative analysis cannot be generated in restricted mode.');
      return;
    }
    if (!llmSettings.isConfigured()) {
      fail('No AI model is set up yet. Open Options (the gear icon) to choose one.');
      return;
    }
    const meta = sampleMetaDict[runId] && sampleMetaDict[runId][sampleId];
    if (!meta || !meta.sample || !meta.sample.jsonDir) {
      fail('This sample\'s folder could not be found.');
      return;
    }
    const outcome = narrativeJobs.start(narrativeKey(runId, sampleId), meta.sample.jsonDir, llmSettings.get());
    if (!outcome.started) fail(outcome.reason);
    console.log(`[${new Date().toLocaleString()}][${id}] Narrative analysis requested for ${runId}/${sampleId}`);
  });

  socket.on('chat-status-request', request => {
    const id = request && request.clientId;
    if (!id) return;
    const page = chatPage(request.page);
    const entry = clientData[id];
    io.to(id).emit('chat-status-response', Object.assign(chatStatus(), {
      busy: chatJobs.isBusy(id),
      page: page,
      scope: projectsEnabled ? ((entry && entry.project) || defaultProject || '') : '',
      samples: chatStatus().enabled ? chatSamplesOf(id, page).map(s => ({ runId: s.runId, name: s.name })) : []
    }));
  });

  socket.on('chat-ask', request => {
    const id = request && request.clientId;
    if (!id) return;
    const requestId = typeof request.requestId === 'string' ? request.requestId.slice(0, 64) : '';
    const fail = message => io.to(id).emit('chat-error', { requestId: requestId, message: message });
    if (!chatAllowed) {
      fail('The AI chat is not available in restricted mode.');
      return;
    }
    if (!llmSettings.isConfigured()) {
      fail(restrictedMode ? 'No AI model has been set up on this server.'
        : 'No AI model is set up yet. Open Options (the gear icon) to choose one.');
      return;
    }
    const page = chatPage(request.page);
    const selectedDirs = page === 'samples' ? chatSamplesOf(id, 'compare').map(s => s.dir) : [];
    const built = buildChatContext(request, chatSamplesOf(id, page), selectedDirs, samplesListedFor(id));
    if (!built.ok) {
      fail(built.message);
      return;
    }
    const outcome = chatJobs.ask(id, requestId, built.context, llmSettings.get());
    if (!outcome.started) fail(outcome.reason);
    else console.log(`[${new Date().toLocaleString()}][${id}] AI chat question on the ${page} page (${built.context.samples.length} samples)`);
  });

  socket.on('chat-cancel', request => {
    const id = request && request.clientId;
    if (id) chatJobs.cancel(id);
  });

  socket.on('llm-settings-request', request => {
    const id = request && request.clientId;
    if (!id) return;
    io.to(id).emit('llm-settings-response', restrictedMode ? { available: false }
      : Object.assign({ available: true }, llmSettings.publicView()));
  });

  socket.on('llm-settings-save', request => {
    const id = request && request.clientId;
    if (!id) return;
    if (restrictedMode) {
      io.to(id).emit('llm-settings-response', { available: false, error: 'Settings cannot be changed in restricted mode.' });
      return;
    }
    try {
      const view = llmSettings.save(request.settings);
      io.to(id).emit('llm-settings-response', Object.assign({ available: true, saved: true }, view));
      io.sockets.emit('chat-status-changed');
      console.log(`[${new Date().toLocaleString()}][${id}] AI model settings updated (${view.provider}, ${view.model})`);
    } catch (err) {
      io.to(id).emit('llm-settings-response', Object.assign({ available: true, error: err.message }, llmSettings.publicView()));
    }
  });

  socket.on('llm-settings-test', async request => {
    const id = request && request.clientId;
    if (!id) return;
    if (restrictedMode) {
      io.to(id).emit('llm-settings-test-response', { ok: false, message: 'Not available in restricted mode.' });
      return;
    }
    if (!llmSettings.isConfigured()) {
      io.to(id).emit('llm-settings-test-response', { ok: false, message: 'Save a provider, model and key (or URL) first.' });
      return;
    }
    const result = await narrativeJobs.check(llmSettings.get());
    io.to(id).emit('llm-settings-test-response', result);
  });

  socket.on('dashboard-alerts-request', request => {
    var id = request.clientId;

    if (!clientData[id] || !clientData[id].selectedDashboardSample || 
      !clientData[id].selectedDashboardSample.name || 
      !clientData[id].selectedDashboardSample.runId) {
      console.log(`[${new Date().toLocaleString()}][${id}] No selected dashboard sample, request ignored.`);
      return;
  }

    var selectedDashboardSampleName = clientData[id].selectedDashboardSample.name;
    var selectedDashboardSampleRunId = clientData[id].selectedDashboardSample.runId;

    // Check if alerts exist for the selected sample
    var alerts = alertsDict[selectedDashboardSampleRunId]?.[selectedDashboardSampleName].content.alerts || [];

    // Send response to the dashboard
    io.to(id).emit('dashboard-alerts-response', { alerts: alerts });

    console.log(`[${new Date().toLocaleString()}][${id}] Dashboard alerts data sent`);
    }
  );


socket.on('compare-tree-request', request => {
  var id = request.clientId;
  var lca = request.lca;
  var selectedCompareSamples = clientData[id].selectedCompareSamples;
  compareTreeData = [];
  for (var sample of selectedCompareSamples){
    if (sampleTreeDict.hasOwnProperty(sample.runId)) {
      if (sampleTreeDict[sample.runId].hasOwnProperty(sample.name) &&
          sampleTreeDict[sample.runId][sample.name].hasOwnProperty(lca)) {
        compareTreeData.push({
          id: sample.name,
          runId: sample.runId,
          tree: sampleTreeDict[sample.runId][sample.name][lca]
        });
        };
      };
    };
  io.to(id).emit('compare-tree-response', compareTreeData, { lca: lca });
  console.log(`[${new Date().toLocaleString()}][${id}] Compare tree data sent at lca: ${lca}`);
  });

  socket.on('compare-ordination-request', (request, callback) => {
    if (typeof callback !== 'function') return;
    const client = request && clientData[request.clientId];
    if (!client || !Array.isArray(client.selectedCompareSamples)) {
      callback({ error: 'Selected samples are unavailable.' });
      return;
    }
    const lca = request.lca;
    if (typeof lca !== 'string' || !/^lca_\d+(\.\d+)?$/.test(lca)) {
      callback({ error: 'Choose a valid LCA cutoff.' });
      return;
    }
    const samples = client.selectedCompareSamples.map(sample => {
      const runTrees = sampleTreeDict[sample.runId];
      const sampleTrees = runTrees && runTrees[sample.name];
      const selectedTree = sampleTrees && sampleTrees[lca];
      return {
        name: sample.name, runId: sample.runId,
        tree: selectedTree && selectedTree.tree
      };
    });
    try {
      callback({ data: calculateOrdination(samples, request) });
    } catch (error) {
      callback({ error: error.message });
    }
  });

  socket.on('compare-dendrogram-request', (request, callback) => {
    if (typeof callback !== 'function') return;
    const client = request && clientData[request.clientId];
    if (!client || !Array.isArray(client.selectedCompareSamples)) {
      callback({ error: 'Selected samples are unavailable.' });
      return;
    }
    const lca = request.lca;
    if (typeof lca !== 'string' || !/^lca_\d+(\.\d+)?$/.test(lca)) {
      callback({ error: 'Choose a valid LCA cutoff.' });
      return;
    }
    const samples = client.selectedCompareSamples.map(sample => {
      const runTrees = sampleTreeDict[sample.runId];
      const sampleTrees = runTrees && runTrees[sample.name];
      const selectedTree = sampleTrees && sampleTrees[lca];
      return { name: sample.name, runId: sample.runId, tree: selectedTree && selectedTree.tree };
    });
    try {
      callback({ data: calculateDendrogram(samples, request) });
    } catch (error) {
      callback({ error: error.message });
    }
  });

  socket.on('compare-distance-matrix-request', (request, callback) => {
    if (typeof callback !== 'function') return;
    const client = request && clientData[request.clientId];
    if (!client || !Array.isArray(client.selectedCompareSamples)) {
      callback({ error: 'Selected samples are unavailable.' });
      return;
    }
    const lca = request.lca;
    if (typeof lca !== 'string' || !/^lca_\d+(\.\d+)?$/.test(lca)) {
      callback({ error: 'Choose a valid LCA cutoff.' });
      return;
    }
    const samples = client.selectedCompareSamples.map(sample => {
      const runTrees = sampleTreeDict[sample.runId];
      const sampleTrees = runTrees && runTrees[sample.name];
      const selectedTree = sampleTrees && sampleTrees[lca];
      return { name: sample.name, runId: sample.runId, tree: selectedTree && selectedTree.tree };
    });
    try {
      callback({ data: calculateDistanceMatrix(samples, request) });
    } catch (error) {
      callback({ error: error.message });
    }
  });

  socket.on('compare-accumulation-request', request => {
    var id = request.clientId;
    var rank = request.rank;
    var lca = request.lca;

    var compareAccumulationData = [];
    var selectedCompareSamples = clientData[id].selectedCompareSamples;

    for (var sample of selectedCompareSamples){
      if (sampleAccumulationDict.hasOwnProperty(sample.runId)) {
        if (sampleAccumulationDict[sample.runId].hasOwnProperty(sample.name) &&
            sampleAccumulationDict[sample.runId][sample.name].hasOwnProperty(lca) &&
            sampleAccumulationDict[sample.runId][sample.name][lca].hasOwnProperty(rank)) {
          compareAccumulationData.push({
            id: sample.name,
            runId: sample.runId,
            data: sampleAccumulationDict[sample.runId][sample.name][lca][rank]
          });
        }
      }
    };


    if (compareAccumulationData.length != 0) {
      io.to(id).emit('compare-accumulation-response', compareAccumulationData);
      console.log(`[${new Date().toLocaleString()}][${id}] Compare accumulation data sent`);
    };

    });

    socket.on('compare-amr-request', request => {
      var id = request.clientId;
      var selectedCompareSamples = clientData[id].selectedCompareSamples;
      var compareAmrData = [];
      for (var sample of selectedCompareSamples){
        if (sampleAmrDict.hasOwnProperty(sample.runId)) {
          if (sampleAmrDict[sample.runId].hasOwnProperty(sample.name)) {
            compareAmrData.push({
              id: sample.name,
              runId: sample.runId,
              data: sampleAmrDict[sample.runId][sample.name]
            });
            };
          };
        };
      io.to(id).emit('compare-amr-response', compareAmrData);
      console.log(`[${new Date().toLocaleString()}][${id}] Compare amr data sent`);
      });

    socket.on('dashboard-accumulationChart-request', request => {
      var id = request.clientId;
      var rank = request.rank;
      var lca = request.lca;

      var selectedDashboardSample = clientData[id].selectedDashboardSample.name;
      var selectedDashboardRun = clientData[id].selectedDashboardSample.runId;
      var accumulation = sampleAccumulationDict[selectedDashboardRun] &&
        sampleAccumulationDict[selectedDashboardRun][selectedDashboardSample] &&
        sampleAccumulationDict[selectedDashboardRun][selectedDashboardSample][lca];
      var rankData = accumulation && accumulation[rank];
      var response = rankData ? [{
        id: selectedDashboardSample,
        runId: selectedDashboardRun,
        data: rankData
      }] : [];
      io.to(id).emit('dashboard-accumulationChart-response', response, { rank: rank, lca: lca });
      console.log(`[${new Date().toLocaleString()}][${id}] Dashboard accumulation data sent`);

      });

      socket.on('dashboard-dashboardAmrTable-request', request => {
        var uuid = request.clientId;

        var selectedDashboardSample = clientData[uuid].selectedDashboardSample.name;
        var selectedDashboardRun = clientData[uuid].selectedDashboardSample.runId;

        if (sampleAmrDict.hasOwnProperty(selectedDashboardRun)) {
              if (sampleAmrDict[selectedDashboardRun].hasOwnProperty(selectedDashboardSample)) {
                io.to(uuid).emit('dashboard-dashboardAmrTable-response', sampleAmrDict[selectedDashboardRun][selectedDashboardSample]);
                console.log(`[${new Date().toLocaleString()}][${uuid}] Dashboard amr data sent`);
              }
            };

        });



        socket.on('disconnect', () => {
          clientCount = socket.client.conn.server.clientsCount; 
          let guiVersionAndClientCount = {clientCount, martiGuiVersion};
          console.log(`[${new Date().toLocaleString()}] Connection removed - users connected: ${clientCount}`);
          io.sockets.emit('current-client-count', guiVersionAndClientCount);
        });

        socket.on('disconnecting', () => {
          const rooms = Object.keys(socket.rooms);
          var property = rooms[1];
          console.log(`[${new Date().toLocaleString()}] Client disconnecting: ${property}`);
          if (property) chatJobs.cancel(property);

        });



});
