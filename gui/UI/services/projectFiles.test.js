const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { migrateProjectFile, projectForRoute, validateProjectDefinition } = require('./projectFiles');

const sharedLink = '123e4567-e89b-42d3-a456-426614174000';

test('migrating a legacy UUID moves the existing link to its new project', () => {
  const oldFile = {
    defaultProject: 'training',
    training: { directories: ['training'] },
    [sharedLink]: { runs: ['research-run'], description: 'Shared results', watchDirectories: ['extra'] }
  };
  const migrated = migrateProjectFile(oldFile, path.resolve('old-server'));
  const entries = Object.entries(migrated.projects);
  const [sharedId, sharedProject] = entries.find(([, project]) => project.sharing?.token === sharedLink);
  const projects = Object.fromEntries(entries.map(([id, definition]) => [id, { modern: true, definition }]));
  assert.notEqual(sharedId, sharedLink);
  assert.equal(migrated.projects[migrated.defaultProject].name, 'training');
  assert.deepEqual(migrated.projects[migrated.defaultProject].include.directories, [path.resolve('old-server', 'training')]);
  assert.deepEqual(sharedProject.include.runs, ['research-run']);
  assert.deepEqual(sharedProject.watchDirectories, ['extra']);
  assert.equal(projectForRoute(projects, sharedLink, true), sharedId);
  assert.equal(projectForRoute(projects, sharedId, true), '');
  assert.equal(projectForRoute(projects, sharedId, false), sharedId);
  delete sharedProject.sharing.token;
  assert.equal(projectForRoute(projects, sharedLink, true), '');
});

test('legacy links still open and duplicate sharing tokens cannot pick a project', () => {
  assert.equal(projectForRoute({ [sharedLink]: { modern: false, definition: {} } }, sharedLink, true), sharedLink);
  const definition = { sharing: { token: sharedLink } };
  const projects = { first: { modern: true, definition }, second: { modern: true, definition } };
  assert.equal(projectForRoute(projects, sharedLink, true), '');
});

test('version 2 checks project IDs and selector types', () => {
  assert.throws(() => validateProjectDefinition('friendly-name', { name: 'Project', include: {} }, true), /UUIDv4/);
  assert.throws(() => validateProjectDefinition(sharedLink, { name: 'Project', include: { runs: 'run' } }, true),
    /include.runs/);
});
