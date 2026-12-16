const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomBytes, scrypt, timingSafeEqual } = require('node:crypto');
const { promisify } = require('node:util');

const deriveKey = promisify(scrypt);
const passwordOptions = { N: 2 ** 16, r: 8, p: 2, maxmem: 80 * 1024 * 1024 };
const sessionLifetime = 12 * 60 * 60 * 1000;
const minimumPasswordLength = 10;
const maximumPasswordLength = 256;

function sessionHash(token) {
  return createHash('sha256').update(token).digest('hex');
}

function usernameKey(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function validatePassword(password) {
  if (typeof password !== 'string' || password.length < minimumPasswordLength || password.length > maximumPasswordLength) {
    throw new Error(`Use a password between ${minimumPasswordLength} and ${maximumPasswordLength} characters.`);
  }
}

async function hashPassword(password) {
  validatePassword(password);
  const salt = randomBytes(16);
  const digest = await deriveKey(password, salt, 32, passwordOptions);
  return salt.toString('hex') + ':' + digest.toString('hex');
}

class Accounts {
  constructor(filename, { initialise = false } = {}) {
    let DatabaseSync;
    try { ({ DatabaseSync } = require('node:sqlite')); }
    catch (_) { throw new Error('MARTi accounts require Node.js 22.13 or later with SQLite enabled.'); }
    if (initialise) {
      fs.mkdirSync(path.dirname(filename), { recursive: true, mode: 0o700 });
      try { fs.closeSync(fs.openSync(filename, 'wx', 0o600)); }
      catch (error) { if (error.code !== 'EEXIST') throw error; }
    }
    const info = fs.lstatSync(filename);
    if (!info.isFile() || (info.mode & 0o077)) throw new Error('The accounts database must be a regular file with permissions 0600.');
    this.db = new DatabaseSync(filename);
    this.db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 2000;');
    if (initialise) this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE, password TEXT NOT NULL,
        admin INTEGER NOT NULL DEFAULT 0, enabled INTEGER NOT NULL DEFAULT 1
      );
      CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS project_members (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, project_id TEXT NOT NULL,
        PRIMARY KEY (user_id, project_id)
      );
    `);
    if (!initialise && !this.db.prepare('SELECT 1 FROM users WHERE admin = 1 AND enabled = 1').get()) {
      throw new Error('Create an administrator with scripts/marti_accounts.js before enabling accounts.');
    }
  }

  user(username) {
    return this.db.prepare('SELECT id, username, admin, enabled FROM users WHERE username = ?').get(usernameKey(username));
  }

  users() {
    return this.db.prepare('SELECT id, username, admin, enabled FROM users ORDER BY username').all();
  }

  projects(userId) {
    return new Set(this.db.prepare('SELECT project_id FROM project_members WHERE user_id = ?').all(userId)
      .map(row => row.project_id));
  }

  projectAccess(user) {
    const account = this.db.prepare('SELECT password FROM users WHERE id = ? AND username = ? AND admin = 0')
      .get(user.id, user.username);
    if (!account) throw new Error('This project member is no longer available.');
    const projects = this.projects(user.id);
    // The password salt distinguishes a recreated account even if SQLite reuses its row ID.
    const revision = createHash('sha256')
      .update(JSON.stringify([user.id, account.password.split(':')[0], [...projects].sort()])).digest('hex');
    return { projects, revision };
  }

  replaceProjectAccess(user, revision, selected, available) {
    this.db.exec('BEGIN IMMEDIATE');
    let committed = false;
    try {
      const current = this.projectAccess(user);
      if (current.revision !== revision) return null;
      const added = [...selected].filter(id => !current.projects.has(id));
      const removed = [...current.projects].filter(id => !selected.has(id));
      if (added.some(id => !available.has(id))) throw new Error('A selected project is no longer available.');

      const grant = this.db.prepare('INSERT INTO project_members VALUES (?, ?)');
      const revoke = this.db.prepare('DELETE FROM project_members WHERE user_id = ? AND project_id = ?');
      for (const id of added) grant.run(user.id, id);
      for (const id of removed) revoke.run(user.id, id);
      if (removed.length) this.revokeSessions(user.id);
      this.db.exec('COMMIT');
      committed = true;
      return { added: added.length, removed: removed.length };
    } finally {
      if (!committed) {
        try { this.db.exec('ROLLBACK'); } catch (_) { /* SQLite can already have rolled back on an error. */ }
      }
    }
  }

  async addUser(input, password, admin = false) {
    const username = usernameKey(input);
    if (!/^[a-z0-9][a-z0-9._-]{0,63}$/.test(username)) throw new Error('Use a username with up to 64 letters, digits, dots, underscores or hyphens.');
    if (this.user(username)) throw new Error('That username already exists.');
    const hash = await hashPassword(password);
    try { this.db.prepare('INSERT INTO users (username, password, admin) VALUES (?, ?, ?)').run(username, hash, Number(admin)); }
    catch (error) {
      if (this.user(username)) throw new Error('That username already exists.');
      throw error;
    }
  }

  async authenticate(username, password) {
    if (typeof password !== 'string' || password.length > maximumPasswordLength) return null;
    const user = this.db.prepare('SELECT * FROM users WHERE username = ?').get(usernameKey(username));
    const [salt, expected] = user ? user.password.split(':') : ['00'.repeat(16), '00'.repeat(32)];
    const digest = await deriveKey(password, Buffer.from(salt, 'hex'), 32, passwordOptions);
    if (!timingSafeEqual(digest, Buffer.from(expected, 'hex')) || !user?.enabled) return null;
    const current = this.db.prepare('SELECT password, enabled FROM users WHERE id = ?').get(user.id);
    if (!current?.enabled || current.password !== user.password) return null;
    return this.user(user.username);
  }

  createSession(user) {
    const token = randomBytes(32).toString('base64url');
    this.db.prepare('DELETE FROM sessions WHERE expires <= ?').run(Date.now());
    this.db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(sessionHash(token), user.id, Date.now() + sessionLifetime);
    return token;
  }

  session(token) {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token || '')) return null;
    return this.db.prepare(`SELECT users.id, username, admin, expires FROM sessions JOIN users ON users.id = user_id
      WHERE token = ? AND expires > ? AND enabled = 1`).get(sessionHash(token), Date.now()) || null;
  }

  signOut(token) {
    if (token) this.db.prepare('DELETE FROM sessions WHERE token = ?').run(sessionHash(token));
  }

  revokeSessions(userId) {
    this.db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
  }

  setMembership(userId, projectId, grant) {
    if (grant) this.db.prepare('INSERT OR IGNORE INTO project_members VALUES (?, ?)').run(userId, projectId);
    else {
      const removed = this.db.prepare('DELETE FROM project_members WHERE user_id = ? AND project_id = ?').run(userId, projectId);
      if (removed.changes) this.revokeSessions(userId);
    }
  }

  removeProject(projectId) {
    const users = this.db.prepare('SELECT user_id FROM project_members WHERE project_id = ?').all(projectId);
    this.db.prepare('DELETE FROM project_members WHERE project_id = ?').run(projectId);
    for (const user of users) this.revokeSessions(user.user_id);
  }

  setEnabled(user, enabled) {
    const result = this.db.prepare(`UPDATE users SET enabled = ? WHERE id = ?
      AND (? = 1 OR admin = 0 OR EXISTS (SELECT 1 FROM users WHERE admin = 1 AND enabled = 1 AND id != ?))`)
      .run(Number(enabled), user.id, Number(enabled), user.id);
    if (!result.changes) throw new Error('Keep at least one administrator enabled.');
    if (!enabled) this.revokeSessions(user.id);
  }

  deleteUser(user) {
    const result = this.db.prepare(`DELETE FROM users WHERE id = ? AND username = ?
      AND (admin = 0 OR enabled = 0 OR EXISTS (SELECT 1 FROM users WHERE admin = 1 AND enabled = 1 AND id != ?))`)
      .run(user.id, user.username, user.id);
    if (!result.changes) {
      if (!this.user(user.username)) throw new Error('That account is unavailable.');
      throw new Error('Keep at least one administrator enabled.');
    }
  }

  async resetPassword(user, password) {
    const current = this.db.prepare('SELECT password FROM users WHERE id = ? AND username = ?').get(user.id, user.username);
    if (!current) throw new Error('That account is unavailable.');
    const hash = await hashPassword(password);
    const result = this.db.prepare('UPDATE users SET password = ? WHERE id = ? AND username = ? AND password = ?')
      .run(hash, user.id, user.username, current.password);
    if (!result.changes) throw new Error('That account changed. Reload Manage users and try again.');
    this.revokeSessions(user.id);
  }
}

module.exports = { Accounts, sessionLifetime, minimumPasswordLength, maximumPasswordLength, validatePassword };
