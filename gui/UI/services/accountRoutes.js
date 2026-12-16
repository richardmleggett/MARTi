const express = require('express');
const { Accounts, sessionLifetime, minimumPasswordLength, maximumPasswordLength } = require('./accounts');

const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[char]));

const publicAccountAssets = new Set([
  '/css/sb-admin-2.css', '/css/marti-brand.css', '/js/marti-brand.js', '/images/marti-santa-hat.svg'
]);

function page(title, content, head = '') {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>${title} · MARTi</title>
<link rel="stylesheet" href="/css/sb-admin-2.css">
${head}
</head>
<body class="bg-light"><main class="container py-5">${content}</main></body></html>`;
}

function returnPath(value) {
  if (typeof value !== 'string' || !/^\/(?:project\/[^/\\?#\s]+|sample\/[^/\\?#\s]+)?$/.test(value)) return '/';
  return value;
}

function loginPage(next, message = '') {
  return page('Sign in', `<section class="card shadow mx-auto" style="max-width: 28rem"><div class="card-body p-4">
<div class="marti-logo-full mb-4" aria-hidden="true"></div>
<h1 class="h4 text-center mb-2">Welcome to MARTi</h1>
<p class="text-center mb-4">Sign in to view your projects and sample results.</p>
${message ? `<p class="alert alert-danger" role="alert">${escapeHtml(message)}</p>` : ''}
<form action="/login" method="post">
<input type="hidden" name="next" value="${escapeHtml(next)}">
<div class="form-group"><label for="username">Username</label>
<input class="form-control" id="username" name="username" maxlength="64" autocomplete="username" required autofocus></div>
<div class="form-group"><label for="password">Password</label>
<input class="form-control" type="password" id="password" name="password" maxlength="${maximumPasswordLength}" autocomplete="current-password" required></div>
<button class="btn btn-primary" type="submit">Sign in</button></form></div></section>`,
  '<link rel="stylesheet" href="/css/marti-brand.css"><script src="/js/marti-brand.js" defer></script>');
}

function projectCount(count) {
  return `${count} ${count === 1 ? 'project' : 'projects'}`;
}

function administrationPage(accounts, message = '') {
  const users = accounts.users().map(user => {
    const username = escapeHtml(user.username);
    return `<tr id="account-${user.id}">
<th scope="row" class="align-middle">${username}</th>
<td class="align-middle text-nowrap">${user.admin ? 'Administrator' : 'Project member'}</td>
<td class="align-middle">${user.enabled ? 'Enabled' : 'Disabled'}</td>
<td class="align-middle text-nowrap">${user.admin ? 'All projects' : projectCount(accounts.projects(user.id).size)}</td>
<td class="text-right text-nowrap">
${!user.admin ? `<a class="btn btn-sm btn-outline-primary" href="/accounts/access/${encodeURIComponent(user.username)}"
  aria-label="Project access for ${username}">Project access</a>` : ''}
<a class="btn btn-sm btn-outline-secondary ml-1" href="${accountSettingsPath(user)}"
  aria-label="Account settings for ${username}">Account settings</a>
</td></tr>`;
  }).join('');
  return page('Manage users', `<a href="/">Back to MARTi</a><h1 class="h3 mt-3">Manage users</h1>
${message ? `<p class="alert alert-info" role="status">${escapeHtml(message)}</p>` : ''}
<section class="card mb-4"><div class="card-body"><h2 class="h5">Add a project member</h2>
<form method="post" action="/accounts/manage" class="form-inline" autocomplete="off">
<label class="sr-only" for="new-username">Username</label><input class="form-control mr-2" id="new-username"
  name="username" maxlength="64" placeholder="Username" autocomplete="off" autocapitalize="none" spellcheck="false" required>
<label class="sr-only" for="new-password">Password</label><input class="form-control mr-2" id="new-password"
  name="password" type="password" minlength="${minimumPasswordLength}" maxlength="${maximumPasswordLength}" autocomplete="new-password" placeholder="Password" required>
<button class="btn btn-primary" name="action" value="add">Add user</button></form></div></section>
<div class="card shadow"><div class="card-body">
<div id="accountSearchControl" hidden>
<label for="accountSearch" class="sr-only">Search usernames</label>
<input class="form-control form-control-sm mb-3" type="search" id="accountSearch" placeholder="Search usernames"
  autocomplete="off" autocapitalize="none" spellcheck="false">
</div>
<div class="table-responsive"><table class="table table-sm table-hover marti-data-table mb-0" aria-label="User accounts">
<thead><tr><th scope="col">Username</th><th scope="col">Role</th><th scope="col">Status</th>
<th scope="col">Projects</th><th scope="col"><span class="sr-only">Actions</span></th></tr></thead>
<tbody id="accountRows">${users}</tbody></table></div>
<div class="small text-muted" id="accountSearchStatus" role="status"></div></div></div>`,
  '<link rel="stylesheet" href="/css/tables.css"><script src="/js/marti-manage-users.js" defer></script>');
}

function accountSettingsPath(user) {
  return '/accounts/settings/' + encodeURIComponent(user.username);
}

function accountSettingsPage(user, { message = '', error = false } = {}) {
  const username = escapeHtml(user.username);
  const action = accountSettingsPath(user);
  return page('Account settings', `<a href="/accounts#account-${user.id}">Back to Manage users</a>
<h1 class="h3 mt-3">Account settings for ${username}</h1>
<p class="text-muted">${user.admin ? 'Administrator' : 'Project member'} · ${user.enabled ? 'Enabled' : 'Disabled'}</p>
${message ? `<p class="alert alert-${error ? 'warning' : 'info'}" role="status">${escapeHtml(message)}</p>` : ''}
<div class="card shadow"><div class="card-body">
<form class="mb-4" method="post" action="${action}">
<label for="accountResetPassword">New password</label>
<div class="form-inline">
<input class="form-control form-control-sm mr-2 mb-2" id="accountResetPassword" type="password" name="password"
  minlength="${minimumPasswordLength}" maxlength="${maximumPasswordLength}" autocomplete="new-password" required>
<button class="btn btn-sm btn-outline-secondary mb-2" name="action" value="reset">Reset password</button>
</div></form>
<form method="post" action="${action}">
<button class="btn btn-sm btn-outline-secondary" name="action" value="${user.enabled ? 'disable' : 'enable'}">${user.enabled ? 'Disable account' : 'Enable account'}</button>
<button class="btn btn-sm btn-outline-secondary" name="action" value="revoke-sessions">Sign out all sessions</button>
</form>
<details class="mt-3">
<summary class="text-danger">Delete account</summary>
<form method="post" action="${action}" class="mt-2">
<input type="hidden" name="accountId" value="${user.id}">
<p class="mb-2">Permanently delete <strong>${username}</strong>, remove its project memberships and sign out its active sessions?</p>
<button class="btn btn-sm btn-danger" name="action" value="delete">Delete ${username}</button>
</form></details></div></div>`);
}

function projectAccessPage(user, projects, current, message = '') {
  const configured = new Map(projects.map(project => [project.id, project.name]));
  const choices = [...new Set([...configured.keys(), ...current.projects])].map(id => ({
    id, name: configured.get(id) || 'Unavailable project', unavailable: !configured.has(id)
  }));
  choices.sort((a, b) => a.unavailable - b.unavailable ||
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
  const rows = choices.map(({ id, name, unavailable }, index) => `<li class="list-group-item py-2" data-access-project>
<div class="custom-control custom-checkbox">
<input type="checkbox" class="custom-control-input" id="access-${index}" name="project" value="${escapeHtml(id)}"
  ${current.projects.has(id) ? 'checked' : ''}>
<label class="custom-control-label text-break" for="access-${index}">${escapeHtml(name)}
${unavailable ? `<small class="text-muted">${escapeHtml(id)}</small>` : ''}</label>
</div></li>`).join('');

  return page('Project access', `<a href="/accounts#account-${user.id}">Back to Manage users</a>
<h1 class="h3 mt-3">Project access for ${escapeHtml(user.username)}</h1>
${message ? `<p class="alert alert-warning" role="alert">${escapeHtml(message)}</p>` : ''}
<form class="card shadow" id="projectAccessForm" method="post" action="/accounts/access/${encodeURIComponent(user.username)}" autocomplete="off">
<input type="hidden" name="revision" value="${current.revision}">
<div class="card-body">
<div id="projectAccessFilters" hidden>
<label for="projectAccessSearch" class="sr-only">Search projects</label>
<input type="search" class="form-control mb-3" id="projectAccessSearch" placeholder="Search projects" autocomplete="off">
<div class="d-flex flex-wrap justify-content-between mb-2">
<div class="btn-group btn-group-sm mb-1" role="group" aria-label="Filter projects">
<button type="button" class="btn btn-outline-secondary active" id="projectAccessAll" aria-pressed="true">All projects</button>
<button type="button" class="btn btn-outline-secondary" id="projectAccessAssigned" aria-pressed="false">Assigned only</button>
</div>
<button type="button" class="btn btn-sm btn-outline-primary mb-1" id="projectAccessSelectShown">Select all shown</button>
</div></div>
<ul class="list-group" id="projectAccessList" style="max-height: 24rem; overflow-y: auto">${rows}</ul>
<p class="text-muted mb-0" id="projectAccessEmpty" ${choices.length ? 'hidden' : ''}>No projects found.</p>
</div>
<div class="card-footer d-flex flex-wrap align-items-center justify-content-between">
<p class="mb-2 mb-sm-0 mr-3" id="projectAccessSummary" role="status">${projectCount(current.projects.size)} assigned</p>
<button type="submit" class="btn btn-primary" id="projectAccessSave">Save access</button>
</div>
</form>`, '<script src="/js/marti-project-access.js" defer></script>');
}

function configureAccounts(app, filename, publicOrigin, projects, disconnectInvalidSessions) {
  const url = new URL(publicOrigin);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.origin !== publicOrigin || (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback))) {
    throw new Error('Set an HTTPS account origin, or an HTTP localhost origin for local testing.');
  }
  const accounts = new Accounts(filename);
  const secure = url.protocol === 'https:';
  const cookie = secure ? '__Host-marti-session' : 'marti-session';
  const cookieOptions = { secure, httpOnly: true, sameSite: 'lax', path: '/' };
  const getToken = req => (req.headers.cookie || '').split(';').map(value => value.trim())
    .find(value => value.startsWith(cookie + '='))?.slice(cookie.length + 1);
  const session = req => accounts.session(getToken(req));
  const validOrigin = req => req.headers.origin === url.origin;
  const form = express.urlencoded({ extended: false, limit: '8kb' });
  const attempts = new Map();
  let passwordChecks = 0;

  const signInUrl = next => url.origin + '/login?next=' + encodeURIComponent(returnPath(next));

  app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    res.set('Referrer-Policy', 'same-origin');
    res.set('Content-Security-Policy', "frame-ancestors 'none'; form-action 'self'; base-uri 'self'");
    if (loopback && !secure && req.method === 'GET' && req.headers.host?.toLowerCase() !== url.host &&
      (req.path === '/' || req.path === '/login' || /^\/(sample|project)\//.test(req.path))) {
      return res.redirect(signInUrl(req.path === '/login' ? req.query.next : req.path));
    }
    next();
  });
  app.get('/login', (req, res) => {
    const next = returnPath(req.query.next);
    if (session(req)) return res.redirect(next);
    res.send(loginPage(next));
  });
  app.post('/login', form, async (req, res, nextMiddleware) => {
    const body = req.body || {};
    const next = returnPath(body.next);
    if (!validOrigin(req)) {
      return res.status(403).send(page('Sign in', `<h1 class="h4">Open MARTi at its configured address</h1>
<p>Sign-in requests must come from ${escapeHtml(url.origin)}.</p>
<a class="btn btn-primary" href="${escapeHtml(signInUrl(next))}">Open the sign-in page</a>`));
    }
    const username = typeof body.username === 'string' ? body.username.trim().toLowerCase().slice(0, 64) : '';
    const now = Date.now();
    for (const [key, entry] of attempts) if (entry.until <= now) attempts.delete(key);
    const attempt = attempts.get(username) || { count: 0, until: now + 5 * 60 * 1000 };
    if (attempt.count >= 10 || attempts.size >= 4096 || passwordChecks >= 2) {
      return res.status(429).send(loginPage(next, 'Too many sign-in attempts. Try again shortly.'));
    }
    attempt.count++;
    attempts.set(username, attempt);
    passwordChecks++;
    try {
      const user = await accounts.authenticate(username, body.password);
      if (!user) return res.status(401).send(loginPage(next, 'Sign-in failed. Check your username and password.'));
      attempts.delete(username);
      accounts.signOut(getToken(req));
      disconnectInvalidSessions();
      res.cookie(cookie, accounts.createSession(user), { ...cookieOptions, maxAge: sessionLifetime });
      res.redirect(303, next);
    } catch (error) { nextMiddleware(error); }
    finally { passwordChecks--; }
  });

  app.use((req, res, next) => {
    if (publicAccountAssets.has(req.path) && (req.method === 'GET' || req.method === 'HEAD')) return next();
    req.martiUser = session(req);
    if (!req.martiUser) {
      if (req.method === 'GET' && (req.path === '/' || /^\/(sample|project)\//.test(req.path))) {
        return res.redirect('/login?next=' + encodeURIComponent(returnPath(req.path)));
      }
      return res.sendStatus(401);
    }
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !validOrigin(req)) return res.sendStatus(403);
    next();
  });

  app.post('/logout', (req, res) => {
    accounts.signOut(getToken(req));
    disconnectInvalidSessions();
    res.clearCookie(cookie, cookieOptions).redirect(303, '/login');
  });
  app.get('/accounts', (req, res) => {
    if (!req.martiUser.admin) return res.status(403).send(page('Manage users',
      '<h1 class="h4">Administrator access required</h1><p>Sign in as a MARTi administrator to manage users.</p><a href="/">Back to MARTi</a>'));
    const message = req.query.deleted === '1' ? 'Account deleted.' : req.query.access === 'saved' ? 'Project access saved.' : '';
    res.send(administrationPage(accounts, message));
  });
  app.get('/accounts/access/:username', (req, res) => {
    if (!req.martiUser.admin) return res.sendStatus(403);
    const user = accounts.user(req.params.username);
    if (!user || user.admin) return res.sendStatus(404);
    res.send(projectAccessPage(user, projects(), accounts.projectAccess(user)));
  });
  app.post('/accounts/access/:username', express.urlencoded({ extended: false, limit: '256kb', parameterLimit: 5000 }),
    (req, res, next) => {
      if (!req.martiUser.admin) return res.sendStatus(403);
      const user = accounts.user(req.params.username);
      if (!user || user.admin) return res.sendStatus(404);
      const { revision, project } = req.body || {};
      const available = projects();
      const selected = new Set(Array.isArray(project) ? project : project === undefined ? [] : [project]);
      let change;
      try {
        change = accounts.replaceProjectAccess(user, revision, selected, new Set(available.map(entry => entry.id)));
      } catch (error) {
        if (error.code?.startsWith('ERR_SQLITE')) return next(error);
        return res.status(400).send(projectAccessPage(user, available, accounts.projectAccess(user), error.message));
      }
      if (!change) {
        return res.status(409).send(projectAccessPage(user, available, accounts.projectAccess(user),
          'Project access changed while this page was open. Review the current assignments before saving.'));
      }
      if (change.removed) disconnectInvalidSessions();
      res.redirect(303, '/accounts?access=saved#account-' + user.id);
  });
  app.get('/accounts/settings/:username', (req, res) => {
    if (!req.martiUser.admin) return res.sendStatus(403);
    const user = accounts.user(req.params.username);
    if (!user) return res.sendStatus(404);
    res.send(accountSettingsPage(user, { message: req.query.updated === '1' ? 'Account updated.' : '' }));
  });

  async function manageAccount(req, res, next) {
    if (!req.martiUser.admin) return res.sendStatus(403);
    const { action, username, project, password, accountId } = req.body || {};
    const settings = req.params.username !== undefined;
    const user = settings ? accounts.user(req.params.username) : accounts.user(username);
    if (settings && !user) return res.sendStatus(404);
    try {
      if (action === 'add' && !settings) await accounts.addUser(username, password);
      else {
        if (!user) throw new Error('That account is unavailable.');
        if (!settings && (action === 'grant' || action === 'revoke')) {
          if (action === 'grant' && !projects().some(entry => entry.id === project)) throw new Error('That project is unavailable.');
          accounts.setMembership(user.id, project, action === 'grant');
        } else if (action === 'disable' || action === 'enable') accounts.setEnabled(user, action === 'enable');
        else if (action === 'delete') {
          if (String(user.id) !== accountId) throw new Error('Reload Manage users before deleting this account.');
          accounts.deleteUser(user);
        } else if (action === 'reset') await accounts.resetPassword(user, password);
        else if (action === 'revoke-sessions') accounts.revokeSessions(user.id);
        else throw new Error('Choose a valid account action.');
      }
      disconnectInvalidSessions();
      if (!session(req)) return res.redirect(303, '/login');
      if (action === 'delete') return res.redirect(303, '/accounts?deleted=1');
      res.redirect(303, settings ? accountSettingsPath(user) + '?updated=1' : '/accounts');
    } catch (error) {
      if (error.code?.startsWith('ERR_SQLITE')) return next(error);
      res.status(400).send(settings
        ? accountSettingsPage(user, { message: error.message, error: true })
        : administrationPage(accounts, error.message));
    }
  }

  app.post('/accounts/manage', form, manageAccount);
  app.post('/accounts/settings/:username', form, manageAccount);
  return { accounts, getToken, session, validOrigin };
}

module.exports = { configureAccounts };
