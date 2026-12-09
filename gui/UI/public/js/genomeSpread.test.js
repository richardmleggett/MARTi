const assert = require('node:assert/strict');
const test = require('node:test');
const gs = require('./genomeSpread');

const entry = {
  name: 'Escherichia coli', genome: 'GCF_000005845.2', grouping: 'assembly', refLength: 4741652,
  nContigs: 2, contigsHit: 1, reads: 57, bins: 1000, binsOccupied: 52, binsExpected: 55.5,
  spreadRatio: 0.94, nGenomes: 3,
  contigs: [
    { id: 'NC_000913.3', startBin: 0, length: 4641652, reads: 57, largest: true },
    { id: 'NC_PLASMID.1', startBin: 979, length: 100000, reads: 0, largest: false }
  ],
  counts: [[0, 2], [1, 1], [500, 4], [999, 1]],
  otherGenomes: [{ genome: 'GCF_2', reads: 3 }]
};

test('categorises spread ratios', () => {
  assert.equal(gs.spreadCategory(null), 'none');
  assert.equal(gs.spreadCategory({ reads: 3 }), 'insufficient');
  assert.equal(gs.spreadCategory({ spreadRatio: 0.94 }), 'good');
  assert.equal(gs.spreadCategory({ spreadRatio: 0.6 }), 'moderate');
  assert.equal(gs.spreadCategory({ spreadRatio: 0.2 }), 'poor');
});

test('table cell shows the ratio, or the read count when too few reads', () => {
  assert.match(gs.spreadCellHtml(entry), /genomeSpread-good[^>]*>0\.94</);
  assert.match(gs.spreadCellHtml({ reads: 4, binsOccupied: 4, bins: 1000, binsExpected: 4, genome: 'x', refLength: 1 }), />n=4</);
  assert.match(gs.spreadCellHtml(null), /genomeSpreadNone/);
  assert.equal(gs.spreadSortValue(null), -2);
  assert.equal(gs.spreadSortValue({ reads: 2 }), -1);
  assert.equal(gs.spreadSortValue(entry), 0.94);
});

test('tooltip mentions contigs and other genomes', () => {
  const t = gs.spreadTooltip(entry);
  assert.match(t, /52 of 1,000 bins/);
  assert.match(t, /Reads on 1 of 2 contigs/);
  assert.match(t, /2 other genomes also hit/);
});

test('merges bins into pixel columns', () => {
  const cols = gs.stripColumns(entry, 100);
  assert.equal(cols.length, 100);
  assert.equal(cols[0], 3);       // bins 0 and 1
  assert.equal(cols[50], 4);      // bin 500
  assert.equal(cols[99], 1);      // bin 999
  assert.equal(cols.reduce((a, b) => a + b, 0), 8);
  // Fewer bins than pixels: one column per bin
  assert.equal(gs.stripColumns({ bins: 150, counts: [[149, 2]] }, 400).length, 150);
});

test('strip and panel render without unescaped names', () => {
  const svg = gs.stripSvg(entry, 400, 48);
  assert.match(svg, /^<svg/);
  assert.match(svg, /genomeSpreadStripBoundary/);
  assert.match(svg, /genomeSpreadStripLargest/);
  const panel = gs.panelHtml('<b>Bad</b> name', entry);
  assert.match(panel, /&lt;b&gt;Bad&lt;\/b&gt; name/);
  assert.match(panel, /Other genomes hit: GCF_2 \(3\) and 1 more/);
  assert.match(gs.panelHtml('X', null, 'No data here'), /No data here/);
});

test('organelle and uninformative results are labelled', () => {
  const mt = { ...entry, genome: 'GCF_1:MT', organelle: 'mitochondrion', nContigs: 1, nGenomes: 1, refLength: 16569 };
  assert.match(gs.spreadCellHtml(mt), /genomeSpreadOrganelle[^>]*>MT</);
  assert.match(gs.spreadTooltip(mt), /mitochondrial genome only/);
  assert.match(gs.panelHtml('Homo sapiens', mt), /mitochondrial genome only/);
  const unin = { ...mt, informative: false, spreadRatio: undefined };
  assert.equal(gs.spreadCategory(unin), 'uninformative');
  assert.match(gs.spreadCellHtml(unin), />n\/a</);
  assert.equal(gs.spreadSortValue(unin), -1);
  assert.match(gs.panelHtml('Homo sapiens', unin), /can&#39;t be judged/);
  const withOther = { ...entry, otherGenomes: [{ genome: 'GCF_2:MT', reads: 30, organelle: 'mitochondrion' }] };
  assert.match(gs.panelHtml('X', withOther), /GCF_2:MT \[MT\] \(30\)/);
});

test('strip y-axis is labelled with the most reads in one column, and 0', () => {
  // 1000 bins drawn in 400 - gutter columns: bins 0 and 1 share a column (3 reads)
  const svg = gs.stripSvg(entry, 400, 48);
  assert.match(svg, /genomeSpreadStripYMax">4</);         // bin 500 has 4 reads, the most in one column
  assert.match(svg, />0<\/text>/);
  assert.match(svg, />reads<\/text>/);
  assert.match(svg, /Most reads in one column: 4 \(each column is [\d.]+ bins\)/);
  // Few bins: one column per bin, no "each column" note
  const small = gs.stripSvg({ bins: 50, refLength: 5000, counts: [[3, 120]], contigs: [] }, 400, 48);
  assert.match(small, /genomeSpreadStripYMax">120</);
  assert.doesNotMatch(small, /each column/);
});

test('coverage panel ends with the development disclaimer', () => {
  const panel = gs.panelHtml('Escherichia coli', entry);
  assert.match(panel, /genomeSpreadDisclaimer">Genome coverage is a development feature and results should be approached with caution\.<\/div>$/);
});
