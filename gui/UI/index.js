#!/usr/bin/env node
var express = require('express');
var app = express();
const { v4: uuidv4 } = require('uuid');
const fsExtra = require('fs-extra');
const homedir = require('os').homedir();
const https = require('https');
const path = require('path');
const { createHash } = require('crypto');
const { configureAccounts } = require('./services/accountRoutes');
const { sampleHasTaxon, suggestTaxa } = require('./services/taxonFilter');
const { normalizeHeatmapTaxaPresets } = require('./services/heatmapTaxaPresets');
const { normalizeProjectSampleGroups } = require('./services/projectSampleGroups');
const {
  addProjectToFile, canonicalProjectPath, changeProjectInFiles, projectDefinitions,
  projectForRoute, projectSelectors, validateProjectDefinition
} = require('./services/projectFiles');
const { loadWatchedFolders, saveWatchedFolders, resolveWatchedFolder, browseWatchedFolders } = require('./services/watchedFolders');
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
  console.log('Restricted mode is ON: renaming samples, managing watched folders, changing AI settings and generating narratives are disabled.');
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
--accounts              Require local MARTi accounts.
--accounts-db <path>    SQLite accounts file (default: ~/.marti/accounts.sqlite).
--auth-origin <origin>  Public HTTPS origin for accounts, or a localhost HTTP origin for testing.
--bind <address>        Address to listen on (accounts default to 127.0.0.1).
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
            if (fields.length > 1) serverOptions[fields[0]] = fields.slice(1).join(':').trim();
          }
        };
      }
  });
  if( serverOptions["MinKNOWRunDirectory"] == "" ||
      serverOptions["MARTiSampleDirectory"].length < 1 ||
      serverOptions["TaxonomyDir"] == "") {
    console.log("Warning: Could not find all fields in " + engineOptionsPath + ".");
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

 


let accountAccess;
const accountsEnabled = process.argv.includes('--accounts') ||
  String(serverOptions.AccountsEnabled).toLowerCase() === 'true';
const bindAddress = argv.bind || serverOptions.BindAddress || (accountsEnabled ? '127.0.0.1' : '0.0.0.0');
const io = require('socket.io')(http, {
  allowRequest(req, done) {
    if (!accountAccess) return done(null, true);
    const sameOrigin = !req.headers.origin || accountAccess.validOrigin(req);
    return done(null, sameOrigin && Boolean(accountAccess.session(req)));
  }
});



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

if (accountsEnabled) {
  const accountFile = path.resolve(argv['accounts-db'] || serverOptions.AccountsDatabase || path.join(homedir, '.marti', 'accounts.sqlite'));
  const origin = argv['auth-origin'] || serverOptions.AccountsOrigin || '';
  try {
    const publicDirectory = fsExtra.realpathSync(path.join(__dirname, 'public'));
    const databasePath = fsExtra.realpathSync(accountFile);
    if (databasePath.startsWith(publicDirectory + path.sep)) throw new Error('Move the accounts database outside the public folder.');
    if (!['localhost', '127.0.0.1', '::1'].includes(bindAddress) && serverOptions["https"].toLowerCase() !== 'true') {
      throw new Error('Use HTTPS when the accounts server listens outside localhost.');
    }
    accountAccess = configureAccounts(app, accountFile, origin,
      () => Object.entries(projectsDatabase).map(([id, project]) => ({ id, name: project.name })),
      disconnectInvalidSessions);
  } catch (error) {
    console.error('Could not start MARTi accounts:', error.message);
    process.exit(1);
  }
  io.use((socket, next) => {
    socket.data.accountToken = accountAccess.getToken(socket.request);
    if (!accountAccess.session(socket.request)) return next(new Error('Sign in to MARTi.'));
    next();
  });
  setInterval(disconnectInvalidSessions, 1000).unref();
}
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

    notifySampleChange('meta-update-available', runId, "");
  }

    delete sampleNamesDict[runId];

});

function metaDataUpdate(meta) {

var data = meta.content;
var sampleId = meta.id;
var runId = meta.runId;

if (!data.sample.hasOwnProperty("runId")) {
  data.sample.runId = data.sample.pathRunName;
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

  notifySampleChange('meta-update-available', runId, sampleId);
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

  notifySampleChange('meta-update-available', runId, "");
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
    .filter(([uuid, entry]) => (!accountAccess || userCanReadSample(accountAccess.accounts.session(entry.accountToken),
      sampleMetaDict[runId]?.[sampleId]?.sample, sampleId)) && entry.selectedDashboardSample &&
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

// A result can belong to several projects. Membership does not change its storage key.
function projectContains(config, sample, name) {
  return !config || config.runs.includes(sample.pathRunName) || config.samples.includes(name) ||
    config.results.has(sample.resultDirectory) ||
    config.directories.some(dir => typeof dir === 'string' && path.resolve(dir) === path.resolve(sample.dir));
}

function resultProjects(sample, name) {
  return projectsEnabled ? Object.keys(projectsDatabase).filter(project =>
    projectContains(projectsDatabase[project], sample, name)) : [];
}

function projectMemberships(user) {
  return accountAccess && !user?.admin
    ? (user ? accountAccess.accounts.projects(user.id) : new Set())
    : null;
}

function userCanReadSample(user, sample, name, memberships = projectMemberships(user)) {
  if (!memberships) return true;
  return Boolean(sample && [...memberships].some(id =>
    projectsDatabase[id] && projectContains(projectsDatabase[id], sample, name)));
}

function disconnectInvalidSessions() {
  if (!accountAccess) return;
  for (const socket of io.sockets.sockets.values()) {
    if (!accountAccess.accounts.session(socket.data.accountToken)) socket.disconnect(true);
  }
}

function notifySampleChange(event, runId, name, removedSample) {
  const data = { runId, sampleId: name };
  if (!accountAccess) {
    if (event === 'sample-taxon-filter-data-updated') return io.sockets.emit(event);
    return io.sockets.emit(event, data);
  }
  const candidates = name
    ? [[name, removedSample || sampleMetaDict[runId]?.[name]?.sample]]
    : Object.entries(sampleMetaDict[runId] || {}).map(([id, meta]) => [id, meta.sample]);
  for (const [id, client] of Object.entries(clientData)) {
    const user = accountAccess.accounts.session(client.accountToken);
    if (!user) continue;
    const memberships = projectMemberships(user);
    if (candidates.some(([sampleName, sample]) => sample && userCanReadSample(user, sample, sampleName, memberships))) {
      io.to(id).emit(event, data);
    }
  }
}

function notifyProjectChange(data) {
  if (!accountAccess) return;
  for (const [id, client] of Object.entries(clientData)) {
    const user = accountAccess.accounts.session(client.accountToken);
    if (user?.admin || (user && projectMemberships(user).has(data.project))) io.to(id).emit('projects-updated', data);
  }
}

function samplesListedFor(clientId) {
  const project = clientData[clientId]?.project || (restrictedMode ? '' : defaultProject);
  const config = projectsEnabled ? projectsDatabase[project] : null;
  const user = clientData[clientId]?.user;
  const memberships = projectMemberships(user);
  if ((projectsEnabled && !config) || (memberships && !memberships.has(project))) return [];
  return Object.entries(sampleMetaDict).flatMap(([runId, samples]) =>
    Object.entries(samples).filter(([name, meta]) => projectContains(config, meta.sample, name))
      .map(([name]) => ({ runId, name })));
}

function comparisonSamples(client, selection) {
  const validated = [];
  const metadata = [];
  const seen = new Set();
  const memberships = projectMemberships(client.user);
  const runNameCounts = new Map();
  for (const samples of Object.values(sampleMetaDict)) {
    const runName = Object.values(samples)[0]?.sample.pathRunName;
    if (runName) runNameCounts.set(runName, (runNameCounts.get(runName) || 0) + 1);
  }
  for (const item of Array.isArray(selection) ? selection : []) {
    if (!item || typeof item.runId !== 'string' || typeof item.name !== 'string') continue;
    const sample = sampleMetaDict[item.runId]?.[item.name]?.sample;
    if (!sample) continue;
    const key = JSON.stringify([item.runId, item.name]);
    if (seen.has(key)) continue;
    const config = projectsDatabase[client.project];
    let projects = !accountAccess && restrictedMode
      ? (config && projectContains(config, sample, item.name) ? [client.project] : [])
      : resultProjects(sample, item.name);
    if (memberships) projects = projects.filter(id => memberships.has(id));
    if ((projectsEnabled || memberships) && !projects.length) continue;
    const project = projects.includes(item.project) ? item.project :
      projects.includes(client.project) ? client.project : projects[0] || '';
    seen.add(key);
    validated.push({ runId: item.runId, name: item.name, project });
    metadata.push({ ...sample, displayRunId: sample.runId, runId: item.runId, project, projects,
      projectName: projectsDatabase[project]?.name || '',
      projectNames: projects.map(id => projectsDatabase[id].name),
      legacyRunAmbiguous: memberships ? true : runNameCounts.get(sample.pathRunName) > 1 });
  }
  return { selection: validated, metadata };
}

function sendComparison(id) {
  const client = clientData[id];
  if (!client) return;
  const result = comparisonSamples(client, client.selectedCompareSamples);
  client.selectedCompareSamples = result.selection;
  io.to(id).emit('current-compare-samples-response', result.selection, result.metadata, client.comparisonRevision || 0);
}

function comparisonProjects(client) {
  return Array.from(new Set(client.selectedCompareSamples.map(sample => sample.project).filter(Boolean)));
}

const projectIcons = {
  folder: 'Folder',
  leaf: 'Leaf',
  tint: 'Water droplet',
  building: 'Building',
  flask: 'Flask',
  microscope: 'Microscope',
  dna: 'DNA',
  wind: 'Wind',
  paw: 'Paw'
};

function isProjectIcon(name) {
  return typeof name === 'string' && Object.hasOwn(projectIcons, name);
}

function projectIconName(definition) {
  const icon = definition?.icon;
  return icon?.type === 'symbol' && isProjectIcon(icon.name) ? icon.name : 'folder';
}

function listProjects(visibleProject, memberships) {
  const entries = Object.entries(projectsDatabase).filter(([id]) =>
    (!memberships || memberships.has(id)) && (visibleProject === undefined || id === visibleProject));
  const summaries = new Map(entries.map(([id, config]) =>
    [id, { id, name: config.name, description: config.description, icon: projectIconName(config.definition),
      samples: 0, latestAnalysis: null }]));
  for (const samples of Object.values(sampleMetaDict)) {
    for (const [name, meta] of Object.entries(samples)) {
      for (const [id, summary] of summaries) {
        if (!projectContains(projectsDatabase[id], meta.sample, name)) continue;
        summary.samples++;
        const timestamp = Date.parse(meta.sample.analysisDate);
        if (Number.isFinite(timestamp) && (summary.latestAnalysis === null || timestamp > summary.latestAnalysis)) {
          summary.latestAnalysis = timestamp;
        }
      }
    }
  }
  return Array.from(summaries.values());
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


function findSampleByUuid(uuid, user) {
  const memberships = projectMemberships(user);
  let selected = null;
  for (const [runId, samples] of Object.entries(sampleMetaDict)) {
    for (const [name, { sample }] of Object.entries(samples)) {
      if (sample?.uuid !== uuid || !userCanReadSample(user, sample, name, memberships)) continue;
      if (!accountAccess) return { runId, name };
      if (selected) return null;
      selected = { runId, name };
    }
  }
  return selected;
}

function handleSampleUrl(clientId, uuid) {
  const client = clientData[clientId];
  const selected = findSampleByUuid(uuid, client.user);
  if (selected) client.selectedDashboardSample = selected;
  else io.to(clientId).emit('sample-not-found-url-switch', { status: 'error', message: 'Sample not found', sampleId: uuid });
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
  const removedSample = sampleMetaDict[runId]?.[sampleId]?.sample;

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

  for (const cache of [sampleMetadataDict, alertsDict, narrativeDict]) {
    if (cache[runId]) delete cache[runId][sampleId];
  }
  if (sampleMetaDict[runId] && !Object.keys(sampleMetaDict[runId]).length) {
    delete sampleMetaDict[runId];
    delete sampleNamesDict[runId];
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

  notifySampleChange('sample-removed', runId, sampleId, removedSample);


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

      notifySampleChange('meta-update-available', runId, sampleId);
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

  notifySampleChange('sample-taxon-filter-data-updated', tree.runName, tree.id);


});

observer.on('tree-file-updated', tree => {
  if (!sampleTreeDict[tree.runName]) {
    sampleTreeDict[tree.runName] = {};
  }
  if (!sampleTreeDict[tree.runName][tree.id]) {
    sampleTreeDict[tree.runName][tree.id] = {};
  }

  sampleTreeDict[tree.runName][tree.id][tree.lca]=tree.content;

  notifySampleChange('sample-taxon-filter-data-updated', tree.runName, tree.id);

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
var projectsDatabase = Object.create(null);
var defaultProject;
var hasDefaultProject;
const projectDefaultSources = new Map();
const ambiguousProjectNames = new Set();
const sampleWatchDirectories = new Map();
const startupDirectories = serverOptions.MARTiSampleDirectory.map(directory => directory.trim()).filter(Boolean);
const guiSettingsDirectory = path.join(homedir, '.marti');
const watchedFoldersFile = path.join(guiSettingsDirectory, 'watched_folders.json');
const projectFileDirectory = startupDirectories.length ? canonicalProjectPath(startupDirectories[0])
  : restrictedMode ? null : guiSettingsDirectory;
const startupFolderSource = argv.marti ? 'Command line' : 'Server settings';
const guiFolderSource = 'Added in MARTi';
let watchedFoldersLoadError = null;

function registerSampleWatchDirectory(directory, source) {
  const key = canonicalProjectPath(directory);
  let folder = sampleWatchDirectories.get(key);
  if (!folder) {
    folder = { directory: path.resolve(directory), sources: new Set() };
    sampleWatchDirectories.set(key, folder);
  }
  folder.sources.add(source);
  return folder;
}

function watchedFolderList() {
  return Array.from(sampleWatchDirectories, ([key, folder]) => {
    let available = false;
    try { available = fsExtra.statSync(folder.directory).isDirectory(); } catch (_) { /* May be offline. */ }
    return { key, directory: folder.directory, sources: Array.from(folder.sources), available,
      removable: folder.sources.has(guiFolderSource) };
  });
}

function persistGuiWatchDirectories(keys) {
  if (watchedFoldersLoadError) throw new Error(watchedFoldersLoadError);
  try {
    saveWatchedFolders(watchedFoldersFile, keys);
  } catch (error) {
    console.error('Could not save watched folders:', error.message);
    throw new Error('MARTi could not save the watched folders. Check that the server can write its settings.');
  }
}

function guiWatchDirectoryKeys() {
  return Array.from(sampleWatchDirectories).filter(([, folder]) => folder.sources.has(guiFolderSource)).map(([key]) => key);
}

function registerProjectWatchDirectories(directories, configDirectory, project) {
  if (directories === undefined) return;
  if (!Array.isArray(directories)) {
    console.warn(`Ignoring watchDirectories for project ${project}: expected a list of directory paths.`);
    return;
  }
  for (const directory of directories) {
    if (typeof directory !== 'string' || !directory.trim()) {
      console.warn(`Ignoring an invalid watchDirectories entry for project ${project}.`);
      continue;
    }
    const resolved = path.resolve(configDirectory, directory);
    try {
      if (!fsExtra.statSync(resolved).isDirectory()) throw new Error('Not a directory');
      registerSampleWatchDirectory(resolved, 'Project settings');
    } catch (_) {
      console.warn(`Cannot watch ${resolved} for project ${project}: directory is unavailable.`);
    }
  }
}

startupDirectories.forEach(directory => registerSampleWatchDirectory(directory, startupFolderSource));
if (!restrictedMode) {
  try {
    for (const directory of loadWatchedFolders(watchedFoldersFile)) {
      registerSampleWatchDirectory(directory, guiFolderSource);
    }
  } catch (error) {
    watchedFoldersLoadError = 'MARTi could not read its saved watched folders. Check the server settings before making changes.';
    console.error(watchedFoldersLoadError, error.message);
  }
}
const projectDirectoriesAtStartup = startupDirectories.length ? startupDirectories : projectFileDirectory ? [projectFileDirectory] : [];
let projectConfigurationPresent = false;
for (const dir of new Set(projectDirectoriesAtStartup.map(canonicalProjectPath))) {
  const file = path.join(dir, 'projects.json');
  try {
    const contents = fsExtra.readJsonSync(file);
    projectConfigurationPresent = true;
    const definitions = projectDefinitions(contents);
    if (Object.hasOwn(contents, 'defaultProject')) projectDefaultSources.set(dir, contents.defaultProject);
    for (const [id, definition] of Object.entries(definitions)) {
      try {
        const modern = contents.schemaVersion === 2;
        validateProjectDefinition(id, definition, modern);
        if (projectsDatabase[id] && projectsDatabase[id].source !== dir) {
          ambiguousProjectNames.add(id);
          console.error(`Duplicate project ID ${id} in ${file}.`);
          continue;
        }
        const selectors = projectSelectors(definition);
        const rules = key => Array.isArray(selectors[key]) ? selectors[key] : [];
        const project = {
          source: dir, definition, modern,
          name: typeof definition.name === 'string' && definition.name.trim()
            ? definition.name.trim() : (/^[0-9a-f-]{36}$/i.test(id) ? 'Shared project' : id),
          description: typeof definition.description === 'string' ? definition.description : '',
          directories: rules('directories').map(directory => modern && typeof directory === 'string'
            ? path.resolve(dir, directory) : directory),
          runs: rules('runs'),
          samples: rules('samples'),
          results: new Set(rules('results').filter(directory => typeof directory === 'string' && directory.trim())
            .map(directory => canonicalProjectPath(path.resolve(dir, directory)))),
          heatmapTaxaPresets: null,
          sampleGroups: []
        };
        if (Object.hasOwn(definition, 'heatmapTaxaPresets')) {
          try { project.heatmapTaxaPresets = normalizeHeatmapTaxaPresets(definition.heatmapTaxaPresets); }
          catch (error) {
            project.heatmapTaxaPresets = [];
            project.heatmapTaxaPresetsError = error.message;
            console.error(`Invalid heatmap presets for project ${id} in ${file}: ${error.message}`);
          }
        }
        if (Object.hasOwn(definition, 'sampleGroups')) {
          try { project.sampleGroups = normalizeProjectSampleGroups(definition.sampleGroups); }
          catch (error) {
            project.sampleGroupsError = error.message;
            console.error(`Invalid sample groups for project ${id} in ${file}: ${error.message}`);
          }
        }
        projectsDatabase[id] = project;
        registerProjectWatchDirectories(definition.watchDirectories, dir, id);
      } catch (error) {
        console.error(`Invalid project ${id} in ${file}: ${error.message}`);
      }
    }
  } catch (error) {
    if (error.code !== 'ENOENT') {
      projectConfigurationPresent = true;
      console.error(`Could not load ${file}: ${error.message}`);
    }
  }
}
const projectsByToken = new Map();
for (const [id, project] of Object.entries(projectsDatabase)) {
  const token = project.definition.sharing?.token;
  if (!token) continue;
  const other = projectsByToken.get(token);
  if (other || Object.hasOwn(projectsDatabase, token)) {
    console.error(`Sharing token for project ${id} in ${project.source} conflicts with project ${other || token}.`);
  }
  projectsByToken.set(token, id);
}
for (const [source, id] of projectDefaultSources) {
  if (typeof id !== 'string' || !Object.hasOwn(projectsDatabase, id)) {
    console.error(`Unknown defaultProject in ${path.join(source, 'projects.json')}.`);
  }
}
for (const folder of sampleWatchDirectories.values()) {
  try { observer.watchFolder(folder.directory); }
  catch (error) { console.error(`Could not watch ${folder.directory}:`, error.message); }
}


function refreshProjectDefaults() {
  const names = Object.keys(projectsDatabase);
  const configuredDefault = Array.from(projectDefaultSources.values()).pop();
  projectsEnabled = names.length > 0 || (restrictedMode && projectConfigurationPresent);
  hasDefaultProject = typeof configuredDefault === 'string' && Boolean(projectsDatabase[configuredDefault]);
  defaultProject = hasDefaultProject ? configuredDefault : names[0];
}

refreshProjectDefaults();

function projectUsesResultList(project) {
  return Array.isArray(projectSelectors(project.definition).results) && !project.runs.length && !project.directories.length && !project.samples.length;
}

function loadedProjectResults(selection) {
  if (!Array.isArray(selection)) throw new Error('Select samples for this project.');
  return new Set(selection.map(sample => {
    const directory = sample && typeof sample.runId === 'string' && typeof sample.name === 'string' &&
      sampleMetaDict[sample.runId]?.[sample.name]?.sample?.resultDirectory;
    if (!directory) throw new Error('A selected sample is no longer loaded. Reopen the form and select it again.');
    return directory;
  }));
}

function projectDetailsFromRequest(request) {
  const name = typeof request.name === 'string' ? request.name.trim() : '';
  const description = typeof request.description === 'string' ? request.description.trim() : '';
  if (!name || name.length > 100) throw new Error('Enter a project name of up to 100 characters.');
  if (description.length > 500) throw new Error('Use a description of up to 500 characters.');
  const sharingAction = request.sharingAction ?? 'keep';
  if (!['keep', 'generate', 'remove'].includes(sharingAction)) throw new Error('Choose a valid sharing option.');
  return { name, description, sharingAction };
}

function updateProjectSharing(definition, action) {
  if (action === 'generate') definition.sharing = { ...definition.sharing, token: uuidv4() };
  if (action === 'remove') {
    definition.sharing = { ...definition.sharing };
    delete definition.sharing.token;
  }
}

function projectSharePath(id, project) {
  const token = project.definition.sharing?.token;
  if (token) return '/project/' + encodeURIComponent(token);
  if (!project.modern && !Object.hasOwn(project.definition, 'sharing')) return '/project/' + encodeURIComponent(id);
  return '';
}

function projectRevision(project) {
  return createHash('sha256').update(JSON.stringify(project.definition)).digest('hex');
}

function projectForManagement(name, revision) {
  if (typeof name !== 'string' || !projectsDatabase[name]) throw new Error('This project is no longer available.');
  if (ambiguousProjectNames.has(name)) throw new Error('This project is defined in more than one projects.json file. Resolve the duplicate definitions before editing it.');
  const project = projectsDatabase[name];
  if (revision !== undefined && revision !== projectRevision(project)) {
    throw new Error('This project has changed. Reopen Manage to see the current settings.');
  }
  return project;
}

function publishProjectChange(previous, project) {
  if (previous && previous !== project) {
    for (const [source, name] of projectDefaultSources) {
      if (name !== previous) continue;
      if (project) projectDefaultSources.set(source, project);
      else projectDefaultSources.delete(source);
    }
  }
  refreshProjectDefaults();
  if (previous && previous !== project) {
    for (const client of Object.values(clientData)) {
      if (client.project === previous) client.project = project || '';
      for (const sample of client.selectedCompareSamples) {
        if (sample.project === previous) sample.project = project || '';
      }
    }
  }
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

function compareAvailableLcas(samples) {
  const sharedWithAccumulation = commonAvailableLcas(samples);
  return sharedWithAccumulation.length ? sharedWithAccumulation : commonAvailableTreeLcas(samples);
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


http.listen(selectedPort, bindAddress, function(){
  console.log(`[${new Date().toLocaleString()}] listening on port ${selectedPort}`);
});



app.get('/:runId/:sampleId/:lca/csv', function (req, res) {
  var run = req.params.runId;
  var name = req.params.sampleId;
  var lca = req.params.lca;
  let sample = sampleMetaDict[run]?.[name]?.sample;
  if (!sample) {
    const matches = Object.values(sampleMetaDict).map(samples => samples[name]?.sample)
      .filter(entry => entry?.pathRunName === run && userCanReadSample(req.martiUser, entry, name));
    if (matches.length === 1) sample = matches[0];
  }
  if (!sample || !userCanReadSample(req.martiUser, sample, name) || !/^\d+(?:\.\d+)?$/.test(lca)) return res.sendStatus(404);
  res.download(path.join(sample.jsonDir, 'assignments_ms' + lca + '.csv'));
})

app.get('/project/:project', function (req, res) {
  res.set('Referrer-Policy', 'no-referrer');
  if (accountAccess) {
    const project = projectForRoute(projectsDatabase, req.params.project, false);
    const memberships = projectMemberships(req.martiUser);
    if (!project || (memberships && !memberships.has(project))) return res.sendStatus(404);
  }
  res.sendFile(__dirname + '/indexNode.html');
})

app.get('/sample/:sample', function (req, res) {
  if (accountAccess && !findSampleByUuid(req.params.sample, req.martiUser)) return res.sendStatus(404);
  res.sendFile(__dirname + '/indexNode.html');
})


app.post('/new',(req, res) => {
  if (restrictedMode || (accountAccess && !req.martiUser.admin)) {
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





// New Socket.IO operations require explicit review before they are available to project members.
const memberEvents = new Set([
  'client-version-request', 'projects-request', 'browse-project-request', 'meta-request',
  'heatmap-taxa-presets-request', 'compare-sample-groups-request',
  'sample-taxon-suggestions-request', 'sample-taxon-filter-request', 'selected-dashboard-sample',
  'selected-compare-samples', 'current-dashboard-sample-request', 'current-compare-samples-request',
  'abundance-options-request', 'export-cutoff-options-request', 'compare-taxa-id-request',
  'dashboard-tree-request', 'dashboard-genomeSpread-request', 'dashboard-meta-request',
  'dashboard-narrative-request', 'dashboard-alerts-request', 'dashboard-accumulationChart-request',
  'dashboard-dashboardAmrTable-request', 'compare-tree-request', 'compare-ordination-request',
  'compare-dendrogram-request', 'compare-distance-matrix-request', 'compare-accumulation-request', 'compare-amr-request'
]);

function protectAccountSocket(socket) {
  socket.use(([event, request, callback], next) => {
    const user = accountAccess.accounts.session(socket.data.accountToken);
    if (!user) {
      socket.disconnect(true);
      return;
    }
    if (event === 'hb_pong' || (event === 'register-request' && !socket.data.clientId && request && typeof request === 'object')) return next();
    const id = socket.data.clientId;
    const client = id && clientData[id];
    if (!client || request?.clientId !== id || event === 'register-request' ||
        event === 'post-to-grassroots-request' || (!user.admin && !memberEvents.has(event))) {
      if (typeof callback === 'function') callback({ error: 'This operation is unavailable.' });
      return;
    }
    client.user = user;
    const memberships = projectMemberships(user);
    const selection = client.selectedDashboardSample;
    if (selection?.name && !userCanReadSample(user, sampleMetaDict[selection.runId]?.[selection.name]?.sample,
        selection.name, memberships)) client.selectedDashboardSample = { name: '', runId: '' };
    client.selectedCompareSamples = client.selectedCompareSamples.filter(({ runId, name }) =>
      userCanReadSample(user, sampleMetaDict[runId]?.[name]?.sample, name, memberships));
    next();
  });
}

io.on('connect', function(socket){
  if (accountAccess) protectAccountSocket(socket);

  clientCount = socket.client.conn.server.clientsCount;
  console.log(`[${new Date().toLocaleString()}] Connection added - users connected: ${clientCount}`);


  socket.on('hb_pong', function(data){
  });

  socket.on('register-request', function(data){ // a client requests registration
    var id;

    if (accountAccess || data.uuid == null) {
      id = uuidv4();
    } else {
      id = data.uuid;
    }

    const route = data.projectRoute ?? (!restrictedMode ? data.clientProject : '');
    const linkedProject = projectForRoute(projectsDatabase, route, restrictedMode);
    const user = accountAccess?.accounts.session(socket.data.accountToken);
    const memberships = projectMemberships(user);
    const availableProject = linkedProject && (!memberships || memberships.has(linkedProject)) ? linkedProject : '';
    const unavailableProject = Boolean(route && !availableProject);
    const permittedDefault = memberships && !memberships.has(defaultProject)
      ? Object.keys(projectsDatabase).find(project => memberships.has(project)) : defaultProject;
    if(!clientData.hasOwnProperty(id)) {
      clientData[id] = {
        selectedDashboardSample: {
          name: accountAccess ? '' : data.currentDashboardSampleName,
          runId: accountAccess ? '' : data.currentDashboardSampleRun
        },
        selectedCompareSamples: [],
        project: availableProject || (!accountAccess && restrictedMode && (unavailableProject || !hasDefaultProject) ? '' : permittedDefault),
        user, accountToken: socket.data.accountToken, unavailableProject,
        sample: data.clientSample
      };
      console.log(`[${new Date().toLocaleString()}][${id}] New client ID`);
    } else {
      console.log(`[${new Date().toLocaleString()}][${id}] Already exists in object`);
    }

      if (accountAccess) socket.data.clientId = id;
      socket.join(id);

      if (data.clientSample) {
        handleSampleUrl(id, data.clientSample);
      }


      io.to(id).emit('register-response', {
        id: id,
        mode: restrictedMode || Boolean(user && !user.admin),
        account: user ? { username: user.username, admin: Boolean(user.admin) } : null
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

  socket.on('projects-request', (request, callback) => {
    if (typeof callback !== 'function' || !socket.rooms.has(request?.clientId)) return;
    const client = clientData[request.clientId];
    const project = restrictedMode && !accountAccess ? client.project || '' : undefined;
    const projects = listProjects(project, projectMemberships(client.user));
    const visibleDefault = projects.some(entry => entry.id === defaultProject) ? defaultProject : projects[0]?.id;
    callback({ projects, defaultProject: project ?? visibleDefault ?? '', hasDefaultProject,
      currentProject: client.project || '',
      unavailableProject: client.unavailableProject,
      hasWatchedFolders: sampleWatchDirectories.size > 0 });
  });

  socket.on('watched-folders-request', async (request, callback) => {
    if (typeof callback !== 'function') return;
    if (restrictedMode || !socket.rooms.has(request?.clientId)) {
      return callback({ error: 'Watched folder management is unavailable.' });
    }
    try {
      if (request.action === 'browse') {
        const folder = await browseWatchedFolders(request.directory, homedir);
        return callback({ folder, watched: sampleWatchDirectories.has(folder.directory), settingsError: watchedFoldersLoadError });
      }
      if (request.action === 'add') {
        const directory = resolveWatchedFolder(request.directory, homedir);
        if (sampleWatchDirectories.has(directory)) throw new Error('MARTi is already watching that folder.');
        observer.watchFolder(directory);
        try {
          persistGuiWatchDirectories([...guiWatchDirectoryKeys(), directory]);
        } catch (error) {
          observer.unwatchFolder(directory);
          throw error;
        }
        registerSampleWatchDirectory(directory, guiFolderSource);
      } else if (request.action === 'remove') {
        const folder = sampleWatchDirectories.get(request.key);
        if (!folder?.sources.has(guiFolderSource)) throw new Error('Only folders added in MARTi can be removed here.');
        persistGuiWatchDirectories(guiWatchDirectoryKeys().filter(key => key !== request.key));
        folder.sources.delete(guiFolderSource);
        if (!folder.sources.size) {
          sampleWatchDirectories.delete(request.key);
          observer.unwatchFolder(folder.directory);
        }
      } else if (request.action !== 'list') {
        throw new Error('Unknown watched folder action.');
      }
      callback({ folders: watchedFolderList(), settingsError: watchedFoldersLoadError });
      if (request.action !== 'list') socket.broadcast.emit('watched-folders-updated');
    } catch (error) {
      callback({ error: error.message, folders: watchedFolderList(), settingsError: watchedFoldersLoadError });
    }
  });

  socket.on('project-create-options', (request, callback) => {
    if (typeof callback !== 'function') return;
    if (restrictedMode || !socket.rooms.has(request?.clientId)) {
      return callback({ error: 'Project management is unavailable.' });
    }
    try {
      const project = request.project ? projectForManagement(request.project) : null;
      const canEditResults = !project || projectUsesResultList(project);
      const source = project ? project.source : projectFileDirectory;
      const samples = canEditResults ? Object.entries(sampleMetaDict).flatMap(([runId, entries]) =>
        Object.entries(entries).map(([name, { sample }]) => ({
          runId, name, label: sample.id, run: sample.runId, barcode: sample.barcode, pipeline: sample.analysis?.pipeline,
          status: sample.martiStatus, analysisDate: sample.analysisDate, folder: sample.resultDirectory,
          folderLabel: source ? path.relative(source, sample.resultDirectory) || '.' : sample.resultDirectory,
          selected: Boolean(project?.results.has(sample.resultDirectory))
        }))) : [];
      const loaded = new Set(samples.map(sample => sample.folder));
      const unavailableCount = project && canEditResults
        ? Array.from(project.results).filter(directory => !loaded.has(directory)).length : 0;
      callback({ canSave: Boolean(source), canEditResults, samples, unavailableCount, revision: project ? projectRevision(project) : null,
        name: project?.name || '', description: project?.description || '',
        icon: projectIconName(project?.definition), iconChoices: projectIcons,
        sharePath: project ? projectSharePath(request.project, project) : '' });
    } catch (error) {
      callback({ error: error.message });
    }
  });

  socket.on('project-sharing-update', (request, callback) => {
    if (typeof callback !== 'function') return;
    if (restrictedMode || !socket.rooms.has(request?.clientId)) {
      return callback({ error: 'Project editing is unavailable.' });
    }
    try {
      const action = request.action;
      if (!['generate', 'replace', 'remove'].includes(action)) throw new Error('Choose a valid sharing option.');
      const id = request.project;
      let project = projectForManagement(id, request.revision || null);
      const hasLink = Boolean(projectSharePath(id, project));
      const needsUpdate = action === 'generate' ? !hasLink : hasLink;
      if (needsUpdate) {
        const definition = { ...project.definition };
        updateProjectSharing(definition, action === 'replace' ? 'generate' : action);
        changeProjectInFiles(project.source, [], id, project.definition, id, definition);
        project = { ...project, definition };
        projectsDatabase[id] = project;
      }
      callback({ sharePath: projectSharePath(id, project), revision: projectRevision(project) });
    } catch (error) {
      callback({ error: error.message });
    }
  });

  socket.on('project-create', (request, callback) => {
    if (typeof callback !== 'function') return;
    if (restrictedMode || !socket.rooms.has(request?.clientId)) {
      return callback({ error: 'Project creation is unavailable.' });
    }
    try {
      const { name, description, sharingAction } = projectDetailsFromRequest(request);
      if (!projectFileDirectory) throw new Error('Configure a MARTi output folder before creating projects.');
      const results = loadedProjectResults(request.samples);
      if (!results.size) throw new Error('Select at least one sample.');
      const id = uuidv4();
      const definition = { name, description, include: {
        results: Array.from(results, directory => path.relative(projectFileDirectory, directory) || '.')
      }, sharing: {} };
      updateProjectSharing(definition, sharingAction);
      addProjectToFile(projectFileDirectory, id, definition);
      projectsDatabase[id] = { source: projectFileDirectory, definition, modern: true, name, description, results,
        runs: [], samples: [], directories: [], sampleGroups: [], heatmapTaxaPresets: null };
      publishProjectChange(null, id);
      callback({ project: id, projects: listProjects() });
      if (accountAccess) notifyProjectChange({ project: id });
      else socket.broadcast.emit('projects-updated', { project: id });
    } catch (error) {
      callback({ error: error.message });
    }
  });

  socket.on('project-update', (request, callback) => {
    if (typeof callback !== 'function') return;
    if (restrictedMode || !socket.rooms.has(request?.clientId)) {
      return callback({ error: 'Project editing is unavailable.' });
    }
    try {
      const previous = request.project;
      const project = projectForManagement(previous, request.revision || null);
      const { name, description, sharingAction } = projectDetailsFromRequest(request);
      const definition = { ...project.definition, name, description };
      if (request.icon !== undefined) {
        if (!isProjectIcon(request.icon)) throw new Error('Choose one of the built-in project icons.');
        if (request.icon === 'folder') delete definition.icon;
        else definition.icon = { type: 'symbol', name: request.icon };
      }
      updateProjectSharing(definition, sharingAction);
      let results = project.results;
      if (projectUsesResultList(project)) {
        results = loadedProjectResults(request.samples);
        const loaded = new Set(Object.values(sampleMetaDict).flatMap(entries =>
          Object.values(entries).map(entry => entry.sample.resultDirectory)));
        for (const directory of project.results) {
          if (!loaded.has(directory)) results.add(directory);
        }
        if (definition.include) definition.include = { ...definition.include };
        projectSelectors(definition).results = Array.from(results, directory => path.relative(project.source, directory) || '.');
      }
      changeProjectInFiles(project.source, [], previous, project.definition, previous, definition);
      projectsDatabase[previous] = { ...project, name, description, definition, results };
      callback({ project: previous, projects: listProjects() });
      if (accountAccess) notifyProjectChange({ project: previous });
      else socket.broadcast.emit('projects-updated', { project: previous });
    } catch (error) {
      callback({ error: error.message });
    }
  });

  socket.on('project-remove', (request, callback) => {
    if (typeof callback !== 'function') return;
    if (restrictedMode || !socket.rooms.has(request?.clientId)) {
      return callback({ error: 'Project removal is unavailable.' });
    }
    try {
      const previous = request.project;
      const project = projectForManagement(previous, request.revision || null);
      const defaultSources = Array.from(projectDefaultSources).filter(([, value]) => value === previous).map(([source]) => source);
      changeProjectInFiles(project.source, defaultSources, previous, project.definition, null);
      delete projectsDatabase[previous];
      publishProjectChange(previous, null);
      callback({ previous, project: null, projects: listProjects() });
      if (accountAccess) {
        accountAccess.accounts.removeProject(previous);
        disconnectInvalidSessions();
        notifyProjectChange({ previous, project: null });
      } else socket.broadcast.emit('projects-updated', { previous, project: null });
    } catch (error) {
      callback({ error: error.message });
    }
  });

  socket.on('browse-project-request', (request, callback) => {
    const client = clientData[request?.clientId];
    if (typeof callback !== 'function' || !client || !socket.rooms.has(request.clientId)) return;
    if (restrictedMode && !accountAccess) {
      const project = client.project || '';
      return callback((request.project || '') === project ? { project } : { error: 'Project is unavailable.' });
    }
    const memberships = projectMemberships(client.user);
    if ((memberships && !memberships.has(request.project)) || (projectsEnabled && !projectsDatabase[request.project])) {
      callback({ error: 'Project is unavailable.' });
      return;
    }
    client.project = projectsEnabled ? request.project : '';
    callback({ project: client.project });
  });

  socket.on('meta-request', request => {
    const id = request.clientId;
    if (!clientData[id]) return;
    const samples = {};
    for (const { runId, name } of samplesListedFor(id)) {
      if (!samples[runId]) samples[runId] = Object.create(null);
      samples[runId][name] = sampleMetaDict[runId][name];
    }
    io.to(id).emit('meta-response', samples, clientData[id].project || '');
  });

  socket.on('heatmap-taxa-presets-request', (request, callback) => {
    if (typeof callback !== 'function') return;
    const client = request && clientData[request.clientId];
    if (!client) {
      callback({ presets: null });
      return;
    }
    const projects = comparisonProjects(client);
    if (projects.length > 1) {
      callback({ presets: projects.flatMap(project =>
        (projectsDatabase[project]?.heatmapTaxaPresets || []).map(preset => ({
          ...preset, id: 'project-' + encodeURIComponent(JSON.stringify([project, preset.id])),
          name: projectsDatabase[project].name + ' — ' + preset.name
        }))) });
      return;
    }
    const config = projectsDatabase[projects[0]];
    callback({ presets: config?.heatmapTaxaPresets ?? null, error: config?.heatmapTaxaPresetsError });
  });

  socket.on('compare-sample-groups-request', (request, callback) => {
    if (typeof callback !== 'function') return;
    const client = request && clientData[request.clientId];
    const projects = client ? comparisonProjects(client) : [];
    const config = projects.length === 1 ? projectsDatabase[projects[0]] : null;
    const groups = config ? client.selectedCompareSamples.flatMap(sample => {
      const metadata = sampleMetaDict[sample.runId]?.[sample.name]?.sample;
      return config.sampleGroups.filter(entry => entry.runId === metadata?.pathRunName &&
        entry.sampleId === sample.name).map(entry => ({ ...entry, runId: sample.runId }));
    }) : [];
    callback({ groups, error: config?.sampleGroupsError });
  });

  function sampleFilterTrees(samples, clientId, allLoaded = false) {
    const client = clientData[clientId];
    if (!client) return [];
    const project = client.project || (restrictedMode ? '' : defaultProject);
    const config = projectsEnabled ? projectsDatabase[project] : null;
    if (projectsEnabled && !config && !allLoaded) return [];
    const roots = [];
    for (const sample of samples) {
      if (!sample || typeof sample.runId !== 'string' || typeof sample.name !== 'string') continue;
      const metadata = sampleMetaDict[sample.runId] && sampleMetaDict[sample.runId][sample.name];
      if (!metadata || !userCanReadSample(client.user, metadata.sample, sample.name)) continue;
      const inComparison = client.selectedCompareSamples.some(item =>
        item.runId === sample.runId && item.name === sample.name);
      if (!allLoaded && !inComparison && !projectContains(config, metadata.sample, sample.name)) continue;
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
    const allLoaded = request?.scope === 'project-creation' && !restrictedMode && socket.rooms.has(request.clientId);
    callback({ suggestions: suggestTaxa(sampleFilterTrees(samples, request && request.clientId, allLoaded)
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
    const allLoaded = request?.scope === 'project-creation' && !restrictedMode && socket.rooms.has(request.clientId);
    for (const sample of sampleFilterTrees(samples, request && request.clientId, allLoaded)) {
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
        var idFilePath = path.join(dir, sampleMetaDict[runId][sampleId].sample.pathRunName, "ids.json");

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
    io.to(id).emit('default-server-options-response', {
      ...serverOptions,
      MARTiSampleDirectory: [...startupDirectories, ...Array.from(sampleWatchDirectories.values())
        .filter(folder => folder.sources.has(guiFolderSource) && !folder.sources.has(startupFolderSource))
        .map(folder => folder.directory)]
    });
    console.log(`[${new Date().toLocaleString()}][${id}] Default server options sent`);
  });

  socket.on('selected-dashboard-sample', sample => {
        var id = sample.clientId;
        var sampleId = sample.name;
        var runId = sample.runId;
        if (accountAccess) {
          if (typeof runId !== 'string' || typeof sampleId !== 'string') return;
          const result = sampleMetaDict[runId]?.[sampleId]?.sample;
          if (!result || !userCanReadSample(clientData[id]?.user, result, sampleId)) return;
        }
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

  socket.on('selected-compare-samples', request => {
    const id = request.clientId;
    if (!clientData[id]) return;
    clientData[id].selectedCompareSamples = request.data;
    clientData[id].comparisonRevision = request.revision;
    sendComparison(id);
    io.to(id).emit('abundance-options-response', {
      page: 'compare', lcas: compareAvailableLcas(clientData[id].selectedCompareSamples)
    });
  });

  socket.on('current-dashboard-sample-request', request => {
      var id = request.clientId;
      io.to(id).emit('current-dashboard-sample-response', clientData[id].selectedDashboardSample);
  });

  socket.on('current-compare-samples-request', request => {
      var id = request.clientId;
      sendComparison(id);
  });

  socket.on('abundance-options-request', request => {
    var id = request.clientId;
    if (!clientData[id]) return;
    var samples = request.page === 'compare'
      ? clientData[id].selectedCompareSamples
      : [clientData[id].selectedDashboardSample];
    io.to(id).emit('abundance-options-response', {
      page: request.page,
      lcas: request.page === 'compare' ? compareAvailableLcas(samples) : commonAvailableLcas(samples)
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
      canGenerate: !restrictedMode && (!accountAccess || clientData[id].user?.admin),
      configured: !restrictedMode && (!accountAccess || clientData[id].user?.admin) && llmSettings.isConfigured(),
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
          if (accountAccess && socket.data.clientId) {
            chatJobs.cancel(socket.data.clientId);
            delete clientData[socket.data.clientId];
          }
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
