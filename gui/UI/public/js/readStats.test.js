const test = require('node:test');
const assert = require('node:assert/strict');
const rs = require('./readStats.js');

const sample = { reads: 5000, meanLength: 4200.4, meanQ: 14.2, meanIdentity: 96.8, meanQueryCoverage: 92.0 };

test('formats values for each field', () => {
  assert.equal(rs.formatValue('meanLength', 12345.6), '12,346');
  assert.equal(rs.formatValue('meanQ', 13.456), '13.5');
  assert.equal(rs.formatValue('meanIdentity', 96.04), '96.0');
  assert.equal(rs.formatValue('meanIdentity', undefined), '-');
});

test('judges identity and coverage against the sample', () => {
  assert.equal(rs.category({ reads: 50, meanIdentity: 96.0 }, sample, 'meanIdentity'), 'normal');
  assert.equal(rs.category({ reads: 50, meanIdentity: 94.0 }, sample, 'meanIdentity'), 'moderate');
  assert.equal(rs.category({ reads: 50, meanIdentity: 88.0 }, sample, 'meanIdentity'), 'poor');
  assert.equal(rs.category({ reads: 50, meanQueryCoverage: 75 }, sample, 'meanQueryCoverage'), 'moderate');
  assert.equal(rs.category({ reads: 50, meanQueryCoverage: 60 }, sample, 'meanQueryCoverage'), 'poor');
  assert.equal(rs.category({ reads: 3, meanIdentity: 80 }, sample, 'meanIdentity'), 'insufficient');
  assert.equal(rs.category({ reads: 50, meanIdentity: 80 }, null, 'meanIdentity'), 'insufficient');
  assert.equal(rs.category({ reads: 3, meanQ: 9 }, sample, 'meanQ'), 'normal');
  assert.equal(rs.category({ reads: 50 }, sample, 'meanQ'), 'none');
});

test('cell has the tint and a tooltip comparing with the sample', () => {
  const cell = rs.cellHtml({ reads: 40, meanIdentity: 88.0 }, sample, 'meanIdentity');
  assert.match(cell, /readStats-poor/);
  assert.match(cell, />88\.0</);
  assert.match(cell, /Sample: 96\.8% \(8\.8 points lower\)/);
  assert.match(rs.cellHtml(null, sample, 'meanQ'), /readStatsNone/);
  assert.match(rs.cellHtml({ reads: 2, meanIdentity: 80 }, sample, 'meanIdentity'), /Too few reads to judge/);
  assert.equal(rs.sortValue(null, 'meanQ'), -1);
  assert.equal(rs.sortValue({ meanQ: 12 }, 'meanQ'), 12);
});

test('histogram draws a bar per non-empty bin and marks the sample mean', () => {
  const counts = new Array(30).fill(0);
  counts[25] = 8; counts[18] = 3;
  const svg = rs.histogramSvg({ min: 70, binWidth: 1, below: 0, counts }, 96.8, 320, 70);
  assert.equal((svg.match(/readStatsHistBar/g) || []).length, 2);
  assert.match(svg, /95–96%: 8 reads/);
  assert.match(svg, /readStatsHistSample/);
  assert.match(svg, /Sample mean 96\.8%/);
  assert.equal(rs.histogramSvg(null, 90, 320, 70), '');
});

test('panel block lists taxon and sample values and the histogram', () => {
  const counts = new Array(30).fill(0); counts[20] = 12;
  const block = rs.blockHtml({ reads: 12, meanLength: 3000, meanQ: 12.1, meanIdentity: 90.5, meanQueryCoverage: 70,
                               identityHistogram: { min: 70, binWidth: 1, below: 2, counts } }, sample);
  assert.match(block, /Best-hit identity<\/td><td><span class="readStatsValue readStats-poor"[^>]*>90\.5%<\/span><\/td><td>96\.8%/);
  assert.match(block, /Mean read length<\/td><td><span[^>]*>3,000 bp/);
  assert.match(block, /Q12\.1/);
  assert.match(block, /12 at or below this taxon/);
  assert.match(block, /2 below 70% not shown/);
  assert.match(block, /<svg class="readStatsHistogram"/);
  assert.match(rs.blockHtml(null, sample), /No read statistics/);
});

test('panel block leaves out values the classifier can\'t give', () => {
  const block = rs.blockHtml({ reads: 20, meanLength: 2000, meanQ: 12 }, { reads: 100, meanLength: 3000, meanQ: 14 });
  assert.match(block, /Mean read length/);
  assert.match(block, /Mean read quality/);
  assert.doesNotMatch(block, /Best-hit/);
  assert.doesNotMatch(block, /readStatsHistogram/);
});
