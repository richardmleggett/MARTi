const chokidar = require('chokidar');
const EventEmitter = require('events').EventEmitter;
const fsExtra = require('fs-extra');
const path = require('path');
const { createHash } = require('crypto');
const { canonicalProjectPath } = require('./projectFiles');
const flatSampleNameCache = new Map();

function runKey(runDir) {
  let canonical;
  try { canonical = fsExtra.realpathSync(runDir); } catch (_) { canonical = path.resolve(runDir); }
  return 'run-' + createHash('sha256').update(canonical).digest('hex');
}

/**
 * Safely read and parse a JSON file that may still be growing on disk.
 * Retries a few times before ultimately throwing the error so callers can
 * decide what to do next (e.g. log and ignore, delete, etc.).
 *
 * @param {string} filePath  Absolute path to JSON file
 * @param {number} retries   How many attempts before giving up
 * @param {number} delay     Delay (ms) between attempts
 * @returns {Promise<object>} Parsed JSON object
 */
async function safeJsonRead (filePath, retries = 5, delay = 500) {
  for (let i = 0; i < retries; i++) {
    try {
      const raw = await fsExtra.readFile(filePath, 'utf-8');
      return JSON.parse(raw);
    } catch (err) {
      // Re‑throw on last attempt; otherwise wait then retry
      if (i === retries - 1) throw err;
      await new Promise(res => setTimeout(res, delay));
    }
  }
}

function hasMartiSegment (filePath) {
  return path.basename(path.dirname(path.dirname(filePath))) === 'marti';
}

function getMartiLayoutInfo (filePath) {
  const sampleDir = path.dirname(path.resolve(filePath));
  const runDir = path.dirname(path.dirname(sampleDir));
  return { runName: path.basename(runDir), sampleName: path.basename(sampleDir),
    baseDir: path.dirname(runDir), runDir };
}

async function getFlatLayoutInfo (filePath) {
  const runDir = path.dirname(filePath);
  const runName = path.basename(runDir);
  const key = runKey(runDir);
  let sampleName = flatSampleNameCache.get(key) || runName;

  if (!flatSampleNameCache.has(key)) {
    try {
      const sampleJson = await safeJsonRead(path.join(runDir, 'sample.json'));
      if (sampleJson && sampleJson.sample && sampleJson.sample.id) {
        sampleName = sampleJson.sample.id;
        flatSampleNameCache.set(key, sampleName);
      }
    } catch (err) {
      // Ignore missing/invalid sample.json and fall back to run name
    }
  }

  const baseDir = path.dirname(runDir);
  return { runName, sampleName, baseDir, runDir };
}

async function getRunSampleInfo (filePath) {
  if (hasMartiSegment(filePath)) {
    return getMartiLayoutInfo(filePath);
  }
  return await getFlatLayoutInfo(filePath);
}

async function emitAssociatedFiles (sampleJsonPath, isUpdate, active) {
  const sampleDir = path.dirname(sampleJsonPath);
  let files = [];

  try {
    files = await fsExtra.readdir(sampleDir);
  } catch (err) {
    return;
  }

  const { sampleName, runDir } = await getRunSampleInfo(sampleJsonPath);
  const runId = runKey(runDir);
  const eventPrefix = isUpdate ? 'updated' : 'added';

  for (const name of files) {
    if (!active()) return;
    const fullPath = path.join(sampleDir, name);

    if (name.startsWith('tree_ms') && name.endsWith('.json')) {
      try {
        const treeData = await safeJsonRead(fullPath);
        if (!active()) return;
        const lca = 'lca_' + name.split('tree_ms')[1].split('.json')[0];
        this.emit(`tree-file-${eventPrefix}`, { id: sampleName, runName: runId, lca, content: treeData });
      } catch (err) {
        console.error(`[TREE ${eventPrefix.toUpperCase()} ERROR] ${fullPath}:`, err.message);
      }
    } else if (name.startsWith('accumulation_ms') && name.endsWith('.json')) {
      try {
        const raw = await safeJsonRead(fullPath);
        if (!active()) return;
        const lca = 'lca_' + name.split('accumulation_ms')[1].split('.json')[0];
        this.emit(`accumulation-file-${eventPrefix}`, {
          id: sampleName,
          runName: runId,
          lca,
          content: raw.accumulation
        });
      } catch (err) {
        console.error(`[ACCUMULATION ${eventPrefix.toUpperCase()} ERROR] ${fullPath}:`, err.message);
      }
    } else if (name === 'amr.json') {
      try {
        const fileContent = await safeJsonRead(fullPath);
        if (!active()) return;
        const amrData = fileContent.hasOwnProperty('amr') ? fileContent.amr : fileContent;
        this.emit(`amr-file-${eventPrefix}`, { id: sampleName, runName: runId, content: amrData });
      } catch (err) {
        console.error(`[AMR ${eventPrefix.toUpperCase()} ERROR] ${fullPath}:`, err.message);
      }
    } else if (name === 'genome_spread.json') {
      try {
        const fileContent = await safeJsonRead(fullPath);
        if (!active()) return;
        this.emit(`genome-spread-file-${eventPrefix}`, { id: sampleName, runName: runId, content: fileContent });
      } catch (err) {
        console.error(`[GENOME SPREAD ${eventPrefix.toUpperCase()} ERROR] ${fullPath}:`, err.message);
      }
    } else if (name === 'metadata.json') {
      try {
        const fileContent = await safeJsonRead(fullPath);
        if (!active()) return;
        this.emit('metadata-file-added', { id: sampleName, runId, content: fileContent });
      } catch (err) {
        console.error(`[METADATA ${eventPrefix.toUpperCase()} ERROR] ${fullPath}:`, err.message);
      }
    }
  }
}

class Observer extends EventEmitter {
  constructor () {
    super();
    this.folders = new Map();
  }

  /**
   * Simplified helper that wraps reading + emitting for alerts.json etc.
   */
  async processJsonFile (filePath, eventType, eventName, active) {
    try {
      const fileContent = await safeJsonRead(filePath);
      const { sampleName, runDir } = await getRunSampleInfo(filePath);
      if (!active()) return;

      this.emit(eventName, {
        id: sampleName,
        runId: runKey(runDir),
        content: fileContent
      });

      console.log(`[${new Date().toLocaleString()}] ${filePath} has been ${eventType.toUpperCase()}.`);
    } catch (error) {
      console.error(`[ERROR] Failed to process ${filePath}:`, error.message);
    }
  }

  emitSampleMetadata (filePath, content, event) {
    const jsonDir = path.dirname(path.resolve(filePath));
    let info;
    if (hasMartiSegment(filePath)) {
      info = getMartiLayoutInfo(path.resolve(filePath));
    } else {
      const runName = path.basename(jsonDir);
      info = { baseDir: path.dirname(jsonDir), runDir: jsonDir, runName,
        sampleName: content.sample.id || runName };
    }
    const runId = runKey(info.runDir);
    if (info.runDir === jsonDir) flatSampleNameCache.set(runId, info.sampleName);
    Object.assign(content.sample, {
      dir: info.baseDir, pathName: info.sampleName, pathRun: runId,
      pathRunName: info.runName, jsonDir, resultDirectory: canonicalProjectPath(jsonDir)
    });
    this.emit('meta-file-' + event, { id: info.sampleName, runId, content });
  }

  watchFolder (folder) {
    if (this.folders.has(folder)) return;
    const state = { watchers: [], samples: new Map() };
    this.folders.set(folder, state);
    const active = () => this.folders.get(folder) === state;
    const watch = patterns => {
      const watcher = chokidar.watch(patterns, {
        cwd: folder,
        persistent: true,
        usePolling: true,
        atomic: true,
        awaitWriteFinish: { stabilityThreshold: 1000, pollInterval: 5000 }
      });
      state.watchers.push(watcher);
      watcher.on('error', error => console.error(`[WATCH ERROR] ${folder}:`, error.message));
      return watcher;
    };
    const onFile = (watcher, events, handler) => {
      for (const event of events) {
        watcher.on(event, async relativePath => {
          if (!active()) return;
          const file = path.join(folder, relativePath);
          try {
            await handler(file, event);
          } catch (error) {
            if (active()) console.error(`[${event.toUpperCase()} ERROR] ${file}:`, error.message);
          }
        });
      }
    };

    try {
      let samples, ids, alerts;
      if (fsExtra.existsSync(path.join(folder, 'marti'))) {
        console.log(`[${new Date().toLocaleString()}] WARNING: An individual run directory has been specified.`);
        samples = 'marti/**/sample.json';
        ids = 'ids.json';
        alerts = ['marti/**/alerts.json'];
      } else if (fsExtra.existsSync(path.join(folder, 'sample.json'))) {
        samples = 'sample.json';
        ids = 'ids.json';
        alerts = ['alerts.json'];
      } else {
        samples = ['*/sample.json', '*/marti/**/sample.json'];
        ids = '*/ids.json';
        alerts = ['*/alerts.json', '*/marti/**/alerts.json'];
      }
      console.log(`[${new Date().toLocaleString()}] Monitoring MARTi run directories in: ${folder}${path.sep}`);

      const sampleWatcher = watch(samples);
      onFile(sampleWatcher, ['add', 'change'], async (file, event) => {
        const content = await safeJsonRead(file);
        if (!active() || !fsExtra.existsSync(file)) return;
        const isUpdate = event === 'change';
        this.emitSampleMetadata(file, content, isUpdate ? 'updated' : 'added');
        state.samples.set(file, { id: content.sample.pathName, runName: content.sample.pathRun, content: file });
        console.log(`[${new Date().toLocaleString()}] ${file} has been ${isUpdate ? 'CHANGED' : 'ADDED'}.`);
        await emitAssociatedFiles.call(this, file, isUpdate, active);
      });
      onFile(sampleWatcher, ['unlink'], file => {
        if (fsExtra.existsSync(file)) return;
        const sample = state.samples.get(file);
        state.samples.delete(file);
        if (sample) this.removeUnwatchedSamples([sample]);
      });

      const idWatcher = watch(ids);
      onFile(idWatcher, ['add', 'change'], async file => {
        const content = await safeJsonRead(file);
        if (active()) this.emit('id-file-added', { runId: runKey(path.dirname(file)), content });
      });
      onFile(idWatcher, ['unlink'], file => {
        if (!fsExtra.existsSync(file)) this.emit('id-file-removed', { runId: runKey(path.dirname(file)) });
      });

      const sampleExists = file => fsExtra.existsSync(path.join(path.dirname(file), 'sample.json'));
      const alertWatcher = watch(alerts);
      onFile(alertWatcher, ['add', 'change'], async (file, event) => {
        if (sampleExists(file)) await this.processJsonFile(file, event, 'alerts-file-added', active);
      });

      const narrativeWatcher = watch(alerts.map(pattern => pattern.replace(/alerts\.json$/, 'narrative.json')));
      onFile(narrativeWatcher, ['add', 'change'], async (file, event) => {
        if (sampleExists(file)) await this.processJsonFile(file, event, 'narrative-file-added', active);
      });
      onFile(narrativeWatcher, ['unlink'], async file => {
        if (fsExtra.existsSync(file)) return;
        const { sampleName, runDir } = await getRunSampleInfo(file);
        if (active()) this.emit('narrative-file-removed', { id: sampleName, runId: runKey(runDir) });
      });
    } catch (error) {
      this.unwatchFolder(folder);
      throw error;
    }
  }

  unwatchFolder (folder) {
    const state = this.folders.get(folder);
    if (!state) return;
    this.folders.delete(folder);
    for (const watcher of state.watchers) {
      watcher.close().catch(error => console.error(`[WATCH CLOSE ERROR] ${folder}:`, error.message));
    }
    this.removeUnwatchedSamples(state.samples.values());
  }

  removeUnwatchedSamples (samples) {
    const key = sample => JSON.stringify([sample.runName, sample.id]);
    const stillWatched = new Set();
    for (const state of this.folders.values()) {
      for (const sample of state.samples.values()) stillWatched.add(key(sample));
    }
    for (const sample of samples) {
      if (!stillWatched.has(key(sample))) this.emit('meta-file-removed', sample);
    }
  }
}

module.exports = Observer;
