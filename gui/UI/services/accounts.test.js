const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { Accounts } = require('./accounts');

let sqliteAvailable = true;
try { require('node:sqlite'); }
catch (_) { sqliteAvailable = false; }

test('account sessions, memberships and revocation survive reopening the database', { skip: !sqliteAvailable }, async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'marti-accounts-'));
  const filename = path.join(directory, 'accounts.sqlite');
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const initial = new Accounts(filename, { initialise: true });
  const password = 'fixture-10';
  await assert.rejects(initial.addUser('too-short', 'fixture-9'), /between 10 and 256/);
  await initial.addUser('Admin', password, true);
  await initial.addUser('Member', password);
  const member = initial.user('MEMBER');
  initial.setMembership(member.id, 'project-a', true);
  initial.setMembership(member.id, 'project-b', true);
  const token = initial.createSession(member);
  assert.equal(await initial.authenticate('Member', 'incorrect password'), null);
  assert.equal((await initial.authenticate('Member', password)).id, member.id);
  assert.equal(initial.db.prepare('SELECT password FROM users WHERE id = ?').get(member.id).password.includes(password), false);
  initial.db.close();

  const reopened = new Accounts(filename);
  try {
    assert.equal(reopened.session(token).id, member.id);
    assert.deepEqual([...reopened.projects(member.id)], ['project-a', 'project-b']);
    reopened.setMembership(member.id, 'project-a', false);
    assert.equal(reopened.session(token), null);
    assert.deepEqual([...reopened.projects(member.id)], ['project-b']);
    const nextToken = reopened.createSession(member);
    reopened.setEnabled(member, false);
    assert.equal(reopened.session(nextToken), null);
    assert.throws(() => reopened.setEnabled(reopened.user('admin'), false), /administrator enabled/);
    reopened.setEnabled(member, true);
    const deletionToken = reopened.createSession(member);
    reopened.deleteUser(member);
    assert.equal(reopened.user('member'), undefined);
    assert.equal(reopened.session(deletionToken), null);
    assert.deepEqual([...reopened.projects(member.id)], []);
    const admin = reopened.user('admin');
    assert.throws(() => reopened.deleteUser(admin), /administrator enabled/);
    await reopened.addUser('backup-admin', password, true);
    reopened.deleteUser(admin);
    assert.equal(reopened.user('admin'), undefined);
    assert.equal(reopened.user('backup-admin').enabled, 1);
  } finally { reopened.db.close(); }
});

test('saving project access is atomic and only revokes sessions when access is removed', { skip: !sqliteAvailable }, async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'marti-project-access-'));
  const accounts = new Accounts(path.join(directory, 'accounts.sqlite'), { initialise: true });
  t.after(() => {
    accounts.db.close();
    fs.rmSync(directory, { recursive: true, force: true });
  });
  await accounts.addUser('member', 'fixture-10');
  const member = accounts.user('member');
  const token = accounts.createSession(member);
  const available = new Set(['project-a', 'project-b', 'project-c']);
  const before = accounts.projectAccess(member);
  const both = new Set(['project-a', 'project-b']);

  assert.deepEqual(accounts.replaceProjectAccess(member, before.revision, both, available), { added: 2, removed: 0 });
  assert.equal(accounts.session(token).id, member.id);
  assert.equal(accounts.replaceProjectAccess(member, before.revision, new Set(), available), null);
  const afterGrant = accounts.projectAccess(member);
  assert.deepEqual(afterGrant.projects, both);
  assert.throws(() => accounts.replaceProjectAccess(member, afterGrant.revision, new Set(['missing']), available),
    /no longer available/);
  assert.deepEqual(accounts.projects(member.id), both);
  assert.equal(accounts.session(token).id, member.id);
  assert.deepEqual(accounts.replaceProjectAccess(member, afterGrant.revision, new Set(['project-c']), available),
    { added: 1, removed: 2 });
  assert.deepEqual(accounts.projects(member.id), new Set(['project-c']));
  assert.equal(accounts.session(token), null);
});
