#!/usr/bin/env node
const fs = require('fs');
const { migrateProjectFile } = require('../gui/UI/services/projectFiles');

const [source, destination] = process.argv.slice(2);
if (!source || !destination || process.argv.length !== 4) {
  console.error('Usage: node scripts/migrate_projects.js OLD_PROJECTS.json NEW_PROJECTS.json');
  process.exitCode = 1;
} else {
  try {
    const contents = JSON.parse(fs.readFileSync(source, 'utf8'));
    const migrated = migrateProjectFile(contents);
    fs.writeFileSync(destination, JSON.stringify(migrated, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    console.log(`Wrote ${Object.keys(migrated.projects).length} projects to ${destination}.`);
  } catch (error) {
    console.error(`Could not migrate projects: ${error.message}`);
    process.exitCode = 1;
  }
}
