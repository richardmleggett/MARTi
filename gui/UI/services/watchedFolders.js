const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');

function loadWatchedFolders(file) {
  try {
    const folders = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!Array.isArray(folders) || !folders.every(folder => typeof folder === 'string' && path.isAbsolute(folder))) {
      throw new Error('Expected a list of absolute folder paths.');
    }
    return folders;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return [];
  }
}

function saveWatchedFolders(file, folders) {
  const directory = path.dirname(file);
  const temporary = path.join(directory, '.watched-folders-' + randomUUID() + '.tmp');
  try {
    fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
    fs.writeFileSync(temporary, JSON.stringify(folders, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    fs.renameSync(temporary, file);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}

function resolveWatchedFolder(value, home) {
  const input = typeof value === 'string' ? value.trim() : '';
  const directory = input === '~' || input.startsWith('~/') ? path.join(home, input.slice(1)) : input;
  if (!path.isAbsolute(directory)) throw new Error('Enter an absolute folder path on the MARTi server.');
  try {
    const resolved = fs.realpathSync(directory);
    fs.opendirSync(resolved).closeSync();
    return resolved;
  } catch (_) {
    throw new Error('MARTi could not read that folder. Check the path and folder permissions on the server.');
  }
}

async function browseWatchedFolders(value, home) {
  const directory = resolveWatchedFolder(value ?? home, home);
  try {
    const entries = await fs.promises.readdir(directory, { withFileTypes: true });
    const subfolders = [];
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const child = path.join(directory, entry.name);
      if (entry.isDirectory() || (entry.isSymbolicLink() &&
          (await fs.promises.stat(child).catch(() => null))?.isDirectory())) {
        subfolders.push({ name: entry.name, directory: child });
      }
    }
    subfolders.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    const parent = path.dirname(directory);
    return { directory, parent: parent === directory ? null : parent, subfolders };
  } catch (_) {
    throw new Error('MARTi could not read that folder. Check its permissions on the server.');
  }
}

module.exports = { loadWatchedFolders, saveWatchedFolders, resolveWatchedFolder, browseWatchedFolders };
