#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const { homedir } = require('node:os');
const { createInterface } = require('node:readline/promises');
const { Writable } = require('node:stream');
const { randomBytes } = require('node:crypto');
const { Accounts, validatePassword } = require('../gui/UI/services/accounts');

async function readPassword() {
  if (!process.stdin.isTTY) {
    const password = fs.readFileSync(0, 'utf8').replace(/\r?\n$/, '');
    if (!password.length) throw new Error('No password was received on standard input.');
    return password;
  }

  const mutedOutput = new Writable({ write(chunk, encoding, done) { done(); } });
  const terminal = createInterface({ input: process.stdin, output: mutedOutput, terminal: true, historySize: 0 });
  const controller = new AbortController();
  terminal.on('SIGINT', () => controller.abort());
  terminal.on('close', () => controller.abort());

  async function ask(prompt) {
    process.stderr.write(prompt);
    try { return await terminal.question('', { signal: controller.signal }); }
    finally { process.stderr.write('\n'); }
  }

  try {
    const password = await ask('New password: ');
    const confirmation = await ask('Confirm password: ');
    if (password !== confirmation) throw new Error('The passwords did not match.');
    return password;
  } catch (error) {
    if (controller.signal.aborted) throw new Error('Password entry cancelled.');
    throw error;
  } finally { terminal.close(); }
}

async function run() {
  const args = process.argv.slice(2);
  const generatePassword = args.at(-1) === '--generate-password';
  if (generatePassword) args.pop();
  const [action, username, filename = path.join(homedir(), '.marti', 'accounts.sqlite')] = args;
  if (!['create-admin', 'reset-password'].includes(action) || !username || args.length > 3 || filename.startsWith('--')) {
    throw new Error('Usage: node scripts/marti_accounts.js create-admin|reset-password USERNAME [DATABASE] [--generate-password]');
  }
  const password = generatePassword ? randomBytes(24).toString('base64url') : await readPassword();
  try { validatePassword(password); }
  catch (error) {
    throw new Error(`Received a password of length ${password.length}. ${error.message} You can also use --generate-password.`);
  }
  const accounts = new Accounts(path.resolve(filename), { initialise: action === 'create-admin' });
  try {
    if (action === 'create-admin') await accounts.addUser(username, password, true);
    else {
      const user = accounts.user(username);
      if (!user) throw new Error('Unknown user.');
      await accounts.resetPassword(user, password);
    }
    console.log(action === 'create-admin' ? 'Administrator created.' : 'Password reset and sessions revoked.');
    if (generatePassword) console.log('Generated password: ' + password);
  } finally { accounts.db.close(); }
}

run().catch(error => { console.error(error.message); process.exitCode = 1; });
