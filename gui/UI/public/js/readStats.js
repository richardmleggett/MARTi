// Read stats: mean read length, read quality, and the identity and query coverage of each read's
// best hit, for the reads at or below a taxon. The engine works these out (tree node "readStats" and
// sample.json "readStats"); this file turns them into taxa table cells and a block for the taxon
// panel. Pure functions are exported for node tests.
(function(root) {
  'use strict';

  // Values are judged only for taxa with at least this many reads
  var MIN_READS = 10;

  // How far below the sample's own value a taxon has to be, in percentage points, to be tinted
  var GAPS = {
    meanIdentity: { moderate: 2, poor: 5 },
    meanQueryCoverage: { moderate: 10, poor: 25 }
  };

  var FIELDS = ['meanLength', 'meanQ', 'meanIdentity', 'meanQueryCoverage'];

  var LABELS = {
    meanLength: 'Mean read length',
    meanQ: 'Mean read quality',
    meanIdentity: 'Best-hit identity',
    meanQueryCoverage: 'Best-hit query coverage'
  };

  var DESCRIPTIONS = {
    meanLength: 'Mean read length',
    meanQ: 'Mean read quality (Q)',
    meanIdentity: 'Mean percent identity of each read\'s best hit',
    meanQueryCoverage: 'Mean percent of each read covered by its best hit'
  };

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function hasValue(stats, field) {
    return !!stats && typeof stats[field] === 'number' && isFinite(stats[field]);
  }

  // Text for a value, without units
  function formatValue(field, value) {
    if (typeof value !== 'number' || !isFinite(value)) { return '-'; }
    if (field === 'meanLength') { return Math.round(value).toLocaleString('en-GB'); }
    return value.toFixed(1);
  }

  // Text for a value, with units
  function formatWithUnits(field, value) {
    var text = formatValue(field, value);
    if (text === '-') { return text; }
    if (field === 'meanLength') { return text + ' bp'; }
    if (field === 'meanQ') { return 'Q' + text; }
    return text + '%';
  }

  // 'normal' | 'moderate' | 'poor' (well below the sample) | 'insufficient' (too few reads) |
  // 'none' (no value). Only identity and query coverage are judged; other fields are 'normal'
  // whenever they have a value.
  function category(stats, sampleStats, field) {
    if (!hasValue(stats, field)) { return 'none'; }
    var gaps = GAPS[field];
    if (!gaps) { return 'normal'; }
    if (!(stats.reads >= MIN_READS) || !hasValue(sampleStats, field)) { return 'insufficient'; }
    var below = sampleStats[field] - stats[field];
    if (below >= gaps.poor) { return 'poor'; }
    if (below >= gaps.moderate) { return 'moderate'; }
    return 'normal';
  }

  function tooltip(stats, sampleStats, field) {
    if (!hasValue(stats, field)) { return 'No value for this taxon'; }
    var text = DESCRIPTIONS[field] + ': ' + formatWithUnits(field, stats[field]) +
               ' over ' + Number(stats.reads).toLocaleString('en-GB') + ' reads';
    if (hasValue(sampleStats, field)) {
      text += '. Sample: ' + formatWithUnits(field, sampleStats[field]);
      if (GAPS[field]) {
        var diff = stats[field] - sampleStats[field];
        text += ' (' + Math.abs(diff).toFixed(1) + ' points ' + (diff < 0 ? 'lower' : 'higher') + ')';
      }
    }
    if (GAPS[field] && !(stats.reads >= MIN_READS)) {
      text += '. Too few reads to judge (needs ' + MIN_READS + ')';
    }
    return text;
  }

  function cellHtml(stats, sampleStats, field) {
    if (!hasValue(stats, field)) {
      return '<span class="readStatsNone">-</span>';
    }
    var cat = category(stats, sampleStats, field);
    return '<span class="readStatsValue readStats-' + cat + '" title="' + escapeHtml(tooltip(stats, sampleStats, field)) + '">' +
           escapeHtml(formatValue(field, stats[field])) + '</span>';
  }

  function sortValue(stats, field) {
    return hasValue(stats, field) ? stats[field] : -1;
  }

  // Small bar chart of the identities of each read's best hit, with the sample's mean marked
  function histogramSvg(hist, sampleMean, width, height) {
    if (!hist || !hist.counts || !hist.counts.length) { return ''; }
    var counts = hist.counts;
    var max = Math.max.apply(null, counts.concat([1]));
    var left = 26, right = 6, top = 4, bottom = 16;
    var plotW = width - left - right, plotH = height - top - bottom;
    var barW = plotW / counts.length;
    var lo = hist.min, hi = hist.min + hist.binWidth * counts.length;
    var svg = '<svg class="readStatsHistogram" width="' + width + '" height="' + height + '" role="img" ' +
              'aria-label="Identity of each read\'s best hit, ' + lo + ' to ' + hi + '%">';
    svg += '<rect class="readStatsHistBg" x="' + left + '" y="' + top + '" width="' + plotW + '" height="' + plotH + '"></rect>';
    counts.forEach(function(c, i) {
      if (c <= 0) { return; }
      var h = Math.max(1, c / max * plotH);
      svg += '<rect class="readStatsHistBar" x="' + (left + i * barW + 0.5).toFixed(1) + '" y="' + (top + plotH - h).toFixed(1) +
             '" width="' + Math.max(1, barW - 1).toFixed(1) + '" height="' + h.toFixed(1) + '"><title>' +
             (lo + i * hist.binWidth) + '–' + (lo + (i + 1) * hist.binWidth) + '%: ' + c + ' reads</title></rect>';
    });
    if (typeof sampleMean === 'number' && sampleMean >= lo && sampleMean <= hi) {
      var x = left + (sampleMean - lo) / (hi - lo) * plotW;
      svg += '<line class="readStatsHistSample" x1="' + x.toFixed(1) + '" x2="' + x.toFixed(1) + '" y1="' + top + '" y2="' + (top + plotH) + '">' +
             '<title>Sample mean ' + sampleMean.toFixed(1) + '%</title></line>';
    }
    svg += '<text class="readStatsHistAxis" x="' + (left - 3) + '" y="' + (top + 8) + '" text-anchor="end">' + max + '</text>';
    svg += '<text class="readStatsHistAxis" x="' + (left - 3) + '" y="' + (top + plotH) + '" text-anchor="end">0</text>';
    svg += '<text class="readStatsHistAxis" x="' + left + '" y="' + (height - 3) + '" text-anchor="start">' + lo + '%</text>';
    svg += '<text class="readStatsHistAxis" x="' + (left + plotW / 2) + '" y="' + (height - 3) + '" text-anchor="middle">identity</text>';
    svg += '<text class="readStatsHistAxis" x="' + (left + plotW) + '" y="' + (height - 3) + '" text-anchor="end">' + hi + '%</text>';
    svg += '</svg>';
    return svg;
  }

  // Block for the taxon panel: the identity histogram, then the four values next to the sample's.
  // It is one section of the panel, placed beside genome coverage where there's room.
  function blockHtml(stats, sampleStats) {
    var html = '<div class="taxonPanelSection readStatsBlock"><div class="readStatsHeading">Reads';
    if (!stats || !stats.reads) {
      return html + '</div><div class="small text-gray-600">No read statistics for this taxon.</div></div>';
    }
    html += ' <span class="readStatsHeadingNote">' + Number(stats.reads).toLocaleString('en-GB') +
            ' at or below this taxon</span></div>';
    html += '<div class="readStatsBody">';
    if (stats.identityHistogram) {
      var hasSample = sampleStats && typeof sampleStats.meanIdentity === 'number';
      html += '<div class="readStatsHistWrap">' +
              histogramSvg(stats.identityHistogram, hasSample ? sampleStats.meanIdentity : null, 300, 64) +
              '<div class="readStatsHistCaption">Reads by best-hit identity' + (hasSample ? '; dashed line: sample mean' : '');
      if (stats.identityHistogram.below > 0) {
        html += '; ' + Number(stats.identityHistogram.below).toLocaleString('en-GB') + ' below ' +
                stats.identityHistogram.min + '% not shown';
      }
      html += '</div></div>';
    }
    html += '<table class="readStatsTable small"><thead><tr><th></th><th>Taxon</th><th>Sample</th></tr></thead><tbody>';
    FIELDS.forEach(function(field) {
      // Rows the classifier can't give (identity and coverage for Kraken2 and Centrifuge) are left out
      if (!hasValue(stats, field) && !hasValue(sampleStats, field)) { return; }
      var cat = category(stats, sampleStats, field);
      html += '<tr><td>' + escapeHtml(LABELS[field]) + '</td>' +
              '<td><span class="readStatsValue readStats-' + cat + '" title="' + escapeHtml(tooltip(stats, sampleStats, field)) + '">' +
              escapeHtml(formatWithUnits(field, stats[field])) + '</span></td>' +
              '<td>' + escapeHtml(formatWithUnits(field, sampleStats ? sampleStats[field] : null)) + '</td></tr>';
    });
    html += '</tbody></table>';
    return html + '</div></div>';
  }

  var api = {
    MIN_READS: MIN_READS,
    FIELDS: FIELDS,
    LABELS: LABELS,
    formatValue: formatValue,
    category: category,
    tooltip: tooltip,
    cellHtml: cellHtml,
    sortValue: sortValue,
    histogramSvg: histogramSvg,
    blockHtml: blockHtml
  };

  root.readStats = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
