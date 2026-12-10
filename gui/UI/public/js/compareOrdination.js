/* global $, socket, uuid, currentPage, clientProject, lcaAbundanceCompare, taxonomicRankSelectedCompare, taxonomicLevelDictRev, selectedCompareMetaDataArray, compareSampleGroupValue, compareSampleCategoryColours, saveAs, getDate, getTime, compareTreeDataGlobal, updateComparePlots, toolTipDiv, tooltipPos, tooltipPosY */

var compareOrdinationResult = null;
var compareOrdinationRequestSerial = 0;
var compareOrdinationTimer = null;
var compareOrdinationColourByUserChosen = false;
var compareOrdinationYaw = 0.6;
var compareOrdinationPitch = 0.4;
var compareOrdinationZoom = 1;
var compareOrdinationDrag = null;
var compareOrdinationRenderFrame = null;

function scheduleCompareOrdinationRender() {
  if (compareOrdinationRenderFrame !== null) return;
  compareOrdinationRenderFrame = requestAnimationFrame(function () {
    compareOrdinationRenderFrame = null;
    renderCompareOrdination();
  });
}

function compareOrdinationActive() {
  return currentPage === 'Compare' && !$('#compareOrdinationView').prop('hidden');
}

function compareOrdinationMetadata(sample) {
  return (selectedCompareMetaDataArray || []).find(function (entry) {
    return String(entry.pathRun) === String(sample.runId) && entry.pathName === sample.name;
  });
}

function compareOrdinationDisplayName(sample) {
  var metadata = compareOrdinationMetadata(sample);
  return metadata ? compareSampleDisplayNameById(metadata.pathRun, metadata.pathName) : sample.name;
}

function compareResultRunLabel(runId, name) {
  var metadata = compareOrdinationMetadata({ runId: runId, name: name });
  return metadata && metadata.displayRunId || runId;
}

function compareOrdinationGroup(sample) {
  var mode = $('#compareOrdinationColourBy').val();
  if (mode === 'none') return 'All samples';
  if (mode === 'run') return compareResultRunLabel(sample.runId, sample.name);
  if (mode === 'manual') return compareSampleGroupValue(sample.runId, sample.name) || 'Ungrouped';
  var metadata = compareOrdinationMetadata(sample);
  // Same site as 'Set groups from metadata': locationName, else location, else sampleLocation.
  return metadata && compareSampleMetadataGroup(metadata, 'location') || 'No site';
}

function compareOrdinationHasAssignedGroups(samples, groupValue) {
  return samples.some(function (sample) {
    return Boolean(groupValue(sample.pathRun, sample.pathName));
  });
}

function compareOrdinationDefaultColour(samples, groupValue) {
  return compareOrdinationHasAssignedGroups(samples, groupValue) ? 'manual' : 'run';
}

function compareOrdinationApplyDefaultColour() {
  if (compareOrdinationColourByUserChosen) return;
  var samples = typeof selectedCompareMetaDataArray === 'undefined' ? [] : selectedCompareMetaDataArray;
  $('#compareOrdinationColourBy').val(compareOrdinationDefaultColour(samples, compareSampleGroupValue));
}

function initialiseCompareOrdination() {
  compareOrdinationResult = null;
  compareOrdinationRequestSerial++;
  compareOrdinationColourByUserChosen = false;
  compareOrdinationYaw = 0.6;
  compareOrdinationPitch = 0.4;
  compareOrdinationZoom = 1;
  compareOrdinationDrag = null;
  if (compareOrdinationRenderFrame !== null) cancelAnimationFrame(compareOrdinationRenderFrame);
  compareOrdinationRenderFrame = null;
  compareOrdinationApplyDefaultColour();
  $('#compareOrdinationSettingsButton').off('.ordination').on('click.ordination', function () {
    var open = $('#compareOrdinationSettings').prop('hidden');
    $('#compareOrdinationSettings').prop('hidden', !open);
    $(this).attr('aria-expanded', String(open));
    if (open) $('#compareOrdinationSettingsTitle').trigger('focus');
    requestAnimationFrame(renderCompareOrdination);
  });
  $('#compareOrdinationSettingsClose').off('.ordination').on('click.ordination', function () {
    $('#compareOrdinationSettings').prop('hidden', true);
    $('#compareOrdinationSettingsButton').attr('aria-expanded', 'false').trigger('focus');
    requestAnimationFrame(renderCompareOrdination);
  });
  $('#compareOrdinationMethod').off('.ordination').on('change.ordination', function () {
    $('#compareOrdinationPseudocountGroup').prop('hidden', this.value !== 'aitchison');
    requestCompareOrdination();
  });
  $('#compareOrdinationPrevalence, #compareOrdinationPseudocount').off('.ordination').on('input.ordination change.ordination', function () {
    clearTimeout(compareOrdinationTimer);
    compareOrdinationTimer = setTimeout(requestCompareOrdination, 300);
  });
  $('#compareOrdinationColourBy').off('.ordination').on('change.ordination', function () {
    compareOrdinationColourByUserChosen = true;
    renderCompareOrdination();
  });
  $('#compareOrdinationShowLabels').off('.ordination').on('change.ordination', renderCompareOrdination);
  $('#compareOrdinationViewMode').off('.ordination').on('change.ordination', renderCompareOrdination);
  $('#compareOrdinationPlot').off('.ordination3d')
    .on('pointerdown.ordination3d', function (event) {
      if ($('#compareOrdinationViewMode').val() !== '3d' || event.button !== 0) return;
      if (event.target.closest('.compareSampleGroupLegendItem')) return;
      var pointer = event.originalEvent;
      compareOrdinationDrag = { id: pointer.pointerId, x: pointer.clientX, y: pointer.clientY };
      this.classList.add('dragging');
      this.setPointerCapture(pointer.pointerId);
      compareOrdinationHideTooltip();
      event.preventDefault();
    })
    .on('pointermove.ordination3d', function (event) {
      var pointer = event.originalEvent;
      if (!compareOrdinationDrag || pointer.pointerId !== compareOrdinationDrag.id) return;
      compareOrdinationYaw += (pointer.clientX - compareOrdinationDrag.x) * 0.008;
      compareOrdinationPitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2,
        compareOrdinationPitch + (pointer.clientY - compareOrdinationDrag.y) * 0.008));
      compareOrdinationDrag.x = pointer.clientX;
      compareOrdinationDrag.y = pointer.clientY;
      scheduleCompareOrdinationRender();
    })
    .on('pointerup.ordination3d pointercancel.ordination3d lostpointercapture.ordination3d', function () {
      compareOrdinationDrag = null;
      this.classList.remove('dragging');
    })
    .on('wheel.ordination3d', function (event) {
      if ($('#compareOrdinationViewMode').val() !== '3d') return;
      event.preventDefault();
      compareOrdinationZoom = Math.max(0.5, Math.min(2.5,
        compareOrdinationZoom * Math.exp(-event.originalEvent.deltaY * 0.001)));
      scheduleCompareOrdinationRender();
    });
  $('#exportCompareOrdinationSVG').off('.ordination').on('click.ordination', function (event) { event.preventDefault(); compareOrdinationExportSvg(); });
  $('#exportCompareOrdinationPNG').off('.ordination').on('click.ordination', function (event) { event.preventDefault(); compareOrdinationExportPng(); });
  $('#exportCompareOrdinationCoordinates').off('.ordination').on('click.ordination', function (event) { event.preventDefault(); compareOrdinationExportCoordinates(); });
  $('#exportCompareOrdinationDistances').off('.ordination').on('click.ordination', function (event) { event.preventDefault(); compareOrdinationExportDistances(); });
  $(window).off('resize.compareOrdination').on('resize.compareOrdination', function () {
    if (compareOrdinationActive()) renderCompareOrdination();
  });
}

function requestCompareOrdination() {
  if (!compareOrdinationActive()) return;
  var serial = ++compareOrdinationRequestSerial;
  var prevalence = Number($('#compareOrdinationPrevalence').val());
  var pseudocount = Number($('#compareOrdinationPseudocount').val());
  if (!Number.isInteger(prevalence) || prevalence < 1 || !Number.isFinite(pseudocount) || pseudocount < 0) {
    compareOrdinationResult = null;
    $('#compareOrdinationStatus').text('Enter a positive whole number for prevalence and a nonnegative pseudocount.');
    $('#compareOrdinationPlot').empty();
    return;
  }
  compareOrdinationResult = null;
  $('#compareOrdinationPlot').empty();
  $('#compareOrdinationStatus').text('Calculating ordination…');
  socket.emit('compare-ordination-request', {
    clientId: uuid, lca: 'lca_' + lcaAbundanceCompare, rank: taxonomicRankSelectedCompare,
    method: $('#compareOrdinationMethod').val(), minimumPrevalence: prevalence, pseudocount: pseudocount
  }, function (response) {
    if (serial !== compareOrdinationRequestSerial || !compareOrdinationActive()) return;
    if (!response || response.error) {
      compareOrdinationResult = null;
      $('#compareOrdinationStatus').text(response && response.error || 'Could not calculate ordination.');
      $('#compareOrdinationPlot').empty();
      return;
    }
    compareOrdinationResult = response.data;
    renderCompareOrdination();
  });
}

function compareOrdinationSvgElement(tag, attributes, parent, label) {
  var element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  Object.keys(attributes || {}).forEach(function (key) { element.setAttribute(key, attributes[key]); });
  if (label != null) element.textContent = label;
  parent.appendChild(element);
  return element;
}

function compareOrdinationHideTooltip() {
  toolTipDiv.interrupt().style('opacity', 0);
}

function compareOrdinationShowTooltip(samples, event) {
  toolTipDiv.interrupt().html('');
  var showGroups = compareOrdinationHasAssignedGroups(selectedCompareMetaDataArray || [], compareSampleGroupValue);
  var content = toolTipDiv.append('div').style('text-align', 'left')
    .style('max-width', 'min(400px, calc(100vw - 32px))')
    .style('white-space', 'normal').style('overflow-wrap', 'anywhere');
  content.append('small').attr('class', 'text-gray-800')
    .text(samples.length === 1 ? 'Sample' : samples.length + ' samples near this point');
  samples.forEach(function (sample, index) {
    content.append('div').style('font-weight', 'bold').style('font-size', '0.9rem')
      .text(compareOrdinationDisplayName(sample) + (index === 0 && samples.length > 1 ? ' (hovered)' : ''));
    content.append('div').append('small').attr('class', 'text-gray-800')
      .text('Run: ' + compareResultRunLabel(sample.runId, sample.name));
    if (showGroups) {
      content.append('div').append('small').attr('class', 'text-gray-800')
        .text('Group: ' + (compareSampleGroupValue(sample.runId, sample.name) || 'Ungrouped'));
    }
  });
  if (samples.length === 1) {
    content.append('hr').attr('class', 'toolTipLine');
    content.append('small').text('PC1: ' + samples[0].x.toFixed(4) + ' · PC2: ' + samples[0].y.toFixed(4) +
      ($('#compareOrdinationViewMode').val() === '3d' ? ' · PC3: ' + samples[0].z.toFixed(4) : ''));
  }
  toolTipDiv.style('z-index', 1100).style('opacity', .95)
    .style('left', tooltipPos(event.pageX + 12) + 'px')
    .style('top', tooltipPosY(event.pageY + 12) + 'px');
}

function compareOrdinationWrapLegendLabel(label, maxWidth, measure) {
  var remaining = String(label).trim();
  var lines = [];
  while (remaining) {
    if (measure(remaining) <= maxWidth) {
      lines.push(remaining);
      break;
    }
    var length = 1;
    while (length < remaining.length && measure(remaining.slice(0, length + 1)) <= maxWidth) length++;
    var segment = remaining.slice(0, length);
    var separator = Math.max(segment.lastIndexOf(' '), segment.lastIndexOf('_'), segment.lastIndexOf('-'));
    if (separator >= Math.floor(length / 2)) length = separator + 1;
    lines.push(remaining.slice(0, length).trim());
    remaining = remaining.slice(length).trimStart();
  }
  return lines.length ? lines : [''];
}

function compareOrdinationLegendLayout(groups, availableWidth, measure) {
  var labelOffset = 16, itemGap = 22, lineHeight = 16, rowGap = 10;
  var x = 0, y = 0, rowHeight = 0;
  var items = groups.map(function (group) {
    var lines = compareOrdinationWrapLegendLabel(group, availableWidth - labelOffset - 4, measure);
    var width = labelOffset + Math.max.apply(null, lines.map(measure)) + 4;
    var height = lines.length * lineHeight;
    if (x > 0 && x + width > availableWidth) {
      x = 0;
      y += rowHeight + rowGap;
      rowHeight = 0;
    }
    var item = { group: group, x: x, y: y, width: width, height: height, lines: lines };
    x += width + itemGap;
    rowHeight = Math.max(rowHeight, height);
    return item;
  });
  return { items: items, height: y + rowHeight };
}

function compareOrdinationEqualAxisDomains(points, plotWidth, plotHeight) {
  var xs = points.map(function (point) { return point.x; });
  var ys = points.map(function (point) { return point.y; });
  var xmin = Math.min.apply(null, xs), xmax = Math.max.apply(null, xs);
  var ymin = Math.min.apply(null, ys), ymax = Math.max.apply(null, ys);
  var xpad = Math.max((xmax - xmin) * 0.1, 0.01);
  var ypad = Math.max((ymax - ymin) * 0.1, 0.01);
  var xspan = xmax - xmin + 2 * xpad;
  var yspan = ymax - ymin + 2 * ypad;
  var unitsPerPixel = Math.max(xspan / plotWidth, yspan / plotHeight);
  var xcentre = (xmin + xmax) / 2, ycentre = (ymin + ymax) / 2;
  return {
    xmin: xcentre - unitsPerPixel * plotWidth / 2,
    xmax: xcentre + unitsPerPixel * plotWidth / 2,
    ymin: ycentre - unitsPerPixel * plotHeight / 2,
    ymax: ycentre + unitsPerPixel * plotHeight / 2
  };
}

function compareOrdinationProject3d(point, yaw, pitch) {
  var horizontal = point.x * Math.cos(yaw) - point.y * Math.sin(yaw);
  var depth = point.x * Math.sin(yaw) + point.y * Math.cos(yaw);
  return {
    x: horizontal,
    y: point.z * Math.cos(pitch) - depth * Math.sin(pitch),
    depth: point.z * Math.sin(pitch) + depth * Math.cos(pitch)
  };
}

function compareSampleGroupRenderLegend(svg, legend, left, top, colours, pointElements, hideTooltip) {
  var legendElements = [];
  function highlight(group) {
    pointElements.forEach(function (item) {
      var matching = group && item.group === group;
      item.circle.style.opacity = !group || matching ? '1' : '0.25';
      item.circle.style.stroke = matching ? '#1f1f1f' : '';
      item.circle.style.strokeWidth = matching ? '2px' : '';
      if (item.label) item.label.style.opacity = !group || matching ? '1' : '0.25';
    });
    legendElements.forEach(function (item) {
      item.element.style.opacity = !group || item.group === group ? '1' : '0.3';
      item.label.style.fontWeight = group && item.group === group ? 'bold' : 'normal';
    });
  }
  legend.items.forEach(function (item) {
    var lx = left + item.x, ly = top + item.y;
    var element = compareOrdinationSvgElement('g', { class: 'compareSampleGroupLegendItem', tabindex: 0, role: 'img',
      'aria-label': item.group + ': highlight matching samples' }, svg);
    compareOrdinationSvgElement('rect', { x: lx - 6, y: ly - 14,
      width: item.width + 8, height: item.height + 10, fill: 'transparent' }, element);
    compareOrdinationSvgElement('circle', { cx: lx, cy: ly - 4, r: 6,
      fill: colours[item.group], stroke: '#333', 'stroke-width': 0.8 }, element);
    var label = compareOrdinationSvgElement('text', { x: lx + 16, y: ly,
      fill: '#444', 'font-size': 12 }, element);
    item.lines.forEach(function (line, index) {
      compareOrdinationSvgElement('tspan', { x: lx + 16, dy: index ? 16 : 0 }, label, line);
    });
    legendElements.push({ group: item.group, element: element, label: label });
    element.addEventListener('mouseenter', function () { hideTooltip(); highlight(item.group); });
    element.addEventListener('mouseleave', function () { highlight(null); });
    element.addEventListener('focus', function () { hideTooltip(); highlight(item.group); });
    element.addEventListener('blur', function () { highlight(null); });
  });
}

function renderCompareOrdination3d(holder, result, groups, colours, width) {
  var plotWidth = width - 115, plotHeight = 410;
  var left = 75, top = 45, legendTop = 515;
  var context = document.createElement('canvas').getContext('2d');
  if (context) context.font = '12px Arial';
  var measureLegend = function (label) {
    return context ? context.measureText(label).width : String(label).length * 7;
  };
  var legend = compareOrdinationLegendLayout(groups, width - 115, measureLegend);
  var height = legendTop + legend.height + 20;
  var svg = compareOrdinationSvgElement('svg', {
    id: 'compareOrdinationSvg', xmlns: 'http://www.w3.org/2000/svg',
    width: width, height: height, viewBox: '0 0 ' + width + ' ' + height,
    style: 'font-family: Arial, Helvetica, sans-serif', role: 'img',
    'aria-label': 'Rotatable 3D PCoA of selected samples'
  }, holder);
  compareOrdinationSvgElement('rect', { width: width, height: height, fill: '#fff' }, svg);
  var centreX = left + plotWidth / 2, centreY = top + plotHeight / 2;
  var radius = Math.max(0.01, Math.max.apply(null, result.points.map(function (point) {
    return Math.hypot(point.x, point.y, point.z);
  }))) * 1.15;
  var scale = (Math.min(plotWidth, plotHeight) - 70) / (2 * radius) * compareOrdinationZoom;
  var project = function (point) {
    var rotated = compareOrdinationProject3d(point, compareOrdinationYaw, compareOrdinationPitch);
    return { x: centreX + rotated.x * scale, y: centreY - rotated.y * scale, depth: rotated.depth };
  };
  var origin = project({ x: 0, y: 0, z: 0 });
  ['x', 'y', 'z'].forEach(function (axis, index) {
    var negative = { x: 0, y: 0, z: 0 }, positive = { x: 0, y: 0, z: 0 };
    negative[axis] = -radius;
    positive[axis] = radius;
    var start = project(negative), end = project(positive);
    var colour = ['#607d9c', '#9b7653', '#688c72'][index];
    compareOrdinationSvgElement('line', { x1: start.x, y1: start.y, x2: origin.x, y2: origin.y,
      stroke: colour, 'stroke-width': 1, 'stroke-dasharray': '4 4' }, svg);
    compareOrdinationSvgElement('line', { x1: origin.x, y1: origin.y, x2: end.x, y2: end.y,
      stroke: colour, 'stroke-width': 1.5 }, svg);
    compareOrdinationSvgElement('text', { x: end.x + (end.x >= centreX ? 7 : -7), y: end.y - 5,
      'text-anchor': end.x >= centreX ? 'start' : 'end', fill: colour, 'font-size': 12,
      'font-weight': 'bold' }, svg,
    'PC' + (index + 1) + ' (' + result.axisPercent[index].toFixed(1) + '%)');
  });
  compareOrdinationSvgElement('circle', { cx: origin.x, cy: origin.y, r: 2, fill: '#777' }, svg);
  var projected = result.points.map(function (point) {
    return { point: point, position: project(point) };
  });
  var pointElements = [];
  projected.sort(function (a, b) { return a.position.depth - b.position.depth; });
  projected.forEach(function (entry) {
    var point = entry.point, position = entry.position;
    var circle = compareOrdinationSvgElement('circle', { class: 'compareOrdinationPoint',
      cx: position.x, cy: position.y, r: 7, fill: colours[compareOrdinationGroup(point)],
      stroke: '#333', 'stroke-width': 0.8, tabindex: 0,
      'aria-label': compareOrdinationDisplayName(point) + ' (' + compareResultRunLabel(point.runId, point.name) + ')' }, svg);
    var nearby = [point].concat(projected.filter(function (other) {
      return other.point !== point && Math.hypot(other.position.x - position.x,
        other.position.y - position.y) <= 6;
    }).map(function (other) { return other.point; }));
    circle.addEventListener('mouseenter', function (event) { compareOrdinationShowTooltip(nearby, event); });
    circle.addEventListener('mousemove', function (event) { compareOrdinationShowTooltip(nearby, event); });
    circle.addEventListener('mouseleave', compareOrdinationHideTooltip);
    circle.addEventListener('focus', function () {
      var rect = circle.getBoundingClientRect();
      compareOrdinationShowTooltip(nearby, { pageX: rect.right + window.pageXOffset, pageY: rect.top + window.pageYOffset });
    });
    circle.addEventListener('blur', compareOrdinationHideTooltip);
    var pointLabel = null;
    if ($('#compareOrdinationShowLabels').prop('checked')) {
      pointLabel = compareOrdinationSvgElement('text', { x: position.x + 9, y: position.y - 8,
        fill: '#333', 'font-size': 11 }, svg, compareOrdinationDisplayName(point));
    }
    pointElements.push({ group: compareOrdinationGroup(point), circle: circle, label: pointLabel });
  });
  compareOrdinationSvgElement('text', { x: width / 2, y: 24, 'text-anchor': 'middle',
    fill: '#333', 'font-size': 14, 'font-weight': 'bold' }, svg,
  (result.method === 'aitchison' ? 'Aitchison (CLR)' : 'Bray–Curtis') + ' · ' +
    taxonomicLevelDictRev[result.rank] + ' · LCA ' + lcaAbundanceCompare + '%');
  compareSampleGroupRenderLegend(svg, legend, 75, legendTop, colours, pointElements, compareOrdinationHideTooltip);
}

function renderCompareOrdination() {
  compareOrdinationApplyDefaultColour();
  var result = compareOrdinationResult;
  var holder = document.getElementById('compareOrdinationPlot');
  if (!result || !holder || !compareOrdinationActive()) return;
  compareOrdinationHideTooltip();
  holder.textContent = '';
  var groups = [...new Set(result.points.map(compareOrdinationGroup))].sort();
  var colourBy = $('#compareOrdinationColourBy').val();
  var categoryMode = { manual: 'group', site: 'location', run: 'run', none: 'all' }[colourBy];
  var colours = compareSampleCategoryColours(categoryMode);
  var width = Math.max(540, Math.min(900, Math.floor(holder.clientWidth || 700)));
  var hasThirdAxis = Boolean(result.axisPercent[2] > 0);
  $('#compareOrdinationViewMode option[value="3d"]').prop('disabled', !hasThirdAxis);
  if (!hasThirdAxis && $('#compareOrdinationViewMode').val() === '3d') {
    $('#compareOrdinationViewMode').val('2d');
  }
  var view3d = $('#compareOrdinationViewMode').val() === '3d';
  holder.classList.toggle('compareOrdination3d', view3d);
  $('#compareOrdinationStatus').text(result.sampleCount + ' samples · ' + result.featureCount +
    ' taxa' + (result.excludedCount ? ' · ' + result.excludedCount + ' excluded' : '') +
    (result.lingoesConstant ? ' · Lingoes correction applied to plot coordinates' : '') +
    (view3d ? ' · Drag to rotate; scroll to zoom' : '') + '.');
  if (view3d) {
    renderCompareOrdination3d(holder, result, groups, colours, width);
    return;
  }
  var plotWidth = width - 115;
  var plotHeight = 410;
  var legendLeft = 75, legendTop = 515, legendRight = 40;
  var context = document.createElement('canvas').getContext('2d');
  if (context) context.font = '12px Arial';
  var measureLegend = function (label) {
    return context ? context.measureText(label).width : String(label).length * 7;
  };
  var legend = compareOrdinationLegendLayout(groups, width - legendLeft - legendRight, measureLegend);
  var height = legendTop + legend.height + 20;
  var left = 75, top = 45;
  var svg = compareOrdinationSvgElement('svg', { id: 'compareOrdinationSvg', xmlns: 'http://www.w3.org/2000/svg', width: width, height: height, viewBox: '0 0 ' + width + ' ' + height, style: 'font-family: Arial, Helvetica, sans-serif', role: 'img', 'aria-label': 'PCoA of selected samples' }, holder);
  compareOrdinationSvgElement('rect', { width: width, height: height, fill: '#fff' }, svg);
  var domains = compareOrdinationEqualAxisDomains(result.points, plotWidth, plotHeight);
  var xmin = domains.xmin, xmax = domains.xmax;
  var ymin = domains.ymin, ymax = domains.ymax;
  var xscale = function (value) { return left + (value - xmin) / (xmax - xmin) * plotWidth; };
  var yscale = function (value) { return top + plotHeight - (value - ymin) / (ymax - ymin) * plotHeight; };
  for (var tick = 0; tick <= 4; tick++) {
    var tx = left + tick * plotWidth / 4;
    var ty = top + tick * plotHeight / 4;
    compareOrdinationSvgElement('line', { x1: tx, y1: top, x2: tx, y2: top + plotHeight, stroke: '#edf0f4' }, svg);
    compareOrdinationSvgElement('line', { x1: left, y1: ty, x2: left + plotWidth, y2: ty, stroke: '#edf0f4' }, svg);
    compareOrdinationSvgElement('text', { x: tx, y: top + plotHeight + 20, 'text-anchor': 'middle', fill: '#666', 'font-size': 11 }, svg, (xmin + tick * (xmax - xmin) / 4).toFixed(2));
    compareOrdinationSvgElement('text', { x: left - 10, y: ty + 4, 'text-anchor': 'end', fill: '#666', 'font-size': 11 }, svg, (ymax - tick * (ymax - ymin) / 4).toFixed(2));
  }
  compareOrdinationSvgElement('line', { x1: left, y1: top + plotHeight, x2: left + plotWidth, y2: top + plotHeight, stroke: '#858796' }, svg);
  compareOrdinationSvgElement('line', { x1: left, y1: top, x2: left, y2: top + plotHeight, stroke: '#858796' }, svg);
  var pointElements = [];
  result.points.forEach(function (point) {
    var circle = compareOrdinationSvgElement('circle', { class: 'compareOrdinationPoint', cx: xscale(point.x), cy: yscale(point.y), r: 7, fill: colours[compareOrdinationGroup(point)], stroke: '#333', 'stroke-width': 0.8, tabindex: 0, 'aria-label': compareOrdinationDisplayName(point) + ' (' + compareResultRunLabel(point.runId, point.name) + ')' }, svg);
    var nearby = [point].concat(result.points.filter(function (other) {
      return other !== point && Math.hypot(xscale(other.x) - xscale(point.x), yscale(other.y) - yscale(point.y)) <= 6;
    }));
    circle.addEventListener('mouseenter', function (event) { compareOrdinationShowTooltip(nearby, event); });
    circle.addEventListener('mousemove', function (event) { compareOrdinationShowTooltip(nearby, event); });
    circle.addEventListener('mouseleave', compareOrdinationHideTooltip);
    circle.addEventListener('focus', function () {
      var rect = circle.getBoundingClientRect();
      compareOrdinationShowTooltip(nearby, { pageX: rect.right + window.pageXOffset, pageY: rect.top + window.pageYOffset });
    });
    circle.addEventListener('blur', compareOrdinationHideTooltip);
    var pointLabel = null;
    if ($('#compareOrdinationShowLabels').prop('checked')) {
      pointLabel = compareOrdinationSvgElement('text', { x: xscale(point.x) + 9, y: yscale(point.y) - 8,
        fill: '#333', 'font-size': 11 }, svg, compareOrdinationDisplayName(point));
    }
    pointElements.push({ group: compareOrdinationGroup(point), circle: circle, label: pointLabel });
  });
  compareOrdinationSvgElement('text', { x: left + plotWidth / 2, y: top + plotHeight + 45, 'text-anchor': 'middle', fill: '#444', 'font-size': 13 }, svg, 'PC1 (' + result.axisPercent[0].toFixed(1) + '%)');
  compareOrdinationSvgElement('text', { x: 18, y: top + plotHeight / 2, transform: 'rotate(-90 18 ' + (top + plotHeight / 2) + ')', 'text-anchor': 'middle', fill: '#444', 'font-size': 13 }, svg, 'PC2 (' + result.axisPercent[1].toFixed(1) + '%)');
  compareOrdinationSvgElement('text', { x: width / 2, y: 24, 'text-anchor': 'middle', fill: '#333', 'font-size': 14, 'font-weight': 'bold' }, svg, (result.method === 'aitchison' ? 'Aitchison (CLR)' : 'Bray–Curtis') + ' · ' + taxonomicLevelDictRev[result.rank] + ' · LCA ' + lcaAbundanceCompare + '%');
  compareSampleGroupRenderLegend(svg, legend, legendLeft, legendTop, colours, pointElements, compareOrdinationHideTooltip);
}

function compareOrdinationFilename(suffix) {
  return 'marti_ordination_' + getDate() + '_' + getTime() + '_' + suffix;
}

function compareOrdinationSvgString() {
  var svg = document.getElementById('compareOrdinationSvg');
  return svg && new XMLSerializer().serializeToString(svg);
}

function compareOrdinationExportSvg() {
  var source = compareOrdinationSvgString();
  if (source) saveAs(new Blob([source], { type: 'image/svg+xml;charset=utf-8' }), compareOrdinationFilename('plot.svg'));
}

function compareOrdinationExportPng() {
  var source = compareOrdinationSvgString();
  var svg = document.getElementById('compareOrdinationSvg');
  if (!source || !svg) return;
  var url = URL.createObjectURL(new Blob([source], { type: 'image/svg+xml;charset=utf-8' }));
  var image = new Image();
  image.onload = function () {
    var canvas = document.createElement('canvas');
    canvas.width = Number(svg.getAttribute('width')) * 2;
    canvas.height = Number(svg.getAttribute('height')) * 2;
    var context = canvas.getContext('2d');
    context.scale(2, 2);
    context.drawImage(image, 0, 0);
    canvas.toBlob(function (blob) { if (blob) saveAs(blob, compareOrdinationFilename('plot.png')); }, 'image/png');
    URL.revokeObjectURL(url);
  };
  image.onerror = function () { URL.revokeObjectURL(url); $('#compareOrdinationStatus').text('PNG export failed. Try SVG export.'); };
  image.src = url;
}

function compareOrdinationCsvCell(value) {
  var text = String(value == null ? '' : value);
  return '"' + text.replace(/"/g, '""') + '"';
}

function compareOrdinationSaveCsv(rows, suffix) {
  var csv = rows.map(function (row) { return row.map(compareOrdinationCsvCell).join(','); }).join('\r\n') + '\r\n';
  saveAs(new Blob([csv], { type: 'text/csv;charset=utf-8' }), compareOrdinationFilename(suffix));
}

function compareOrdinationExportCoordinates() {
  var result = compareOrdinationResult;
  if (!result) return;
  var rows = [['Run ID', 'Sample ID', 'Sample path', 'Group', 'PC1', 'PC2', 'PC3', 'PC1 variance %', 'PC2 variance %', 'PC3 variance %', 'Retained taxa', 'Coverage %', 'Method', 'Rank', 'LCA %', 'Minimum prevalence', 'Pseudocount', 'Lingoes constant']];
  result.points.forEach(function (point) {
    rows.push([compareResultRunLabel(point.runId, point.name), compareOrdinationDisplayName(point), point.name, compareOrdinationGroup(point), point.x, point.y, point.z, result.axisPercent[0], result.axisPercent[1], result.axisPercent[2], result.featureCount, point.coveragePercent, result.method, taxonomicLevelDictRev[result.rank], lcaAbundanceCompare, result.minimumPrevalence, result.pseudocount, result.lingoesConstant]);
  });
  compareOrdinationSaveCsv(rows, 'coordinates.csv');
}

function compareOrdinationExportDistances() {
  var result = compareOrdinationResult;
  if (!result) return;
  var names = result.points.map(function (point) { return compareResultRunLabel(point.runId, point.name) + ' / ' + compareOrdinationDisplayName(point) + ' (' + point.name + ')'; });
  var rows = [[''].concat(names)];
  result.distances.forEach(function (row, i) { rows.push([names[i]].concat(row)); });
  compareOrdinationSaveCsv(rows, 'distances.csv');
}

if (typeof module !== 'undefined') module.exports = {
  compareOrdinationWrapLegendLabel: compareOrdinationWrapLegendLabel,
  compareOrdinationLegendLayout: compareOrdinationLegendLayout,
  compareOrdinationEqualAxisDomains: compareOrdinationEqualAxisDomains,
  compareOrdinationHasAssignedGroups: compareOrdinationHasAssignedGroups,
  compareOrdinationDefaultColour: compareOrdinationDefaultColour,
  compareOrdinationProject3d: compareOrdinationProject3d
};
