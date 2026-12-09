// Genome spread: how evenly the reads assigned to a taxon are spread across its genome.
// The engine works this out (tree node "genomeSpread" and genome_spread.json); this file turns it
// into a taxa table cell and a coverage strip. Pure functions are exported for node tests.
(function(root) {
  'use strict';

  var DISCLAIMER = 'Genome coverage is a development feature and results should be approached with caution.';

  // Spread ratio thresholds for the traffic-light colours
  var GOOD_RATIO = 0.75;
  var POOR_RATIO = 0.5;
  // The largest sequence is shaded on the strip only when it makes up more than this share of the
  // genome (a chromosome next to small plasmids), not when there are several similar chromosomes
  var SHADE_LARGEST_SHARE = 0.8;
  // Sequences are named on the strip, and all listed in the panel, when there are at most this many
  var MAX_LABELLED_SEQUENCES = 10;

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function formatNumber(n) {
    return Number(n).toLocaleString('en-GB');
  }

  function formatLength(bp) {
    if (bp >= 1e6) { return (bp / 1e6).toFixed(2) + ' Mb'; }
    if (bp >= 1e3) { return (bp / 1e3).toFixed(1) + ' kb'; }
    return bp + ' bp';
  }

  // 'good' | 'moderate' | 'poor' | 'insufficient' (too few reads) | 'uninformative' (alignments about
  // as long as the genome) | 'none' (no data)
  function spreadCategory(spread) {
    if (!spread) { return 'none'; }
    if (spread.informative === false) { return 'uninformative'; }
    if (typeof spread.spreadRatio !== 'number') { return 'insufficient'; }
    if (spread.spreadRatio >= GOOD_RATIO) { return 'good'; }
    if (spread.spreadRatio >= POOR_RATIO) { return 'moderate'; }
    return 'poor';
  }

  var categoryText = {
    good: 'Reads spread across the genome',
    moderate: 'Reads somewhat clustered',
    poor: 'Reads clustered in a few regions - possible misclassification',
    insufficient: 'Too few reads to judge',
    uninformative: 'Alignments cover most of this short genome, so spread can\'t be judged',
    none: 'No genome spread data'
  };

  var organelleText = { mitochondrion: 'mitochondrial genome only', plastid: 'plastid genome only' };
  var organelleShort = { mitochondrion: 'MT', plastid: 'PT' };

  function groupingText(grouping, organelle) {
    var text;
    if (grouping === 'assembly') { text = 'assembly'; }
    else if (grouping === 'taxid') { text = 'sequences grouped by taxon ID'; }
    else { text = 'single reference sequence'; }
    if (organelleText[organelle]) { text = organelleText[organelle] + ', ' + text; }
    return text;
  }

  // "chromosome(s)" when every sequence of the genome is known to be a chromosome, else "sequence(s)"
  function sequenceWord(spread, count) {
    var word = spread && spread.sequenceType === 'chromosome' ? 'chromosome' : 'sequence';
    return count === 1 ? word : word + 's';
  }

  // Short label for a sequence: its name (e.g. "1", "X", "pO157") if known, otherwise its accession
  function sequenceLabel(c) {
    return c.name || c.id;
  }

  function spreadTooltip(spread) {
    var category = spreadCategory(spread);
    if (category === 'none') { return categoryText.none; }
    var lines = [categoryText[category]];
    if (typeof spread.spreadRatio === 'number') {
      lines.push('Spread ratio ' + spread.spreadRatio.toFixed(2));
    }
    lines.push(formatNumber(spread.binsOccupied) + ' of ' + formatNumber(spread.bins) + ' bins with reads (' +
               Number(spread.binsExpected).toFixed(1) + ' expected)');
    lines.push(formatNumber(spread.reads) + ' reads on ' + spread.genome + ' (' + groupingText(spread.grouping, spread.organelle) + ', ' +
               formatLength(spread.refLength) + ')');
    if (spread.nContigs > 1) {
      lines.push('Reads on ' + formatNumber(spread.contigsHit) + ' of ' + formatNumber(spread.nContigs) + ' ' +
                 sequenceWord(spread, spread.nContigs));
    }
    if (spread.nGenomes > 1) {
      lines.push(formatNumber(spread.nGenomes - 1) + ' other genome' + (spread.nGenomes > 2 ? 's' : '') + ' also hit');
    }
    return lines.join('\n');
  }

  // Table cell: coloured badge with the ratio. The sort value is the ratio (-1 for no data).
  function spreadCellHtml(spread) {
    var category = spreadCategory(spread);
    var text;
    if (category === 'none') {
      text = '-';
    } else if (category === 'insufficient') {
      text = 'n=' + spread.reads;
    } else if (category === 'uninformative') {
      text = 'n/a';
    } else {
      text = spread.spreadRatio.toFixed(2);
    }
    if (category === 'none') {
      return '<span class="genomeSpreadNone" title="' + escapeHtml(categoryText.none) + '">-</span>';
    }
    var marker = organelleShort[spread.organelle]
      ? ' <span class="genomeSpreadOrganelle" title="' + escapeHtml(organelleText[spread.organelle]) + '">' +
        organelleShort[spread.organelle] + '</span>' : '';
    return '<span class="badge genomeSpreadBadge genomeSpread-' + (category === 'uninformative' ? 'insufficient' : category) +
           '" title="' + escapeHtml(spreadTooltip(spread)) + '">' + escapeHtml(text) + '</span>' + marker;
  }

  function spreadSortValue(spread) {
    if (!spread) { return -2; }
    if (spread.informative === false || typeof spread.spreadRatio !== 'number') { return -1; }
    return spread.spreadRatio;
  }

  // Merge bins into `width` pixel columns. Returns an array of read counts, one per column.
  function stripColumns(entry, width) {
    var bins = entry.bins || 1;
    var columns = Math.max(1, Math.min(width, bins));
    var out = new Array(columns).fill(0);
    (entry.counts || []).forEach(function(pair) {
      var bin = pair[0];
      var col = Math.min(columns - 1, Math.floor(bin * columns / bins));
      out[col] += pair[1];
    });
    return out;
  }

  // SVG markup for the coverage strip: one bar per column (height = reads), sequence boundaries
  // as thin vertical lines, and the largest sequence shaded when it dominates the genome. When the
  // genome has a few sequences (up to MAX_LABELLED_SEQUENCES), each is named above the strip.
  // A y-axis on the left shows the scale: the top is labelled with the most reads in any one
  // column, the bottom with 0.
  function stripSvg(entry, width, height) {
    width = width || 400;
    height = height || 48;
    var contigs = entry.contigs || [];
    var labelled = contigs.length > 1 && contigs.length <= MAX_LABELLED_SEQUENCES;
    var top = labelled ? 16 : 4;       // room for sequence names, or just the top axis label
    var bottom = top + height;
    var cols0 = stripColumns(entry, width);
    var max0 = Math.max.apply(null, cols0.concat([1]));
    var gutter = Math.max(30, 12 + 7 * String(formatNumber(max0)).length);   // y-axis labels
    var plotWidth = width - gutter;
    var cols = stripColumns(entry, plotWidth);
    var colWidth = plotWidth / cols.length;
    var max = Math.max.apply(null, cols.concat([1]));
    var bins = entry.bins || 1;
    var binsPerColumn = bins / cols.length;
    var x0 = gutter;
    var parts = [];
    parts.push('<svg class="genomeSpreadStrip" width="' + width + '" height="' + (bottom + 14) +
               '" viewBox="0 0 ' + width + ' ' + (bottom + 14) + '" role="img" aria-label="Read positions across the genome">');
    parts.push('<rect x="' + x0 + '" y="' + top + '" width="' + plotWidth + '" height="' + height + '" class="genomeSpreadStripBg"></rect>');

    contigs.forEach(function(c, i) {
      var x = x0 + c.startBin * plotWidth / bins;
      var next = (i + 1 < contigs.length) ? contigs[i + 1].startBin : bins;
      var segmentWidth = (next - c.startBin) * plotWidth / bins;
      if (c.largest && contigs.length > 1 && entry.refLength && c.length / entry.refLength > SHADE_LARGEST_SHARE) {
        parts.push('<rect x="' + x.toFixed(1) + '" y="' + top + '" width="' + segmentWidth.toFixed(1) +
                   '" height="' + height + '" class="genomeSpreadStripLargest"><title>' + escapeHtml(sequenceLabel(c)) +
                   ' (largest ' + (c.type || 'sequence') + ', ' + formatLength(c.length) + ')</title></rect>');
      }
      if (labelled) {
        // Name above the sequence, if it fits (about 6 px per character); otherwise leave it out
        var label = sequenceLabel(c);
        if (label.length * 6 + 4 <= segmentWidth) {
          parts.push('<text x="' + (x + 2).toFixed(1) + '" y="' + (top - 4) + '" class="genomeSpreadStripAxis genomeSpreadStripLabel">' +
                     escapeHtml(label) + '<title>' + escapeHtml(c.id) + (c.type ? ', ' + escapeHtml(c.type) : '') + ', ' +
                     formatLength(c.length) + ', ' + formatNumber(c.reads || 0) + ' reads</title></text>');
        }
      }
    });

    cols.forEach(function(count, i) {
      if (count > 0) {
        var h = Math.max(2, Math.round((count / max) * height));
        parts.push('<rect x="' + (x0 + i * colWidth).toFixed(1) + '" y="' + (bottom - h) + '" width="' +
                   Math.max(1, colWidth).toFixed(1) + '" height="' + h + '" class="genomeSpreadStripBar"><title>' +
                   formatNumber(count) + ' read' + (count === 1 ? '' : 's') + '</title></rect>');
      }
    });

    contigs.forEach(function(c) {
      if (c.startBin > 0) {
        var x = (x0 + c.startBin * plotWidth / bins).toFixed(1);
        parts.push('<line x1="' + x + '" y1="' + top + '" x2="' + x + '" y2="' + bottom + '" class="genomeSpreadStripBoundary">' +
                   '<title>' + escapeHtml(c.name ? c.name + ' (' + c.id + ')' : c.id) + ', ' + formatLength(c.length) +
                   '</title></line>');
      }
    });

    // y-axis: line, ticks and labels for the maximum (top) and 0 (bottom)
    var scaleText = 'Most reads in one column: ' + formatNumber(max) +
                    (binsPerColumn > 1 ? ' (each column is ' + (Math.round(binsPerColumn * 10) / 10) + ' bins)' : '');
    parts.push('<line x1="' + x0 + '" y1="' + top + '" x2="' + x0 + '" y2="' + bottom + '" class="genomeSpreadStripYAxis"></line>');
    parts.push('<line x1="' + (x0 - 3) + '" y1="' + top + '" x2="' + x0 + '" y2="' + top + '" class="genomeSpreadStripYAxis"></line>');
    parts.push('<line x1="' + (x0 - 3) + '" y1="' + bottom + '" x2="' + x0 + '" y2="' + bottom + '" class="genomeSpreadStripYAxis"></line>');
    parts.push('<text x="' + (x0 - 5) + '" y="' + (top + 4) + '" text-anchor="end" class="genomeSpreadStripAxis genomeSpreadStripYMax">' +
               formatNumber(max) + '<title>' + escapeHtml(scaleText) + '</title></text>');
    parts.push('<text x="' + (x0 - 5) + '" y="' + bottom + '" text-anchor="end" class="genomeSpreadStripAxis">0</text>');
    parts.push('<text transform="translate(7,' + (top + height / 2) + ') rotate(-90)" text-anchor="middle" class="genomeSpreadStripAxis">reads</text>');

    parts.push('<text x="' + x0 + '" y="' + (bottom + 12) + '" class="genomeSpreadStripAxis">0</text>');
    parts.push('<text x="' + width + '" y="' + (bottom + 12) + '" text-anchor="end" class="genomeSpreadStripAxis">' +
               formatLength(entry.refLength) + '</text>');
    parts.push('</svg>');
    return parts.join('');
  }

  // "Reads per chromosome: 1 (40), II (25), pO157 [plasmid] (3)". All sequences, in genome order, when
  // there are at most MAX_LABELLED_SEQUENCES; otherwise the ones with most reads.
  function readsPerSequenceHtml(entry) {
    var contigs = entry.contigs || [];
    if (contigs.length < 2) { return ''; }
    var shown = contigs;
    var more = 0;
    if (contigs.length > MAX_LABELLED_SEQUENCES) {
      shown = contigs.slice().sort(function(a, b) { return (b.reads || 0) - (a.reads || 0); })
                     .slice(0, MAX_LABELLED_SEQUENCES).filter(function(c) { return c.reads > 0; });
      more = (entry.nContigs || contigs.length) - shown.length;
    }
    var allChromosomes = entry.sequenceType === 'chromosome';
    var parts = shown.map(function(c) {
      var typeNote = (!allChromosomes && c.type && c.type !== 'chromosome') ? ' [' + c.type + ']' : '';
      return escapeHtml(sequenceLabel(c)) + typeNote + ' (' + formatNumber(c.reads || 0) + ')';
    });
    var html = '<br/>Reads per ' + sequenceWord(entry, 1) + ': ' + parts.join(', ');
    if (more > 0) {
      html += ' and ' + formatNumber(more) + ' more ' + sequenceWord(entry, more);
    }
    return html;
  }

  // Full panel content for one taxon (entry from genome_spread.json), or a message when there's none.
  // Panel for a taxon: genome coverage, then anything in extraHtml (the read stats section), side by
  // side where the width allows, then the development disclaimer. With options.showCoverage false
  // (the sample can't have genome coverage) the coverage section and disclaimer are left out.
  function panelHtml(taxonName, entry, message, extraHtml, options) {
    var html = '<div class="d-flex justify-content-between align-items-start mb-1">' +
               '<div><strong>' + escapeHtml(taxonName) + '</strong></div>' +
               '<button type="button" class="close genomeSpreadClose" aria-label="Close">&times;</button></div>';
    if (options && options.showCoverage === false) {
      if (extraHtml) {
        return html + '<div class="taxonPanelSections">' + extraHtml + '</div>';
      }
      return html + '<div class="small text-gray-600">' + escapeHtml(message || 'Nothing to show for this taxon.') + '</div>';
    }
    html += '<div class="taxonPanelSections"><div class="taxonPanelSection genomeSpreadSection">';
    html += '<div class="taxonPanelHeading">Genome coverage</div>';
    if (!entry) {
      html += '<div class="small text-gray-600">' + escapeHtml(message || 'No coverage data for this taxon.') + '</div>';
      html += '</div>' + (extraHtml || '') + '</div>';
      if (extraHtml) {
        html += '<div class="genomeSpreadDisclaimer">' + escapeHtml(DISCLAIMER) + '</div>';
      }
      return html;
    }
    var category = spreadCategory(entry);
    html += '<div class="genomeSpreadStripWrap">' + stripSvg(entry, 400, 48) + '</div>';
    html += '<div class="small">';
    if (typeof entry.spreadRatio === 'number') {
      html += '<span class="badge genomeSpreadBadge genomeSpread-' + category + '">' + entry.spreadRatio.toFixed(2) +
              '</span> ' + escapeHtml(categoryText[category]) + '<br/>';
    } else {
      html += escapeHtml(categoryText[category === 'uninformative' ? 'uninformative' : 'insufficient']) + '<br/>';
    }
    html += formatNumber(entry.binsOccupied) + ' of ' + formatNumber(entry.bins) + ' bins with reads (' +
            Number(entry.binsExpected).toFixed(1) + ' expected if spread at random)<br/>';
    html += formatNumber(entry.reads) + ' reads on ' + escapeHtml(entry.genome) + ' (' +
            escapeHtml(groupingText(entry.grouping, entry.organelle)) + ', ' + formatLength(entry.refLength);
    if (entry.nContigs > 1) {
      html += ', reads on ' + formatNumber(entry.contigsHit) + ' of ' + formatNumber(entry.nContigs) + ' ' +
              sequenceWord(entry, entry.nContigs);
    }
    html += ')';
    html += readsPerSequenceHtml(entry);
    if (entry.otherGenomes && entry.otherGenomes.length) {
      html += '<br/>Other genomes hit: ' + entry.otherGenomes.map(function(g) {
        return escapeHtml(g.genome) + (organelleShort[g.organelle] ? ' [' + organelleShort[g.organelle] + ']' : '') +
               ' (' + formatNumber(g.reads) + ')';
      }).join(', ');
      if (entry.nGenomes - 1 > entry.otherGenomes.length) {
        html += ' and ' + formatNumber(entry.nGenomes - 1 - entry.otherGenomes.length) + ' more';
      }
    }
    html += '</div>';
    html += '</div>' + (extraHtml || '') + '</div>';
    html += '<div class="genomeSpreadDisclaimer">' + escapeHtml(DISCLAIMER) + '</div>';
    return html;
  }

  var api = {
    spreadCategory: spreadCategory,
    spreadTooltip: spreadTooltip,
    spreadCellHtml: spreadCellHtml,
    spreadSortValue: spreadSortValue,
    stripColumns: stripColumns,
    stripSvg: stripSvg,
    panelHtml: panelHtml,
    DISCLAIMER: DISCLAIMER
  };

  root.genomeSpread = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
