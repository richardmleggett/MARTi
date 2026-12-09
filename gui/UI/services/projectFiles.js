const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');
const { isDeepStrictEqual } = require('util');

function canonicalProjectPath(directory) {
  try { return fs.realpathSync(directory); }
  catch (_) { return path.resolve(directory); }
}

function readProjectFile(directory) {
  const file = path.join(directory, 'projects.json');
  let contents = {};
  let original = null;
  let mode = 0o644;
  try {
    const info = fs.lstatSync(file);
    if (!info.isFile()) throw new Error('Expected a regular project file.');
    mode = info.mode & 0o777;
    original = fs.readFileSync(file, 'utf8');
    contents = JSON.parse(original);
    if (!contents || typeof contents !== 'object' || Array.isArray(contents)) throw new Error('Expected a JSON object.');
  } catch (error) {
    if (error.code !== 'ENOENT') throw new Error('Could not read the existing projects.json. Check that it is a valid JSON file.');
  }
  return { directory, file, contents, mode, original };
}

function writeProjectFile(record, contents) {
  const temporary = path.join(record.directory, '.projects-' + randomUUID() + '.tmp');
  try {
    fs.writeFileSync(temporary, contents, { flag: 'wx', mode: record.mode });
    fs.renameSync(temporary, record.file);
  } finally {
    try { fs.unlinkSync(temporary); } catch (_) { /* Already renamed or never created. */ }
  }
}

function saveProjectFiles(records) {
  const written = [];
  try {
    for (const record of records) {
      writeProjectFile(record, JSON.stringify(record.contents, null, 2) + '\n');
      written.push(record);
    }
  } catch (error) {
    try {
      for (const record of written.reverse()) {
        if (record.original === null) fs.unlinkSync(record.file);
        else writeProjectFile(record, record.original);
      }
    } catch (rollbackError) {
      console.error('Could not restore a project file:', rollbackError);
      throw new Error('Could not finish saving project files. Check projects.json in the configured output folders before retrying.');
    }
    throw new Error('Could not save projects.json. Check that MARTi can write to the configured output folders.');
  }
}

function addProjectToFile(directory, name, project) {
  const record = readProjectFile(directory);
  const { contents } = record;
  if (Object.keys(contents).some(key => key.toLowerCase() === name.toLowerCase())) {
    throw new Error('A project with that name already exists in this file.');
  }

  record.contents = { ...contents, [name]: project };
  saveProjectFiles([record]);
}

function changeProjectInFiles(directory, defaultDirectories, oldName, expected, newName, updated) {
  const owner = readProjectFile(directory);
  if (!Object.prototype.hasOwnProperty.call(owner.contents, oldName) || !isDeepStrictEqual(owner.contents[oldName], expected)) {
    throw new Error('This project changed on disk. Restart MARTi to load the changes before editing it.');
  }
  if (newName && Object.keys(owner.contents).some(key => key !== oldName && key.toLowerCase() === newName.toLowerCase())) {
    throw new Error('A project with that name already exists in this file.');
  }
  owner.contents = Object.fromEntries(Object.entries(owner.contents).flatMap(([key, value]) =>
    key === oldName ? (newName ? [[newName, updated]] : []) : [[key, value]]));
  const records = [owner];
  if (newName !== oldName) {
    for (const source of new Set([directory, ...defaultDirectories])) {
      const record = source === directory ? owner : readProjectFile(source);
      if (record.contents.defaultProject !== oldName) continue;
      if (newName) record.contents.defaultProject = newName;
      else delete record.contents.defaultProject;
      if (record !== owner) records.push(record);
    }
  }
  saveProjectFiles(records);
}

module.exports = { addProjectToFile, canonicalProjectPath, changeProjectInFiles };
