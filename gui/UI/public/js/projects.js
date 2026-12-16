var martiProjects = [];
var browsingStarted = false;
var browsingInitialising = false;
var browsingRequest = 0;
var projectRefreshTimer;

function rememberMartiBrowsing(view) {
  try { localStorage.setItem('martiBrowsing', JSON.stringify({ view: view, project: clientProject })); }
  catch (_) { /* Browsing also works without storage. */ }
}

function initialiseMartiBrowsing() {
  if (!uuid || browsingStarted || browsingInitialising) return;
  browsingInitialising = true;
  $('#martiBrowsingStatus').text('Loading projects…');
  $('#martiBrowsingRetry').prop('hidden', true);
  requestMartiBrowsing('projects-request', { clientId: uuid }, function(error, response) {
    browsingInitialising = false;
    if (error || !Array.isArray(response && response.projects)) {
      showMartiBrowsingError('MARTi could not load the project list.');
      return;
    }
    browsingStarted = true;
    martiProjects = response.projects;
    if (restrictedProjectBrowsing) {
      if (response.unavailableProject) {
        showMartiBrowsingError('This project link is unavailable.');
        return;
      }
      clientProject = response.defaultProject;
      if (!clientSample) openMartiSamples(clientProject);
      return;
    }
    var saved;
    try { saved = JSON.parse(localStorage.getItem('martiBrowsing')); } catch (_) { /* Use defaults. */ }
    var projectLink = window.location.pathname.startsWith('/project/');
    var project = (projectLink ? response.currentProject : saved && saved.project) || response.defaultProject;
    if (!martiProjects.some(function(item) { return item.id === project; })) project = response.defaultProject;
    if (clientSample) { clientProject = project; return; }
    var showProjects = martiProjects.length > 1 && (!response.hasDefaultProject || !saved || saved.view === 'Projects');
    if (!projectLink && (showProjects || !response.hasWatchedFolders || (martiAccount && !martiProjects.length))) {
      clientProject = project;
      openMartiProjects();
    } else {
      openMartiSamples(project);
    }
  });
}

function requestMartiBrowsing(event, request, done, isCurrent) {
  socket.timeout(4000).emit(event, request, function(error, response) {
    if (isCurrent && !isCurrent()) return;
    if (!error) return done(null, response);
    socket.timeout(4000).emit(event, request, done);
  });
}

function showMartiBrowsingError(message) {
  var status = $('#martiBrowsingStatus');
  if (!status.length) {
    status = $('<div>', { id: 'martiBrowsingStatus', class: 'alert alert-warning', role: 'status' }).prependTo('#response');
    $('<button>', { id: 'martiBrowsingRetry', type: 'button', class: 'btn btn-sm btn-outline-primary mb-3', text: 'Reload MARTi' })
      .insertAfter(status).on('click', function() { window.location.reload(); });
  }
  status.text(message);
  $('#martiBrowsingRetry').prop('hidden', false);
}

function loadMartiBrowsingView(view, ready) {
  var requestId = browsingRequest;
  currentPage = view;
  activeSidebarIcon($('#' + view.toLowerCase() + '-item'));
  $('h1#pageTitle').text(view);
  rememberMartiBrowsing(view);
  urlFormat();
  $.ajax({ url: '/' + view.toLowerCase() + '.html', timeout: 10000 }).done(function(html) {
    if (currentPage !== view || requestId !== browsingRequest) return;
    $('#response').html(html);
    window.scrollTo(0, 0);
    ready();
    renderComparisonSelection();
  }).fail(function() {
    if (currentPage === view && requestId === browsingRequest) {
      showMartiBrowsingError('MARTi could not load the ' + view + ' page.');
    }
  });
  renderComparisonSelection();
}

function scheduleMartiProjectRefresh() {
  clearTimeout(projectRefreshTimer);
  projectRefreshTimer = setTimeout(refreshMartiProjects, 150);
}

function projectIconClasses(icon) {
  return 'fas fa-fw fa-' + (icon || 'folder');
}

function openMartiProjects() {
  if (restrictedProjectBrowsing) return;
  browsingRequest++;
  loadMartiBrowsingView('Projects', function() {
    $('#martiWatchedFoldersGuide').prop('hidden', restrictedMode);
    $('#martiWatchedFoldersRestrictedGuide').prop('hidden', !restrictedMode);
    if (!restrictedMode) {
      initialiseProjectCreation();
      $('#martiShowWatchedFolders').prop('hidden', false);
    }
    refreshMartiProjects();
  });
}

function refreshMartiProjects() {
  if (currentPage !== 'Projects' || !$('#martiProjectRows').length) return;
  var rowsElement = $('#martiProjectRows')[0];
  requestMartiBrowsing('projects-request', { clientId: uuid }, function(error, response) {
    if (currentPage !== 'Projects' || $('#martiProjectRows')[0] !== rowsElement) return;
    if (error || !Array.isArray(response && response.projects)) {
      $('#martiProjectStatus').text('MARTi could not refresh the project list.');
      return;
    }
    martiProjects = response.projects;
    var empty = !martiProjects.length;
    $('#martiProjectsResults').prop('hidden', empty);
    $('#martiProjectsEmpty').prop('hidden', !empty);
    $('[data-create-project]').each(function() {
      this.hidden = restrictedMode || !response.hasWatchedFolders || ($(this).closest('#martiProjectsEmpty').length > 0) !== empty;
    });
    $('#martiProjectsEmptyTitle').text(martiAccount && restrictedMode ? 'You have no assigned projects.' : restrictedMode ? 'No projects have been configured.' : 'No projects yet.');
    $('#martiProjectsEmptyText').text(restrictedMode ? 'Contact your MARTi administrator for project access.' :
      response.hasWatchedFolders ? 'Create a project to group samples you already have loaded in MARTi.' :
      'Use Watched folders to add a MARTi output folder and load its sample results.');
    if (empty) {
      $('#martiProjectStatus').text('');
      return;
    }
    function draw() {
      var query = $('#martiProjectSearch').val().trim().toLowerCase();
      var rows = $('#martiProjectRows').empty();
      martiProjects.filter(function(project) {
        return (project.name + ' ' + project.description).toLowerCase().includes(query);
      }).forEach(function(project) {
        var row = $('<tr>').appendTo(rows);
        var projectUrl = '/project/' + encodeURIComponent(project.id);
        function openProject(event) {
          if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          openMartiSamples(project.id);
        }
        var projectLink = $('<a>', { href: projectUrl }).on('click', openProject).appendTo($('<td>').appendTo(row));
        $('<i>', { class: projectIconClasses(project.icon) + ' martiProjectIcon mr-2', 'aria-hidden': 'true' }).appendTo(projectLink);
        projectLink.append(document.createTextNode(project.name));
        $('<td>').text(project.description || '—').appendTo(row);
        $('<td>', { 'data-sort-number': project.samples }).text(project.samples).appendTo(row);
        $('<td>', { 'data-sort-number': project.latestAnalysis ?? '' })
          .text(project.latestAnalysis === null ? '—' : new Date(project.latestAnalysis).toLocaleString()).appendTo(row);
        var actions = $('<td>', { class: 'text-right text-nowrap' }).appendTo(row);
        $('<a>', { href: projectUrl, class: 'btn btn-sm btn-outline-secondary', text: 'View samples',
          'aria-label': 'View samples for ' + project.name })
          .on('click', openProject)
          .appendTo(actions);
        if (!restrictedMode) {
          $('<button>', { type: 'button', class: 'btn btn-sm btn-outline-secondary ml-2', text: 'Manage',
            'data-manage-project': project.id, 'aria-label': 'Manage project ' + project.name }).appendTo(actions);
        }
      });
      sortMartiTableRows(rows.closest('table')[0]);
      $('#martiProjectStatus').text(rows.children().length ? '' : 'No matching projects.');
    }
    $('#martiProjectSearch').off('.martiProjects').on('input.martiProjects', draw);
    draw();
  });
}

socket.on('watched-folders-updated', function() {
  if (currentPage === 'Projects') scheduleMartiProjectRefresh();
  $('#martiWatchedFoldersModal').trigger('marti:refresh');
});

function initialiseWatchedFolders() {
  var modal = $('#martiWatchedFoldersModal');
  var form = $('#martiAddWatchedFolder');
  var input = $('#martiWatchedFolderPath');
  var browse = $('#martiBrowseWatchedFolders');
  var picker = $('#martiWatchedFolderPicker');
  var folderLocation = $('#martiWatchedFolderLocation');
  var subfolders = $('#martiWatchedFolderChildren');
  var up = $('#martiWatchedFolderUp');
  var watchCurrent = $('#martiWatchCurrentFolder');
  var rows = $('#martiWatchedFolderRows');
  var status = $('#martiWatchedFoldersStatus');
  var confirm = $('#martiStopWatchingConfirm');
  var target = null;
  var busy = false;
  var settingsError = '';
  var browsing = false;
  var currentFolder = null;
  var alreadyWatched = false;
  var opener = null;
  var startWithPicker = false;

  function updateControls() {
    var disabled = busy || Boolean(target) || Boolean(settingsError);
    form.find('input, button').prop('disabled', disabled);
    rows.find('button').prop('disabled', disabled);
    confirm.find('button').prop('disabled', busy);
    picker.find('button').prop('disabled', disabled);
    up.prop('disabled', disabled || !currentFolder?.parent);
    watchCurrent.prop('disabled', disabled || !currentFolder || alreadyWatched)
      .text(alreadyWatched ? 'Already watched' : 'Watch this folder');
  }

  function updateFolderVisibility() {
    var hasFolders = Boolean(rows.children().length);
    $('#martiWatchedFoldersTable').prop('hidden', browsing || !hasFolders);
    $('#martiWatchedFoldersEmpty').prop('hidden', browsing || hasFolders);
  }

  function showPicker(show) {
    browsing = show;
    picker.prop('hidden', !show);
    browse.attr('aria-expanded', String(show)).text(show ? 'Close browser' : 'Browse…');
    if (!show) {
      currentFolder = null;
      alreadyWatched = false;
      folderLocation.text('');
      subfolders.empty();
    }
    updateFolderVisibility();
    updateControls();
  }

  function renderPicker(response) {
    currentFolder = response.folder;
    alreadyWatched = response.watched;
    folderLocation.text(currentFolder.directory);
    subfolders.empty();
    for (const folder of currentFolder.subfolders) {
      $('<button>', { type: 'button', class: 'list-group-item list-group-item-action py-1 text-break', text: folder.name })
        .prepend($('<i>', { class: 'fas fa-folder mr-2', 'aria-hidden': 'true' }))
        .appendTo(subfolders).on('click', function() {
          request('browse', { directory: folder.directory });
        });
    }
    if (!currentFolder.subfolders.length) subfolders.text('No subfolders.');
  }

  function render(folders) {
    rows.empty();
    folders.forEach(function(folder) {
      var row = $('<tr>').appendTo(rows);
      var directory = $('<td>', { class: 'text-break', text: folder.directory, 'data-sort-text': folder.directory }).appendTo(row);
      if (!folder.available) $('<div>', { class: 'small text-muted', text: 'Folder unavailable' }).appendTo(directory);
      $('<td>', { text: folder.sources.join(', ') }).appendTo(row);
      var actions = $('<td>', { class: 'text-right text-nowrap' }).appendTo(row);
      if (!folder.removable) return;
      $('<button>', { type: 'button', class: 'btn btn-sm btn-outline-danger', text: 'Stop watching',
        'aria-label': 'Stop watching ' + folder.directory }).appendTo(actions).on('click', function() {
        target = folder;
        $('#martiStopWatchingPath').text(folder.directory);
        confirm.prop('hidden', false);
        status.text('');
        updateControls();
        $('#martiCancelStopWatching').trigger('focus');
      });
    });
    sortMartiTableRows(rows.closest('table')[0]);
    updateFolderVisibility();
  }

  function request(action, data) {
    if (busy) return;
    busy = true;
    updateControls();
    status.text(action === 'list' || action === 'browse' ? 'Loading folders…' : action === 'add' ? 'Adding folder…' : 'Stopping watcher…');
    socket.timeout(10000).emit('watched-folders-request', { clientId: uuid, action: action, ...data }, function(error, response) {
      busy = false;
      settingsError = response?.settingsError || '';
      var problem = response?.error || (error || !response ?
        (action === 'browse' || action === 'list' ? 'MARTi could not load the folder list.' :
          'MARTi did not confirm the change. Reopen Watched folders to check the list.') : '');
      if (action === 'browse' && !problem) renderPicker(response);
      if ((action === 'add' || action === 'remove') && !problem) {
        target = null;
        confirm.prop('hidden', true);
        if (action === 'add') {
          input.val('');
          showPicker(false);
        }
        scheduleMartiProjectRefresh();
      }
      if (response?.folders) render(response.folders);
      updateControls();
      status.text(problem || settingsError || (action === 'add' ? 'Folder added. MARTi is scanning for results.' :
        action === 'remove' ? 'Watch removed.' : ''));
      if (action === 'list' && startWithPicker) {
        startWithPicker = false;
        if (!problem && !settingsError) browse.trigger('click');
      }
      if (action === 'browse' && !problem) folderLocation.trigger('focus');
      if ((action === 'add' && !browsing) || (action === 'remove' && !problem)) input.trigger('focus');
    });
  }

  $(document).on('click', '[data-open-watched-folders]', function() {
    if (restrictedMode) return;
    opener = this;
    startWithPicker = this.hasAttribute('data-browse-for-results');
    modal.modal('show');
  });
  modal.on('show.bs.modal', function() { request('list'); });
  modal.on('shown.bs.modal', function() { input.trigger('focus'); });
  modal.on('hide.bs.modal', function(event) { if (busy) event.preventDefault(); });
  modal.on('hidden.bs.modal', function() {
    target = null;
    confirm.prop('hidden', true);
    showPicker(false);
    input.val('');
    if (opener?.isConnected) $(opener).trigger('focus');
    else if (currentPage === 'Samples') $('#sampleSearchInput').trigger('focus');
    opener = null;
  });
  modal.on('marti:refresh', function() {
    if (modal.hasClass('show') && !target) {
      if (browsing && currentFolder) request('browse', { directory: currentFolder.directory });
      else if (!browsing) request('list');
    }
  });
  form.on('submit', function(event) {
    event.preventDefault();
    request('add', { directory: input.val() });
  });
  browse.on('click', function() {
    showPicker(!browsing);
    status.text('');
    if (browsing) request('browse', { directory: input.val().trim() || undefined });
  });
  $('#martiWatchedFolderHome').on('click', function() { request('browse'); });
  up.on('click', function() {
    if (currentFolder?.parent) request('browse', { directory: currentFolder.parent });
  });
  watchCurrent.on('click', function() {
    if (currentFolder && !alreadyWatched) request('add', { directory: currentFolder.directory });
  });
  $('#martiCancelStopWatching').on('click', function() {
    var label = 'Stop watching ' + target.directory;
    target = null;
    confirm.prop('hidden', true);
    status.text('');
    updateControls();
    rows.find('button').filter(function() { return this.getAttribute('aria-label') === label; }).trigger('focus');
  });
  $('#martiStopWatching').on('click', function() {
    if (target) request('remove', { key: target.key });
  });
}

$(initialiseWatchedFolders);

function refreshAfterProjectChange(change) {
  if (change?.previous && clientProject === change.previous && change.previous !== change.project) {
    clientProject = change.project || '';
    if (currentPage === 'Samples' && !change.project) {
      openMartiProjects();
      return;
    }
    if (currentPage === 'Samples' || currentPage === 'Projects') {
      rememberMartiBrowsing(currentPage);
      urlFormat();
    }
  }
  if (currentPage === 'Samples' || currentPage === 'Projects') {
    socket.emit('current-compare-samples-request', { clientId: uuid });
  }
  if (currentPage === 'Projects') scheduleMartiProjectRefresh();
  if (currentPage === 'Samples') {
    requestMartiBrowsing('projects-request', { clientId: uuid }, function(error, response) {
      if (error || currentPage !== 'Samples' || !response?.projects) return;
      martiProjects = response.projects;
      if (change?.previous && clientProject === change.project) openMartiSamples(clientProject);
      else initialiseSampleProjectPicker();
    });
  }
}

socket.on('projects-updated', refreshAfterProjectChange);

function initialiseProjectSampleSearch(getSamples, draw, status) {
  var input = $('#martiNewProjectSearch');
  var field = input.closest('.sampleSearchFieldWrap');
  var chips = $('#martiNewProjectTokens');
  var clear = $('#martiNewProjectSearchClear');
  var list = $('#martiNewProjectSuggestions');
  var tokens = [];
  var suggestions = [];
  var matches = new Map();
  var active = -1;
  var suggestionSerial = 0, filterSerial = 0, timer;

  function draft() { return input.val().trim(); }

  function closeSuggestions() {
    clearTimeout(timer);
    ++suggestionSerial;
    suggestions = [];
    active = -1;
    list.empty().prop('hidden', true);
    input.attr('aria-expanded', 'false').removeAttr('aria-activedescendant');
  }

  function showSuggestions(items) {
    suggestions = items;
    active = -1;
    input.removeAttr('aria-activedescendant').attr('aria-expanded', String(items.length > 0));
    list.empty().prop('hidden', !items.length);
    items.forEach(function(item, index) {
      var option = $('<button>', { type: 'button', role: 'option', id: 'martiProjectSearchOption' + index,
        class: 'list-group-item list-group-item-action', 'aria-selected': 'false' }).appendTo(list);
      $('<span>').text(item.label || item.name).appendTo(option);
      $('<small>', { class: 'd-block text-muted' }).text(item.detail || 'NCBI ID ' + item.id).appendTo(option);
      option.on('mousedown', function(event) { event.preventDefault(); }).on('click', function() { choose(item); });
    });
  }

  function requestTaxa(event, data, callback) {
    var refs = getSamples().map(function(sample) { return { runId: sample.runId, name: sample.name }; });
    socket.timeout(4000).emit(event, Object.assign({ clientId: uuid, scope: 'project-creation', samples: refs }, data), callback);
  }

  function queueSuggestions() {
    closeSuggestions();
    var query = sampleSearchTaxonQuery(draft());
    var serial = suggestionSerial;
    var text = draft();
    var local = sampleSearchLocalSuggestions(text, getSamples());
    showSuggestions(local);
    var explicitTaxon = sampleSearchSuggestionQuery(text).type === 'taxon';
    if (query.length < 2 && !(explicitTaxon && /^\d+$/.test(query))) return;
    timer = setTimeout(function() {
      requestTaxa('sample-taxon-suggestions-request', { query: query }, function(error, response) {
        if (serial !== suggestionSerial) return;
        if (error) {
          if (explicitTaxon) status.text('Could not load taxon suggestions.');
          return;
        }
        var taxa = (response?.suggestions || []).map(function(taxon) { return { ...taxon, type: 'taxon' }; });
        showSuggestions(local.concat(taxa));
        if (explicitTaxon && !taxa.length) status.text('No matching taxa with assigned reads in the loaded samples.');
      });
    }, 200);
  }

  function redraw() {
    draw();
    if (tokens.some(function(token) { return token.type === 'taxon' && !matches.has(token.value); })) {
      status.text('Finding samples with reads assigned to the selected taxa…');
    }
    clear.prop('hidden', !tokens.length && !draft());
  }

  function filtersChanged() {
    var serial = ++filterSerial;
    var ids = new Set(tokens.filter(function(token) { return token.type === 'taxon'; }).map(function(token) { return token.value; }));
    matches.forEach(function(_, id) { if (!ids.has(id)) matches.delete(id); });
    chips.empty();
    tokens.forEach(function(token, index) {
      var chip = $('<span>', { class: 'sampleSearchToken' }).appendTo(chips);
      $('<span>').text(token.label).appendTo(chip);
      $('<button>', { type: 'button', text: '×', 'aria-label': 'Remove ' + token.label + ' filter' }).appendTo(chip)
        .on('click', function() { tokens.splice(index, 1); filtersChanged(); input.trigger('focus'); });
    });
    redraw();
    ids.forEach(function(id) {
      if (matches.has(id)) return;
      requestTaxa('sample-taxon-filter-request', { taxonId: id }, function(error, response) {
        if (serial !== filterSerial) return;
        matches.set(id, new Set((response?.matches || []).map(function(sample) {
          return sampleTaxonFilterKey(sample.runId, sample.name);
        })));
        redraw();
        if (error) status.text('Could not apply taxon ' + id + '. Remove its token and try again.');
      });
    });
  }

  function addToken(token) {
    if (!tokens.some(function(item) {
      return item.type === token.type && item.value.toLowerCase() === token.value.toLowerCase() && item.exact === token.exact;
    })) tokens.push(token);
    input.val('');
    closeSuggestions();
    filtersChanged();
    input.trigger('focus');
  }

  function tokenLabel(type, value) { return type[0].toUpperCase() + type.slice(1) + ': ' + value; }

  function choose(item) {
    if (item.type === 'taxon') addToken({ type: 'taxon', value: String(item.id), label: 'Taxon: ' + item.name + ' (' + item.id + ')' });
    else addToken({ type: item.type, value: item.value, exact: true, label: tokenLabel(item.type, item.label) });
  }

  function reset() {
    tokens = [];
    input.val('');
    closeSuggestions();
    filtersChanged();
  }

  input.on('input', function() { redraw(); queueSuggestions(); }).on('focus', queueSuggestions).on('keydown', function(event) {
    if (event.originalEvent?.isComposing) return;
    if (event.key === 'Escape' && suggestions.length) {
      event.stopPropagation();
      closeSuggestions();
    } else if (event.key === 'Backspace' && !this.value && tokens.length) {
      event.preventDefault();
      tokens.pop();
      filtersChanged();
    } else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && suggestions.length) {
      event.preventDefault();
      var step = event.key === 'ArrowDown' ? 1 : -1;
      active = active < 0 ? (step > 0 ? 0 : suggestions.length - 1) : (active + step + suggestions.length) % suggestions.length;
      var options = list.children().removeClass('active').attr('aria-selected', 'false');
      var option = options.eq(active).addClass('active').attr('aria-selected', 'true');
      input.attr('aria-activedescendant', option.attr('id'));
      option[0].scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (active >= 0) { choose(suggestions[active]); return; }
      var query = sampleSearchSuggestionQuery(draft());
      if (query.type === 'taxon' && !/^\d+$/.test(query.value)) {
        status.text('Choose a taxon from the suggestions or enter a numeric NCBI ID.');
      } else if (query.value) {
        addToken(query.type === 'all' ? { type: 'text', value: query.value, label: query.value } :
          { type: query.type, value: query.value, label: tokenLabel(query.type, query.value) });
      }
    }
  });
  clear.on('click', function() { reset(); input.trigger('focus'); });
  $('#martiCreateProjectModal').on('click', function(event) {
    if (!field[0].contains(event.target)) closeSuggestions();
  }).on('hidden.bs.modal', closeSuggestions);

  function includes(fieldValue, value, exact) {
    var text = String(fieldValue ?? '').toLowerCase();
    return exact ? text === value : text.includes(value);
  }

  return { reset: reset, matches: function(sample) {
    var text = [sample.label, sample.name, sample.run, formatBarcodeLabel(sample.barcode),
      sample.pipeline, sample.status, formatDateForDisplay(sample.analysisDate)].join(' ').toLowerCase();
    var query = sampleSearchSuggestionQuery(draft());
    if (query.type === 'all' && !text.includes(query.value.toLowerCase())) return false;
    return tokens.every(function(token) {
      var value = token.value.toLowerCase();
      if (token.type === 'text') return text.includes(value);
      if (token.type === 'taxon') return matches.get(token.value)?.has(sampleTaxonFilterKey(sample.runId, sample.name));
      if (token.type === 'barcode') return sampleSearchBarcodeMatches(token.value, sample.barcode);
      if (token.type === 'sample') return includes(sample.label, value) || includes(sample.name, value);
      return includes(sample[token.type], value, token.exact);
    });
  } };
}

function initialiseProjectCreation() {
  var modal = $('#martiCreateProjectModal');
  var form = $('#martiCreateProjectForm');
  var nameInput = $('#martiNewProjectName');
  var descriptionInput = $('#martiNewProjectDescription');
  var iconField = $('#martiProjectIconField');
  var iconChoices = $('#martiProjectIconChoices');
  var status = $('#martiNewProjectStatus');
  var save = $('#martiSaveProject');
  var selectShown = $('#martiSelectShownProjectSamples');
  var sortButtons = modal.find('[data-project-sample-sort]');
  var remove = $('#martiShowRemoveProject');
  var confirmRemove = $('#martiRemoveProject');
  var back = $('#martiCancelRemoveProject');
  var samples = [];
  var shownSamples = [];
  var selection = new Map();
  var sortColumn = 'analysisDate', descending = true;
  var collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  var canSave = false;
  var saving = false;
  var editingProject = '';
  var editingRevision = null;
  var editingIcon = '';
  var sharingAction = $('#martiProjectSharingAction');
  var shareUrl = $('#martiProjectShareUrl');
  var copyLink = $('#martiProjectCopyLink');
  var sharingConfirm = $('#martiProjectSharingConfirm');
  var keepLink = $('#martiKeepProjectLink');
  var confirmLink = $('#martiConfirmProjectLink');
  var copyFeedbackTimeout;
  var pendingSharingAction = '';
  var removing = false;
  var formRequest = 0;
  var sampleSearch = initialiseProjectSampleSearch(function() { return samples; }, renderSamples, status);

  function allShownSelected() {
    return shownSamples.length > 0 && shownSamples.every(function(sample) {
      return selection.has(comparisonSelectionKey(sample.runId, sample.name));
    });
  }

  function updateCount() {
    const confirmSharing = Boolean(pendingSharingAction);
    $('#martiNewProjectCount').text(selection.size + (selection.size === 1 ? ' sample selected' : ' samples selected'));
    save.prop('disabled', saving || confirmSharing || (!editingProject && !selection.size) || !canSave);
    remove.add(confirmRemove).prop('disabled', saving || confirmSharing || !canSave);
    iconField.prop('disabled', saving || !canSave);
    back.prop('disabled', saving);
    sharingAction.prop('disabled', saving || confirmSharing || !canSave);
    keepLink.add(confirmLink).prop('disabled', saving);
    selectShown.prop('disabled', saving || !shownSamples.length)
      .text(allShownSelected() ? 'Deselect all shown' : 'Select all shown');
  }

  function showSharingConfirmation(action = '') {
    pendingSharingAction = action;
    sharingConfirm.prop('hidden', !action);
    sharingAction.val('keep');
    if (action) {
      const replacing = action === 'replace';
      $('#martiProjectSharingWarning').text(replacing
        ? 'Replacing this link will make the current URL stop working. Share the new URL with anyone who still needs access.'
        : 'Removing this link will make the current URL stop working. Anyone using it will need a new link.');
      confirmLink.text(replacing ? 'Replace sharing link' : 'Remove sharing link');
    }
    updateCount();
    if (action) keepLink.trigger('focus');
  }

  function showSharingLink(path) {
    const hasLink = Boolean(path);
    clearTimeout(copyFeedbackTimeout);
    copyLink.text('Copy link');
    shareUrl.val(hasLink ? new URL(path, window.location.origin).href : '');
    $('#martiProjectShareLink').prop('hidden', !hasLink);
    sharingAction.val('keep');
    sharingAction.find('[value="keep"]').text(hasLink ? 'Keep the current sharing link' : 'No sharing link');
    sharingAction.find('[value="generate"]').text(hasLink ? 'Replace the sharing link' : 'Generate a sharing link');
    sharingAction.find('[value="remove"]').prop('hidden', !hasLink);
  }

  function updateSortIcons() {
    sortButtons.parent().removeAttr('aria-sort');
    sortButtons.filter(function() { return this.dataset.projectSampleSort === sortColumn; })
      .parent().attr('aria-sort', descending ? 'descending' : 'ascending');
  }

  function sortValue(sample) {
    if (sortColumn === 'analysisDate') return sample.analysisTimestamp;
    if (sortColumn === 'barcode') {
      if (sample.barcode == null || sample.barcode === '') return null;
      return sampleBarcodeNumber(sample.barcode) ?? formatBarcodeLabel(sample.barcode);
    }
    if (sortColumn === 'folder') return sample.folderLabel || sample.folder;
    return sample[sortColumn];
  }

  function compareRows(a, b) {
    var first = sortValue(a), second = sortValue(b);
    // Keep missing values below populated rows in either direction.
    if (first == null && second != null) return 1;
    if (second == null && first != null) return -1;
    var order = typeof first === 'number' && typeof second === 'number' ? first - second :
      collator.compare(first ?? '', second ?? '');
    return order * (descending ? -1 : 1) || collator.compare(a.label, b.label) || collator.compare(a.run, b.run);
  }

  function renderSamples() {
    var rows = $('#martiNewProjectSamples').empty();
    shownSamples = samples.filter(sampleSearch.matches).sort(compareRows);
    shownSamples.forEach(function(sample) {
      var key = comparisonSelectionKey(sample.runId, sample.name);
      var row = $('<tr>').toggleClass('checkSelected', selection.has(key)).appendTo(rows);
      var cell = $('<td>', { class: 'martiProjectSampleCell' }).appendTo(row);
      var label = $('<label>', { class: 'd-flex align-items-center mb-0' }).appendTo(cell);
      var checkbox = $('<input>', { type: 'checkbox', 'aria-label': 'Select ' + sample.label + ' in ' + sample.folder })
        .addClass('mr-2')
        .prop('checked', selection.has(key)).on('change', function() {
          if (this.checked) selection.set(key, { runId: sample.runId, name: sample.name });
          else selection.delete(key);
          row.toggleClass('checkSelected', this.checked);
          updateCount();
        }).appendTo(label);
      cell.on('click', function(event) {
        if (event.target === this) checkbox[0].click();
      });
      $('<span>').text(sample.label).appendTo(label);
      $('<td>').text(sample.run).appendTo(row);
      $('<td>', { class: 'text-nowrap' }).text(formatBarcodeLabel(sample.barcode)).appendTo(row);
      $('<td>', { class: 'text-nowrap' }).text(formatDateForDisplay(sample.analysisDate) || '—').appendTo(row);
      $('<span>', { class: 'martiProjectResultPath small', title: sample.folder, text: sample.folderLabel || sample.folder, tabindex: 0 })
        .appendTo($('<td>').appendTo(row));
    });
    status.text(!canSave ? 'Configure a MARTi output folder before creating projects.' :
      !samples.length ? 'No samples are loaded yet.' : !rows.children().length ? 'No matching samples.' : '');
    updateCount();
  }

  sortButtons.on('click', function() {
    var column = this.dataset.projectSampleSort;
    descending = column === sortColumn ? !descending : column === 'analysisDate';
    sortColumn = column;
    updateSortIcons();
    renderSamples();
  });

  selectShown.on('click', function() {
    var deselect = allShownSelected();
    shownSamples.forEach(function(sample) {
      var key = comparisonSelectionKey(sample.runId, sample.name);
      if (deselect) selection.delete(key);
      else selection.set(key, { runId: sample.runId, name: sample.name });
    });
    renderSamples();
  });

  function showRemovalConfirmation(show = false) {
    removing = show;
    $('#martiProjectEditFields').prop('hidden', show);
    $('#martiProjectRemoveConfirm').prop('hidden', !show);
    $('#martiProjectRemoveName').text(nameInput.val());
    $('#martiCreateProjectHeading').text(show ? 'Remove project' : editingProject ? 'Manage project' : 'Create project');
    remove.prop('hidden', show || !editingProject);
    save.prop('hidden', show);
    back.add(confirmRemove).prop('hidden', !show);
    status.text('');
    if (show) back.trigger('focus');
  }

  $('#response').off('click.martiProjectForm').on('click.martiProjectForm', '[data-create-project], [data-manage-project]', function() {
    var request = ++formRequest;
    editingProject = this.dataset.manageProject || '';
    editingRevision = null;
    editingIcon = '';
    form[0].reset();
    iconField.prop('hidden', true);
    iconChoices.empty();
    showSharingLink('');
    nameInput.add(descriptionInput).prop('disabled', Boolean(editingProject));
    canSave = false;
    samples = [];
    selection.clear();
    sortColumn = 'analysisDate';
    descending = true;
    showRemovalConfirmation();
    showSharingConfirmation();
    $('#martiProjectMembership').prop('hidden', Boolean(editingProject));
    $('#martiProjectRulesNote, #martiProjectUnavailableSamples').prop('hidden', true);
    updateSortIcons();
    sampleSearch.reset();
    $('#martiNewProjectSearch').prop('disabled', true);
    status.text(editingProject ? 'Loading project…' : 'Loading samples…');
    var trigger = this;
    modal.one('shown.bs.modal', function() { if (!editingProject) nameInput.trigger('focus'); });
    modal.one('hidden.bs.modal', function() { $(trigger).trigger('focus'); });
    modal.modal('show');
    requestMartiBrowsing('project-create-options', { clientId: uuid, project: editingProject }, function(error, response) {
      if (currentPage !== 'Projects' || request !== formRequest) return;
      if (error || !response || response.error) {
        status.text(response?.error || 'Could not load samples for this project.');
        return;
      }
      canSave = response.canSave;
      editingRevision = response.revision;
      showSharingLink(response.sharePath);
      if (editingProject) {
        nameInput.val(response.name).prop('disabled', false).trigger('focus');
        descriptionInput.val(response.description || '').prop('disabled', false);
        editingIcon = response.icon;
        Object.entries(response.iconChoices || {}).forEach(function([icon, label]) {
          var id = 'martiProjectIconChoice-' + icon;
          var choice = $('<div>', { class: 'custom-control custom-radio mr-3 mb-2' }).appendTo(iconChoices);
          $('<input>', { type: 'radio', name: 'projectIcon', id: id, value: icon, class: 'custom-control-input' })
            .prop('checked', icon === editingIcon).appendTo(choice);
          var caption = $('<label>', { for: id, class: 'custom-control-label text-nowrap' }).appendTo(choice);
          $('<i>', { class: projectIconClasses(icon) + ' mr-1', 'aria-hidden': 'true' }).appendTo(caption);
          caption.append(document.createTextNode(label));
        });
        iconField.prop('hidden', !iconChoices.children().length);
      }
      $('#martiProjectMembership').prop('hidden', !response.canEditResults);
      $('#martiProjectRulesNote').prop('hidden', response.canEditResults);
      $('#martiProjectUnavailableSamples').prop('hidden', !response.unavailableCount)
        .text(response.unavailableCount ? response.unavailableCount + ' saved results are not loaded. Saving will keep them in this project.' : '');
      samples = response.samples.map(function(sample) {
        var timestamp = Date.parse(sample.analysisDate);
        if (sample.selected) selection.set(comparisonSelectionKey(sample.runId, sample.name), { runId: sample.runId, name: sample.name });
        return { ...sample, analysisTimestamp: Number.isFinite(timestamp) ? timestamp : null };
      });
      $('#martiNewProjectSearch').prop('disabled', false);
      renderSamples();
      if (!response.canEditResults) status.text('');
    });
  });
  sharingAction.on('change', function() {
    if (!editingProject || saving || !canSave) return;
    if (this.value === 'remove' && shareUrl.val()) showSharingConfirmation('remove');
    else if (this.value === 'generate') {
      if (shareUrl.val()) showSharingConfirmation('replace');
      else saveSharingLink('generate');
    }
  });
  keepLink.on('click', function() {
    showSharingConfirmation();
    sharingAction.trigger('focus');
  });
  confirmLink.on('click', function() {
    if (pendingSharingAction) saveSharingLink(pendingSharingAction);
  });

  function saveSharingLink(action) {
    if (saving || !canSave) return;
    const removingLink = action === 'remove';
    saving = true;
    updateCount();
    status.text(removingLink ? 'Removing sharing link…' : action === 'replace' ? 'Replacing sharing link…' : 'Generating sharing link…');
    socket.timeout(10000).emit('project-sharing-update', {
      clientId: uuid, project: editingProject, revision: editingRevision, action
    }, function(error, response) {
      saving = false;
      sharingAction.val('keep');
      updateCount();
      if (error || !response?.revision) {
        status.text(response?.error || 'MARTi could not confirm the change. Reopen Manage to check the link.');
        return;
      }
      editingRevision = response.revision;
      showSharingConfirmation();
      showSharingLink(response.sharePath);
      (removingLink ? sharingAction : copyLink).trigger('focus');
      status.text(removingLink ? 'Sharing link removed.' : action === 'replace' ? 'Sharing link replaced.' : 'Sharing link saved.');
    });
  }

  remove.on('click', function() { showRemovalConfirmation(true); });
  copyLink.on('click', async function() {
    const url = shareUrl.val();
    const request = formRequest;
    try {
      await navigator.clipboard.writeText(url);
    } catch (_) {
      if (request !== formRequest || !modal.hasClass('show') || removing) return;
      shareUrl[0].focus();
      shareUrl[0].select();
      status.text('Copy the selected link.');
      return;
    }
    if (request !== formRequest || !modal.hasClass('show') || removing) return;
    clearTimeout(copyFeedbackTimeout);
    copyLink.text('Copied');
    status.text('Link copied.');
    copyFeedbackTimeout = setTimeout(function() { copyLink.text('Copy link'); }, 2000);
  });
  back.on('click', function() {
    showRemovalConfirmation();
    remove.trigger('focus');
  });
  confirmRemove.on('click', function() { saveProject('project-remove', { project: editingProject }); });
  modal.on('hide.bs.modal', function(event) { if (saving) event.preventDefault(); });
  form.on('submit', function(event) {
    event.preventDefault();
    if (removing || save.prop('disabled')) return;
    const icon = iconChoices.find('input:checked').val();
    saveProject(editingProject ? 'project-update' : 'project-create', { project: editingProject, name: nameInput.val(),
      icon: icon !== editingIcon ? icon : undefined,
      description: descriptionInput.val(), sharingAction: sharingAction.val(), samples: Array.from(selection.values()) });
  });

  function saveProject(event, data) {
    if (saving || !canSave) return;
    saving = true;
    updateCount();
    status.text(removing ? 'Removing project…' : 'Saving project…');
    socket.timeout(10000).emit(event, { clientId: uuid, revision: editingRevision, ...data }, function(error, response) {
      saving = false;
      if (error || !response || response.error) {
        status.text(response?.error || 'MARTi did not confirm the save. Check the Projects list before trying again.');
        updateCount();
        refreshMartiProjects();
        return;
      }
      martiProjects = response.projects;
      modal.one('hidden.bs.modal', function() {
        refreshAfterProjectChange(response);
      }).modal('hide');
    });
  }
}

function openMartiSamples(project, ready) {
  var requestId = ++browsingRequest;
  requestMartiBrowsing('browse-project-request', { clientId: uuid, project: project || clientProject }, function(error, response) {
    if (requestId !== browsingRequest) return;
    if (error || !response) {
      browsingStarted = false;
      showMartiBrowsingError('MARTi could not open the selected project.');
      return;
    }
    if (response.error) {
      if (restrictedMode) showMartiBrowsingError(response.error);
      else openMartiProjects();
      return;
    }
    clientProject = response.project || '';
    if (currentPage === 'Samples' && $.fn.DataTable.isDataTable('#samplePageDataTable')) {
      rememberMartiBrowsing('Samples');
      urlFormat();
      initialiseSampleProjectPicker();
      samplePageDataTable.clear().draw(false);
      socket.emit('meta-request', { clientId: uuid });
      if (ready) ready();
      return;
    }
    loadMartiBrowsingView('Samples', function() {
      initialiseSamplePage();
      if (ready) ready();
    });
  }, function() { return requestId === browsingRequest; });
}

function initialiseSampleProjectPicker() {
  var picker = $('#sampleProjectPicker').empty();
  const activeProject = martiProjects.find(project => project.id === clientProject);
  $('#sampleProjectControl').prop('hidden', !martiProjects.length);
  $('#sampleProjectIcon').attr('class', projectIconClasses(activeProject?.icon) + ' martiProjectIcon text-primary flex-shrink-0 mr-2');
  martiProjects.forEach(function(project) { $('<option>', { value: project.id, text: project.name }).appendTo(picker); });
  picker.val(clientProject).prop('disabled', restrictedProjectBrowsing).off('.martiProjects')
    .on('change.martiProjects', function() { openMartiSamples(this.value); });
}

function comparisonSelectionKey(runId, name) {
  return JSON.stringify([runId, name]);
}

function sortComparisonSelection(column) {
  var panel = $('#martiComparisonSelection');
  var previous = panel.data('selectionSort');
  var descending = previous && previous.column === column && !previous.descending;
  panel.data('selectionSort', { column: column, descending: descending });
  panel.find('th[aria-sort]').removeAttr('aria-sort');
  panel.find('[data-comparison-sort]').filter(function() {
    return this.dataset.comparisonSort === column;
  }).parent().attr('aria-sort', descending ? 'descending' : 'ascending');
  renderComparisonSelection();
}

function renderComparisonSelection() {
  var panel = $('#martiComparisonSelection');
  if (!panel.length) return;
  var samples = selectedCompareMetaDataArray;
  var projects = new Set(samples.map(function(sample) { return sample.project; }).filter(Boolean));
  $('#martiShowComparisonSelection, #martiOpenComparison').prop('disabled', !samples.length);
  $('#martiComparisonEmpty').prop('hidden', !!samples.length);
  $('#martiComparisonTable').prop('hidden', !samples.length);
  $('#martiComparisonLabel').text(samples.length + (samples.length === 1 ? ' sample' : ' samples') +
    (projects.size ? ' across ' + projects.size + (projects.size === 1 ? ' project' : ' projects') : ' selected'));
  var rows = $('#martiComparisonRows');
  var focusedIndex = rows.find('button').index(document.activeElement);
  rows.empty();
  var sort = panel.data('selectionSort');
  if (sort) {
    function value(sample) {
      if (sort.column === 'run') return sample.displayRunId || sample.runId;
      if (sort.column === 'project') return sample.projectName || sample.project || '';
      return String(sample[sort.column] || '');
    }
    samples = samples.slice().sort(function(a, b) {
      return value(a).localeCompare(value(b), undefined, { numeric: true, sensitivity: 'base' }) * (sort.descending ? -1 : 1);
    });
  }
  samples.forEach(function(sample) {
    var run = sample.displayRunId || sample.runId;
    var row = $('<tr>').appendTo(rows);
    $('<th>', { scope: 'row', class: 'font-weight-normal', text: sample.id }).appendTo(row);
    $('<td>').text(run).appendTo(row);
    $('<td>').text(sample.projectName || sample.project || '—').appendTo(row);
    $('<button>', { type: 'button', class: 'btn btn-sm btn-outline-secondary martiComparisonRemove', text: '×',
      title: 'Remove from comparison', 'aria-label': 'Remove ' + sample.id + ' from run ' + run + ' from comparison' })
      .on('click', function() {
        setComparisonSamples([{ runId: sample.pathRun, name: sample.pathName }], false);
      }).appendTo($('<td>', { class: 'text-right' }).appendTo(row));
  });
  if (focusedIndex >= 0) {
    if (samples.length) rows.find('button').eq(Math.min(focusedIndex, samples.length - 1)).trigger('focus');
    else panel.find('.modal-footer [data-dismiss="modal"]').trigger('focus');
  }
}

function compareProjectScope() {
  var projects = Array.from(new Set(compareSampleObjectArray.map(function(sample) { return sample.project; }).filter(Boolean)));
  return projects.length === 1 ? projects[0] : projects.length > 1 ? 'mixed:' + JSON.stringify(projects.sort()) : 'default';
}
