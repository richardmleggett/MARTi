function compareViewActive(view) {
  return currentPage === 'Compare' && !$('#compare' + view + 'View').prop('hidden');
}

// Keep the existing PCoA storage key so previously assigned groups still load.
var compareSampleGroups = {};
var compareProjectGroups = {};
var compareSampleNames = {};
var manualSortCompareSamplePaths = [];

function compareSettingsScope() {
  return typeof compareProjectScope === 'function' ? compareProjectScope() : (clientProject || 'default');
}

function legacyCompareResultKeys() {
  var keys = new Map();
  if (typeof selectedCompareMetaDataArray !== 'undefined') selectedCompareMetaDataArray.forEach(function(sample) {
    if (sample.pathRunName && !sample.legacyRunAmbiguous) {
      keys.set(compareSampleOrderKey(sample.pathRunName, sample.pathName),
        compareSampleOrderKey(sample.pathRun, sample.pathName));
    }
  });
  return keys;
}

function migrateComparePreferences(preferences) {
  legacyCompareResultKeys().forEach(function(key, legacyKey) {
    if (!Object.prototype.hasOwnProperty.call(preferences, legacyKey) || key === legacyKey) return;
    if (!Object.prototype.hasOwnProperty.call(preferences, key)) preferences[key] = preferences[legacyKey];
    delete preferences[legacyKey];
  });
  return preferences;
}

function compareSampleNamesStorageKey() {
  return 'martiCompareSampleNames:' + compareSettingsScope();
}

function compareSampleNamesLoad() {
  try {
    var saved = JSON.parse(localStorage.getItem(compareSampleNamesStorageKey()) || '{}');
    compareSampleNames = saved && typeof saved === 'object' && !Array.isArray(saved) ? migrateComparePreferences(saved) : {};
  } catch (_) {
    compareSampleNames = {};
  }
}

function compareSampleDisplayName(runId, pathName, sharedName) {
  var name = compareSampleNames[compareSampleOrderKey(runId, pathName)];
  return typeof name === 'string' && name.trim() ? name.trim() : sharedName;
}

function compareSampleDisplayNameById(runId, id) {
  var samples = typeof selectedCompareMetaDataArray === 'undefined' ? [] : selectedCompareMetaDataArray || [];
  var sample = samples.find(function(entry) {
    return String(entry.runId) === String(runId) && (entry.id === id || entry.pathName === id);
  });
  if (!sample) return id;
  var name = compareSampleDisplayName(sample.pathRun, sample.pathName, sample.id);
  return sample.project && compareSettingsScope().startsWith('mixed:') ? name + ' [' + (sample.projectName || sample.project) + ']' : name;
}

function compareSampleDisplayNameHtml(runId, id) {
  return String(compareSampleDisplayNameById(runId, id)).replace(/[&<>"']/g, function(character) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character];
  });
}

function setCompareSampleName(runId, pathName, name) {
  var key = compareSampleOrderKey(runId, pathName);
  var value = String(name || '').trim();
  if (value) compareSampleNames[key] = value;
  else delete compareSampleNames[key];
  try {
    localStorage.setItem(compareSampleNamesStorageKey(), JSON.stringify(compareSampleNames));
    $('#compareNamesStatus').text('');
  } catch (_) {
    $('#compareNamesStatus').text('Sample names could not be saved in this browser.');
  }
}

function compareSampleOrderKey(runId, sampleName) {
  return JSON.stringify([String(runId), String(sampleName)]);
}

function compareSampleOrderStorageKey() {
  return 'martiCompareSampleOrder:' + compareSettingsScope();
}

function compareSampleOrderLoad() {
  try {
    var saved = JSON.parse(localStorage.getItem(compareSampleOrderStorageKey()) || '[]');
    var seen = new Set();
    var legacy = legacyCompareResultKeys();
    if (Array.isArray(saved)) saved = saved.map(function(pair) {
      var replacement = JSON.stringify(pair);
      return legacy.has(replacement) ? JSON.parse(legacy.get(replacement)) : pair;
    });
    manualSortCompareSamplePaths = Array.isArray(saved) ? saved.filter(function(sample) {
      if (!Array.isArray(sample) || sample.length !== 2) return false;
      if (typeof sample[0] !== 'string' || typeof sample[1] !== 'string') return false;
      var key = compareSampleOrderKey(sample[0], sample[1]);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }) : [];
  } catch (_) {
    manualSortCompareSamplePaths = [];
  }
}

function compareSampleOrderSort(samples) {
  var positions = new Map(manualSortCompareSamplePaths.map(function(sample, index) {
    return [compareSampleOrderKey(sample[0], sample[1]), index];
  }));
  return samples.slice().sort(function(a, b) {
    var aPosition = positions.get(compareSampleOrderKey(a.pathRun, a.pathName));
    var bPosition = positions.get(compareSampleOrderKey(b.pathRun, b.pathName));
    if (aPosition !== undefined && bPosition !== undefined) return aPosition - bPosition;
    if (aPosition !== undefined) return -1;
    if (bPosition !== undefined) return 1;
    return String(compareSampleDisplayName(a.pathRun, a.pathName, a.id)).localeCompare(
      String(compareSampleDisplayName(b.pathRun, b.pathName, b.id))) ||
      String(a.pathRun).localeCompare(String(b.pathRun)) ||
      String(a.pathName).localeCompare(String(b.pathName));
  });
}

function compareSampleBarcodeCompare(a, b, descending) {
  function value(sample) {
    if (sample.barcode === null || sample.barcode === undefined || sample.barcode === '') return null;
    var barcode = Number(sample.barcode);
    return Number.isInteger(barcode) && barcode >= 0 ? barcode : null;
  }
  var aBarcode = value(a), bBarcode = value(b);
  if (aBarcode === null && bBarcode !== null) return 1;
  if (bBarcode === null && aBarcode !== null) return -1;
  if (aBarcode !== null && bBarcode !== null && aBarcode !== bBarcode) {
    return descending ? bBarcode - aBarcode : aBarcode - bBarcode;
  }
  return String(compareSampleDisplayName(a.pathRun, a.pathName, a.id)).localeCompare(
    String(compareSampleDisplayName(b.pathRun, b.pathName, b.id))) ||
    String(a.pathRun).localeCompare(String(b.pathRun)) ||
    String(a.pathName).localeCompare(String(b.pathName));
}

function compareSampleOrderSave(visibleSamples) {
  var seen = new Set();
  var ordered = visibleSamples.filter(function(sample) {
    if (!Array.isArray(sample) || sample.length !== 2) return false;
    var key = compareSampleOrderKey(sample[0], sample[1]);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  var next = 0;
  var retained = manualSortCompareSamplePaths.map(function(sample) {
    return seen.has(compareSampleOrderKey(sample[0], sample[1])) ? ordered[next++] : sample;
  });
  manualSortCompareSamplePaths = retained.concat(ordered.slice(next));
  try {
    localStorage.setItem(compareSampleOrderStorageKey(), JSON.stringify(manualSortCompareSamplePaths));
    $('#compareOrderStatus').text('');
  } catch (_) {
    $('#compareOrderStatus').text('Manual order could not be saved in this browser.');
  }
}

function compareSampleGroupKey(runId, sampleName) {
  return JSON.stringify([String(runId), String(sampleName)]);
}

function compareSampleGroupsStorageKey() {
  return 'martiCompareOrdinationGroups:' + compareSettingsScope();
}

function compareSampleGroupsLoad() {
  try {
    var saved = JSON.parse(localStorage.getItem(compareSampleGroupsStorageKey()) || '{}');
    compareSampleGroups = saved && typeof saved === 'object' && !Array.isArray(saved) ? migrateComparePreferences(saved) : {};
  } catch (_) {
    compareSampleGroups = {};
  }
}

function compareSampleGroupValue(runId, sampleName) {
  var key = compareSampleGroupKey(runId, sampleName);
  var source = Object.prototype.hasOwnProperty.call(compareSampleGroups, key) ?
    compareSampleGroups : compareProjectGroups;
  return String(source[key] || '').trim();
}

function compareSampleCategoryColours(mode) {
  // Use the full selection so a plot can omit samples without changing the other categories' colours.
  var categories = (selectedCompareMetaDataArray || []).map(function(sample) {
    if (mode === 'group') return compareSampleGroupValue(sample.pathRun, sample.pathName);
    if (mode === 'location' || mode === 'date') return compareSampleMetadataGroup(sample, mode);
    if (mode === 'run') return sample.displayRunId || sample.pathRun;
    return 'All samples';
  });
  var palette = colourPalettes[selectedPalette];
  var colours = Object.create(null);
  Array.from(new Set(categories.filter(Boolean))).sort().forEach(function(category, index) {
    colours[category] = palette[index % palette.length];
  });
  colours[''] = '#888';
  if (mode === 'group') colours.Ungrouped ??= colours[''];
  if (mode === 'location') colours['No site'] ??= colours[''];
  return colours;
}

function compareSampleGroupHasOverride(runId, sampleName) {
  return Object.prototype.hasOwnProperty.call(compareSampleGroups, compareSampleGroupKey(runId, sampleName));
}

function updateCompareGroupResetControls() {
  var hasProjectDefaults = Object.keys(compareProjectGroups).length > 0;
  $('#compareSampleNameList tr').each(function() {
    var hasOverride = compareSampleGroupHasOverride(this.getAttribute('data-pathrun'),
      this.getAttribute('data-pathname'));
    $(this).find('.compareSampleGroupReset').prop('hidden', !hasProjectDefaults || !hasOverride);
  });
  var resetAll = $('#compareGroupsResetAll');
  if (resetAll.length) resetAll.prop('hidden', !hasProjectDefaults)
    .prop('disabled', !hasProjectDefaults || Object.keys(compareSampleGroups).length === 0);
}

function updateCompareGroupSuggestions() {
  var keys = new Set(Object.keys(compareProjectGroups).concat(Object.keys(compareSampleGroups)));
  var groups = Array.from(new Set(Array.from(keys).map(function(key) {
    var source = Object.prototype.hasOwnProperty.call(compareSampleGroups, key) ?
      compareSampleGroups : compareProjectGroups;
    return String(source[key] || '').trim();
  }).filter(Boolean))).sort();
  var suggestions = $('#compareGroupSuggestions').empty();
  groups.forEach(function(group) {
    $('<option>').val(group).appendTo(suggestions);
  });
  updateCompareGroupResetControls();
}

function updateCompareSampleGroupInputs() {
  $('#compareSampleNameList tr').each(function() {
    var group = compareSampleGroupValue(this.getAttribute('data-pathrun'), this.getAttribute('data-pathname'));
    $(this).find('.compareSampleGroupInput').val(group);
  });
  updateCompareGroupSuggestions();
}

function setCompareSampleGroup(runId, sampleName, group) {
  var key = compareSampleGroupKey(runId, sampleName);
  setCompareSampleGroupOverride(key, group);
  saveCompareSampleGroups();
}

function resetCompareSampleGroup(runId, sampleName) {
  var key = compareSampleGroupKey(runId, sampleName);
  if (!Object.prototype.hasOwnProperty.call(compareSampleGroups, key)) return;
  delete compareSampleGroups[key];
  saveCompareSampleGroups();
  updateCompareSampleGroupInputs();
  if ((sampleOrdertype === 'Group asc' || sampleOrdertype === 'Group desc') &&
      typeof refreshCompareSampleOrder === 'function') refreshCompareSampleOrder();
}

function resetAllCompareSampleGroups() {
  if (!Object.keys(compareSampleGroups).length) return;
  compareSampleGroups = {};
  saveCompareSampleGroups();
  updateCompareSampleGroupInputs();
  if ((sampleOrdertype === 'Group asc' || sampleOrdertype === 'Group desc') &&
      typeof refreshCompareSampleOrder === 'function') refreshCompareSampleOrder();
}

function setCompareSampleGroupOverride(key, group) {
  var value = String(group || '').trim();
  if (value || Object.prototype.hasOwnProperty.call(compareProjectGroups, key)) {
    compareSampleGroups[key] = value;
  } else {
    delete compareSampleGroups[key];
  }
}

function loadCompareProjectGroups(groups) {
  compareProjectGroups = {};
  if (Array.isArray(groups)) groups.forEach(function(entry) {
    if (!entry || typeof entry.runId !== 'string' || typeof entry.sampleId !== 'string' ||
        typeof entry.group !== 'string') return;
    compareProjectGroups[compareSampleGroupKey(entry.runId, entry.sampleId)] = entry.group;
  });
  updateCompareSampleGroupInputs();
  if (typeof compareOrdinationApplyDefaultColour === 'function') compareOrdinationApplyDefaultColour();
  if (typeof renderCompareOrdination === 'function') renderCompareOrdination();
  if (typeof renderCompareDendrogram === 'function') renderCompareDendrogram();
  if (typeof renderCompareDiversityPlot === 'function') renderCompareDiversityPlot();
  if (typeof refreshCompareAccumulationGroups === 'function') refreshCompareAccumulationGroups();
  if (typeof renderCompareUpSet === 'function') renderCompareUpSet();
  if (typeof renderCompareTaxonTrends === 'function') renderCompareTaxonTrends();
  if ((sampleOrdertype === 'Group asc' || sampleOrdertype === 'Group desc') &&
      typeof refreshCompareSampleOrder === 'function') refreshCompareSampleOrder();
}

function saveCompareSampleGroups() {
  try {
    localStorage.setItem(compareSampleGroupsStorageKey(), JSON.stringify(compareSampleGroups));
    $('#compareGroupsStatus').text('');
  } catch (_) {
    $('#compareGroupsStatus').text('Groups could not be saved in this browser.');
  }
  updateCompareGroupSuggestions();
  if (typeof compareOrdinationApplyDefaultColour === 'function') compareOrdinationApplyDefaultColour();
  if (typeof renderCompareOrdination === 'function') renderCompareOrdination();
  if (typeof renderCompareDendrogram === 'function') renderCompareDendrogram();
  if (typeof renderCompareDiversityPlot === 'function') renderCompareDiversityPlot();
  if (typeof refreshCompareAccumulationGroups === 'function') refreshCompareAccumulationGroups();
  if (typeof renderCompareUpSet === 'function') renderCompareUpSet();
  if (typeof renderCompareTaxonTrends === 'function') renderCompareTaxonTrends();
}

function compareSampleMetadataGroup(sample, field) {
  var metadata = sample.metadatafile || {};
  function text(value) { return typeof value === 'string' ? value.trim() : ''; }
  if (field === 'location') {
    return text(metadata.locationName) || text(metadata.location) || text(metadata.sampleLocation);
  }
  if (field !== 'date') return '';
  var value = text(metadata.sampleDate);
  var iso = value.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|[T ])/);
  var dayFirst = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);
  if (!iso && !dayFirst) return value;
  var year = Number(iso ? iso[1] : dayFirst[3]);
  if (year < 100) year += 2000;
  var month = Number(iso ? iso[2] : dayFirst[2]);
  var day = Number(iso ? iso[3] : dayFirst[1]);
  var parsed = new Date(Date.UTC(year, month - 1, day));
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) return value;
  return String(year).padStart(4, '0') + '-' + String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0');
}

function updateCompareMetadataGroupingOptions() {
  var samples = selectedCompareMetaDataArray || [];
  ['location', 'date'].forEach(function(field) {
    var available = samples.some(function(sample) { return Boolean(compareSampleMetadataGroup(sample, field)); });
    $('#compareMetadataGroups option[value="' + field + '"]').prop('disabled', !available);
  });
}

function setCompareSampleGroupsFromMetadata(field) {
  if (field !== 'location' && field !== 'date') return;
  var samples = selectedCompareMetaDataArray || [];
  if (!samples.some(function(sample) { return Boolean(compareSampleMetadataGroup(sample, field)); })) return;
  samples.forEach(function(sample) {
    var key = compareSampleGroupKey(sample.pathRun, sample.pathName);
    var group = compareSampleMetadataGroup(sample, field);
    setCompareSampleGroupOverride(key, group);
  });
  $('#compareOrdinationColourBy').val('manual');
  saveCompareSampleGroups();
  updateCompareSampleGroupInputs();
}

function compareSampleGroupCompare(a, b, descending) {
  var first = compareSampleGroupValue(a.pathRun, a.pathName);
  var second = compareSampleGroupValue(b.pathRun, b.pathName);
  if (!first && second) return 1;
  if (first && !second) return -1;
  if (first !== second) return first.localeCompare(second) * (descending ? -1 : 1);
  return String(compareSampleDisplayName(a.pathRun, a.pathName, a.id)).localeCompare(
    String(compareSampleDisplayName(b.pathRun, b.pathName, b.id))) ||
    String(a.pathRun).localeCompare(String(b.pathRun)) || String(a.pathName).localeCompare(String(b.pathName));
}

function updateCompareSampleSummary() {
  var names = [];
  var projects = new Set();
  $('#compareSampleNameList tr').each(function () {
    var name = compareSampleDisplayName(this.getAttribute('data-pathrun'),
      this.getAttribute('data-pathname'), $(this).attr('data-id'));
    var run = $(this).attr('data-run');
    var project = $(this).attr('data-project');
    if (project) projects.add(project);
    names.push(name + (run ? ' (' + run + ')' : '') + (project ? ' [' + project + ']' : ''));
  });
  $('#compareSamplesCount').text(names.length + (names.length === 1 ? ' sample' : ' samples') +
    (projects.size ? ' across ' + projects.size + (projects.size === 1 ? ' project' : ' projects') : ''));
  $('#compareSamplesNames').text(names.join(' · '));
  $('#compareSamplesOrder').text('Order: ' + (sampleOrdertype || 'ID asc'));
  $('[data-compare-sample-sort]').each(function() {
    var column = this.dataset.compareSampleSort;
    var header = $(this).parent();
    if (sampleOrdertype === column + ' asc') header.attr('aria-sort', 'ascending');
    else if (sampleOrdertype === column + ' desc') header.attr('aria-sort', 'descending');
    else header.removeAttr('aria-sort');
  });
}

function setCompareView(view) {
  if (['Plots', 'Diversity', 'Ordination', 'TaxonRelationships', 'Amr'].indexOf(view) === -1) return;
  if (typeof compareOrdinationHideTooltip === 'function') compareOrdinationHideTooltip();
  if (typeof compareDiversityHideTooltip === 'function') compareDiversityHideTooltip();
  if (typeof compareTaxonCorrelationHideTooltip === 'function') compareTaxonCorrelationHideTooltip();
  if (typeof compareCooccurrenceHideTooltip === 'function') compareCooccurrenceHideTooltip();
  if (typeof compareUpSetHideTooltip === 'function') compareUpSetHideTooltip();
  if (typeof compareDistanceMatrixHideTooltip === 'function') compareDistanceMatrixHideTooltip();
  if (typeof compareTaxonTrendsHideTooltip === 'function') compareTaxonTrendsHideTooltip();
  ['Plots', 'Diversity', 'Ordination', 'TaxonRelationships', 'Amr'].forEach(function (name) {
    var selected = name === view;
    $('#compare' + name + 'View').prop('hidden', !selected);
    $('#compare' + name + 'Tab').toggleClass('active', selected).attr('aria-selected', String(selected));
  });
  $('#compareTaxonomyOptionsBar').prop('hidden', view === 'Amr');
  $('#compareTaxonomicGroupControl').prop('hidden', view !== 'Plots' && view !== 'TaxonRelationships');
  $('#compareSamplesSummary').toggleClass('mt-5', view !== 'Amr').toggleClass('mt-3', view === 'Amr');
  if (view === 'Plots' && Array.isArray(compareTreeDataGlobal)) {
    updateComparePlots(compareTreeDataGlobal, true);
  } else if (view === 'Amr' && compareAmrDataAvailable && $('#compareAmrEmpty').prop('hidden') && Array.isArray(orderedAmrHmData)) {
    window.requestAnimationFrame(function () {
      plotAmrHm(orderedAmrHmData, compareAmrHmGenes);
    });
  } else if (view === 'Diversity') {
    if (typeof renderCompareDiversityTab === 'function') renderCompareDiversityTab();
  } else if (view === 'Ordination') {
    requestCompareOrdination();
    requestCompareDendrogram();
    requestCompareDistanceMatrix();
  } else if (view === 'TaxonRelationships') {
    renderCompareTaxonCorrelation();
    renderCompareCooccurrence();
    renderCompareUpSet();
  }
}

function initialiseCompareViews() {
  compareProjectGroups = {};
  compareSampleGroupsLoad();
  compareSampleNamesLoad();
  if (typeof uuid === 'string' && uuid) {
    var requestedScope = compareSettingsScope();
    socket.emit('compare-sample-groups-request', { clientId: uuid }, function(response) {
      if (compareSettingsScope() !== requestedScope || currentPage !== 'Compare') return;
      loadCompareProjectGroups(response && response.groups);
      $('#compareGroupsStatus').text(response && response.error ?
        'Project groups could not be loaded: ' + response.error : '');
    });
  }
  $('#compareMetadataGroups').off('.compareGroups').on('change.compareGroups', function() {
    if (!this.value) return;
    setCompareSampleGroupsFromMetadata(this.value);
    this.value = '';
    sampleOrdertype = 'Group asc';
    $('#sampleOrderCompareButton').text(sampleOrdertype);
    $('#sampleOrderCompareMenu a.rank').removeClass('active').filter(function() {
      return this.textContent === sampleOrdertype;
    }).addClass('active');
    refreshCompareSampleOrder();
  });
  $('#compareGroupsResetAll').off('.compareGroups').on('click.compareGroups', function() {
    resetAllCompareSampleGroups();
  });
  updateCompareMetadataGroupingOptions();
  ['Plots', 'Diversity', 'Ordination', 'TaxonRelationships', 'Amr'].forEach(function (name) {
    $('#compare' + name + 'Tab').off('.compareView').on('click.compareView', function () {
      setCompareView(name);
    });
  });
  $('#compareSamplesToggle').off('.compareView').on('click.compareView', function () {
    var opening = $('#compareSamplesDetails').prop('hidden');
    $('#compareSamplesDetails').prop('hidden', !opening);
    $(this).attr('aria-expanded', String(opening)).text(opening ? 'Hide samples' : 'Show samples');
  });
  $('#compareSampleNameList').off('input.compareGroups').on('input.compareGroups', '.compareSampleGroupInput', function() {
    var row = this.closest('tr');
    setCompareSampleGroup(row.getAttribute('data-pathrun'), row.getAttribute('data-pathname'), this.value);
    if (sampleOrdertype === 'Group asc' || sampleOrdertype === 'Group desc') refreshCompareSampleOrder();
  });
  $('#compareSampleNameList').off('click.compareGroupReset').on('click.compareGroupReset', '.compareSampleGroupReset', function() {
    var row = this.closest('tr');
    resetCompareSampleGroup(row.getAttribute('data-pathrun'), row.getAttribute('data-pathname'));
  });
  $('#compareSampleNameList').off('change.compareNames').on('change.compareNames', '.compareSampleAliasInput', function() {
    var row = this.closest('tr');
    setCompareSampleName(row.getAttribute('data-pathrun'), row.getAttribute('data-pathname'), this.value);
    this.value = this.value.trim();
    if (typeof refreshCompareSampleLabels === 'function') refreshCompareSampleLabels();
  });
  $(window).off('storage.compareGroups').on('storage.compareGroups', function(event) {
    if (event.originalEvent.key !== compareSampleGroupsStorageKey()) return;
    compareSampleGroupsLoad();
    updateCompareSampleGroupInputs();
    if (typeof compareOrdinationApplyDefaultColour === 'function') compareOrdinationApplyDefaultColour();
    if (typeof renderCompareOrdination === 'function') renderCompareOrdination();
    if (typeof renderCompareDendrogram === 'function') renderCompareDendrogram();
    if (typeof renderCompareDiversityPlot === 'function') renderCompareDiversityPlot();
    if (typeof refreshCompareAccumulationGroups === 'function') refreshCompareAccumulationGroups();
    if (typeof renderCompareUpSet === 'function') renderCompareUpSet();
    if (typeof renderCompareTaxonTrends === 'function') renderCompareTaxonTrends();
  });
  $(window).off('storage.compareOrder').on('storage.compareOrder', function(event) {
    if (event.originalEvent.key !== compareSampleOrderStorageKey()) return;
    compareSampleOrderLoad();
    if (currentPage === 'Compare' && sampleOrdertype === 'Manual' &&
        typeof refreshCompareSampleOrder === 'function') refreshCompareSampleOrder();
  });
  $(window).off('storage.compareNames').on('storage.compareNames', function(event) {
    if (event.originalEvent.key !== compareSampleNamesStorageKey()) return;
    compareSampleNamesLoad();
    if (typeof updateCompareSampleNameList === 'function') updateCompareSampleNameList(selectedCompareMetaDataArray);
    if (typeof refreshCompareSampleLabels === 'function') refreshCompareSampleLabels();
  });
  updateCompareGroupSuggestions();
  updateCompareSampleSummary();
}
