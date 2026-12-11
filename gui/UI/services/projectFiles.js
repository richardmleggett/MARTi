const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');
const { isDeepStrictEqual } = require('util');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PROJECT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const selectorKeys = ['directories', 'runs', 'samples', 'results'];

function isObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function projectDefinitions(contents) {
  if (!isObject(contents)) throw new Error('Expected a JSON object.');
  if (!Object.hasOwn(contents, 'schemaVersion')) {
    return Object.fromEntries(Object.entries(contents).filter(([id, definition]) =>
      id !== 'defaultProject' && isObject(definition)));
  }
  if (contents.schemaVersion !== 2 || !isObject(contents.projects)) {
    throw new Error('Expected schemaVersion 2 and a projects object.');
  }
  return contents.projects;
}

function projectSelectors(definition) {
  return definition.include ?? definition;
}

function validateProjectDefinition(id, definition, modern) {
  if (modern && !PROJECT_ID.test(id)) throw new Error('Use a lowercase UUIDv4 as the project ID.');
  if (!isObject(definition)) throw new Error('Expected a project object.');
  if (modern && (typeof definition.name !== 'string' || !definition.name.trim())) {
    throw new Error('Provide a display name.');
  }
  if (modern && (!isObject(definition.include) || selectorKeys.some(key => Object.hasOwn(definition, key)))) {
    throw new Error('Put the sample selectors inside an include object.');
  }
  if (Object.hasOwn(definition, 'sharing') && (!isObject(definition.sharing) ||
      (Object.hasOwn(definition.sharing, 'token') && (typeof definition.sharing.token !== 'string' || !UUID.test(definition.sharing.token))))) {
    throw new Error('Use a UUID for sharing.token, or omit the token.');
  }
  if (modern) {
    for (const key of selectorKeys) {
      const values = definition.include[key];
      if (values !== undefined && (!Array.isArray(values) || values.some(value => typeof value !== 'string' || !value.trim()))) {
        throw new Error(`Expected a list of non-empty strings for include.${key}.`);
      }
    }
  }
}

function projectForRoute(projects, route, restricted) {
  if (typeof route !== 'string' || !route) return '';
  const matches = Object.entries(projects).filter(([id, project]) =>
    (project.definition.sharing?.token === route && !Object.hasOwn(projects, route)) ||
    (!project.modern && !Object.hasOwn(project.definition, 'sharing') && id === route));
  if (matches.length) return matches.length === 1 ? matches[0][0] : '';
  return !restricted && Object.hasOwn(projects, route) ? route : '';
}

function migrateProjectFile(contents, legacyWorkingDirectory = process.cwd()) {
  const definitions = Object.entries(projectDefinitions(contents));
  if (contents.schemaVersion === 2) return contents;
  const ids = new Map(definitions.map(([id]) => [id, randomUUID()]));
  if (contents.defaultProject && !ids.has(contents.defaultProject)) throw new Error('defaultProject does not match a project key.');
  const projects = Object.fromEntries(definitions.map(([id, definition], index) => {
    const migrated = { ...definition };
    const name = typeof definition.name === 'string' ? definition.name.trim() : '';
    migrated.name = name || (UUID.test(id) ? `Shared project ${index + 1}` : id);
    const include = {};
    for (const key of selectorKeys) {
      if (definition[key] !== undefined) include[key] = definition[key];
      delete migrated[key];
    }
    migrated.include = { ...include, ...definition.include };
    if (!definition.include && Array.isArray(include.directories)) {
      migrated.include.directories = include.directories.map(directory =>
        typeof directory === 'string' && !path.isAbsolute(directory) ? path.resolve(legacyWorkingDirectory, directory) : directory);
    }
    if (UUID.test(id) && !Object.hasOwn(definition, 'sharing')) migrated.sharing = { token: id };
    validateProjectDefinition(ids.get(id), migrated, true);
    return [ids.get(id), migrated];
  }));
  return { schemaVersion: 2, ...(contents.defaultProject ? { defaultProject: ids.get(contents.defaultProject) } : {}), projects };
}

function canonicalProjectPath(directory) {
  try { return fs.realpathSync(directory); }
  catch (_) { return path.resolve(directory); }
}

function readProjectFile(directory) {
  const file = path.join(directory, 'projects.json');
  let contents = { schemaVersion: 2, projects: {} };
  let original = null;
  let mode = 0o600;
  try {
    const info = fs.lstatSync(file);
    if (!info.isFile()) throw new Error('Expected a regular project file.');
    mode = info.mode & 0o777;
    original = fs.readFileSync(file, 'utf8');
    contents = JSON.parse(original);
    projectDefinitions(contents);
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
  const definitions = projectDefinitions(contents);
  if (Object.hasOwn(definitions, name)) throw new Error('A project with that ID already exists in this file.');
  if (contents.schemaVersion === 2) record.contents = { ...contents, projects: { ...definitions, [name]: project } };
  else record.contents = { ...contents, [name]: project };

  saveProjectFiles([record]);
}

function changeProjectInFiles(directory, defaultDirectories, oldName, expected, newName, updated) {
  const owner = readProjectFile(directory);
  const definitions = projectDefinitions(owner.contents);
  if (!Object.hasOwn(definitions, oldName) || !isDeepStrictEqual(definitions[oldName], expected)) {
    throw new Error('This project changed on disk. Restart MARTi to load the changes before editing it.');
  }
  if (newName && Object.keys(definitions).some(key => key !== oldName && key.toLowerCase() === newName.toLowerCase())) {
    throw new Error('A project with that name already exists in this file.');
  }
  const updatedDefinitions = Object.fromEntries(Object.entries(owner.contents.schemaVersion === 2 ? definitions : owner.contents).flatMap(([key, value]) =>
    key === oldName ? (newName ? [[newName, updated]] : []) : [[key, value]]));
  if (owner.contents.schemaVersion === 2) owner.contents.projects = updatedDefinitions;
  else owner.contents = updatedDefinitions;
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

module.exports = {
  addProjectToFile, canonicalProjectPath, changeProjectInFiles, migrateProjectFile,
  projectDefinitions, projectForRoute, projectSelectors, validateProjectDefinition
};
