/*
 * MARTi Easter egg: "Pore Caller".
 * Type "gattaca" into the search box on the Samples page and press Enter to
 * play. It only launches when no samples match, so real searches come first.
 *
 * A single strand of DNA translocates through a nanopore. Call each base
 * (A, C, G or T) while it sits in the pore's sensing region. Translocation
 * speeds up over time. Longer, more accurate reads are classified to deeper
 * taxonomic ranks, just as in a real metagenomic analysis.
 *
 * Self-contained: no dependencies, no network, nothing outside this file
 * except the trigger hook in samples.js.
 */
(function() {
  'use strict';

  var TRIGGER = 'gattaca';
  var BASES = ['A', 'C', 'G', 'T'];
  var BASE_COLOURS = { A: '#3cb371', C: '#3b82f6', G: '#f5a623', T: '#e5484d' };
  var MAX_ERRORS = 3;
  var BEST_KEY = 'marti.poreCaller.best';

  // Correctly called bases needed to reach each rank (index matches lineage).
  var RANK_THRESHOLDS = [10, 25, 50, 90, 150, 230, 340];
  var RANKS = ['domain', 'phylum', 'class', 'order', 'family', 'genus', 'species'];
  var ORGANISMS = [
    ['Bacteria', 'Pseudomonadota', 'Gammaproteobacteria', 'Enterobacterales', 'Enterobacteriaceae', 'Escherichia', 'Escherichia coli'],
    ['Bacteria', 'Pseudomonadota', 'Gammaproteobacteria', 'Enterobacterales', 'Enterobacteriaceae', 'Salmonella', 'Salmonella enterica'],
    ['Bacteria', 'Pseudomonadota', 'Gammaproteobacteria', 'Pseudomonadales', 'Pseudomonadaceae', 'Pseudomonas', 'Pseudomonas aeruginosa'],
    ['Bacteria', 'Bacillota', 'Bacilli', 'Bacillales', 'Bacillaceae', 'Bacillus', 'Bacillus subtilis'],
    ['Bacteria', 'Actinomycetota', 'Actinomycetes', 'Bifidobacteriales', 'Bifidobacteriaceae', 'Bifidobacterium', 'Bifidobacterium longum'],
    ['Eukaryota', 'Ascomycota', 'Saccharomycetes', 'Saccharomycetales', 'Saccharomycetaceae', 'Saccharomyces', 'Saccharomyces cerevisiae']
  ];

  // Sensing window, in bases relative to the pore centre (negative = above).
  var ZONE_EARLY = -0.75;
  var ZONE_LATE = 0.5;
  var PERFECT = 0.2;

  var overlay, canvas, ctx, buttonRow, dpr = 1;
  var W = 0, H = 0;
  var state = null;
  var rafId = null;
  var lastTime = 0;
  var kmerLevels = buildKmerLevels();

  function buildKmerLevels() {
    // Deterministic pseudo current level for every 3-mer, like a toy pore model.
    var levels = {};
    var seed = 7;
    BASES.forEach(function(a) { BASES.forEach(function(b) { BASES.forEach(function(c) {
      seed = (seed * 9301 + 49297) % 233280;
      levels[a + b + c] = 0.18 + 0.7 * (seed / 233280);
    }); }); });
    return levels;
  }

  function gaussian() {
    var u = 1 - Math.random(), v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  function readBest() {
    try { return JSON.parse(localStorage.getItem(BEST_KEY)) || null; } catch (e) { return null; }
  }

  function writeBest(best) {
    try { localStorage.setItem(BEST_KEY, JSON.stringify(best)); } catch (e) { /* ignore */ }
  }

  function newState() {
    return {
      phase: 'intro',            // intro | playing | over
      seq: [],
      calls: [],                 // per base: { letter, ok }
      pos: -6,                   // bases that have passed the pore centre (float)
      next: 0,                   // next base index to call
      speed: 1,                  // bases per second
      score: 0,
      correct: 0,
      streak: 0,
      bestStreak: 0,
      errors: { del: 0, sub: 0, ins: 0 },
      freeze: 0,                 // seconds left in a pore-unblock pause
      flash: null,               // { text, colour, t }
      shake: 0,
      organism: ORGANISMS[Math.floor(Math.random() * ORGANISMS.length)],
      rank: -1,
      squiggle: [],
      squiggleIndex: -7,
      paused: false,
      elapsed: 0
    };
  }

  function baseAt(i) {
    while (state.seq.length <= i) {
      state.seq.push(BASES[Math.floor(Math.random() * 4)]);
    }
    return i < 0 ? null : state.seq[i];
  }

  function totalErrors() {
    return state.errors.del + state.errors.sub + state.errors.ins;
  }

  function multiplier() {
    if (state.streak >= 60) return 4;
    if (state.streak >= 30) return 3;
    if (state.streak >= 12) return 2;
    return 1;
  }

  function qScore() {
    var errs = totalErrors();
    var total = state.correct + errs;
    if (!total) return 0;
    if (!errs) return Math.min(40, Math.round(10 * Math.log10(total + 1)));
    return Math.max(0, Math.round(-10 * Math.log10(errs / total)));
  }

  function classificationText() {
    if (state.rank < 0) return 'Unclassified';
    return state.organism[state.rank];
  }

  function flash(text, colour) {
    state.flash = { text: text, colour: colour, t: 0.9 };
  }

  function registerError(kind) {
    state.errors[kind] += 1;
    state.streak = 0;
    state.shake = 0.25;
    var label = kind === 'del' ? 'Missed: deletion!' : kind === 'sub' ? 'Wrong base: substitution!' : 'Nothing in the pore: insertion!';
    if (totalErrors() >= MAX_ERRORS) {
      flash(label, '#e5484d');
      endGame();
      return;
    }
    flash(label + '  Unblocking pore\u2026', '#e5484d');
    state.freeze = 0.7;
  }

  function registerCorrect(offset) {
    state.correct += 1;
    state.streak += 1;
    state.bestStreak = Math.max(state.bestStreak, state.streak);
    var perfect = Math.abs(offset) <= PERFECT;
    state.score += 10 * multiplier() + (perfect ? 5 : 0);
    var nextRank = state.rank + 1;
    if (nextRank < RANKS.length && state.correct >= RANK_THRESHOLDS[nextRank]) {
      state.rank = nextRank;
      flash('Classified to ' + RANKS[nextRank] + ': ' + state.organism[nextRank], '#7dd3fc');
    } else if (state.streak === 12 || state.streak === 30 || state.streak === 60) {
      flash(multiplier() + '\u00d7 streak multiplier!', '#fbbf24');
    }
  }

  function callBase(letter) {
    if (!state) return;
    if (state.phase !== 'playing') {
      if (state.phase === 'intro') startPlaying();
      return;
    }
    if (state.paused || state.freeze > 0) return;
    var offset = state.pos - state.next;
    if (offset < ZONE_EARLY) {
      registerError('ins');
      return;
    }
    var truth = baseAt(state.next);
    var ok = truth === letter;
    state.calls[state.next] = { letter: letter, ok: ok };
    state.next += 1;
    if (ok) registerCorrect(offset);
    else registerError('sub');
  }

  function startPlaying() {
    state.phase = 'playing';
    lastTime = performance.now();
  }

  function endGame() {
    state.phase = 'over';
    var best = readBest();
    var result = { score: state.score, bases: state.correct, q: qScore(), rank: state.rank,
      taxon: classificationText() };
    state.newBest = state.score > 0 && (!best || state.score > best.score);
    if (state.newBest) writeBest(result);
    state.best = state.newBest ? result : (best || result);
    showGameOverButtons();
  }

  function shareText() {
    var rankPart = state.rank < 0
      ? 'my read stayed unclassified'
      : 'my read was classified to ' + RANKS[state.rank] + ' level as ' + classificationText();
    return 'I basecalled ' + state.correct + ' bases at Q' + qScore() + ' (score ' + state.score +
      ') in Pore Caller, the hidden nanopore game in MARTi, and ' + rankPart +
      '. Can you beat it? \ud83e\uddec #MARTi #nanopore #metagenomics';
  }

  // ---------- update ----------

  function update(dt) {
    if (state.flash) {
      state.flash.t -= dt;
      if (state.flash.t <= 0) state.flash = null;
    }
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt);
    if (state.phase === 'intro') {
      // Gentle idle drift so the intro screen is alive.
      state.pos += dt * 0.6;
      if (state.pos > -1) state.pos = -6;
      advanceSquiggle();
      return;
    }
    if (state.phase !== 'playing' || state.paused) return;
    if (state.freeze > 0) {
      state.freeze = Math.max(0, state.freeze - dt);
      return;
    }
    state.elapsed += dt;
    state.speed = 1 + 6.5 * (1 - Math.exp(-state.next / 250));
    state.pos += state.speed * dt;
    advanceSquiggle();
    if (state.pos - state.next > ZONE_LATE) {
      state.calls[state.next] = { letter: null, ok: false };
      state.next += 1;
      registerError('del');
    }
  }

  function advanceSquiggle() {
    // Emit dwell samples for every base that crosses the pore centre.
    while (state.squiggleIndex < Math.floor(state.pos)) {
      state.squiggleIndex += 1;
      var i = state.squiggleIndex;
      var kmer = (baseAt(i - 1) || 'A') + (baseAt(i) || 'C') + (baseAt(i + 1) || 'G');
      var level = kmerLevels[kmer];
      var dwell = 5 + Math.floor(Math.random() * 6);
      for (var s = 0; s < dwell; s++) state.squiggle.push(level + gaussian() * 0.035);
      if (state.squiggle.length > 600) state.squiggle.splice(0, state.squiggle.length - 600);
    }
  }

  // ---------- drawing ----------

  function layout() {
    var narrow = W < 640;
    var strandW = narrow ? W : W * 0.56;
    return {
      narrow: narrow,
      strandX: strandW / 2,
      poreY: H * 0.62,
      spacing: Math.max(34, Math.min(46, H / 13)),
      panelX: narrow ? 12 : strandW + 10,
      panelW: narrow ? W - 24 : W - strandW - 22
    };
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawMembrane(L) {
    var y = L.poreY, half = 26, gap = 34, stripeEnd = L.narrow ? W : L.panelX - 10;
    var grad = ctx.createLinearGradient(0, y - half, 0, y + half);
    grad.addColorStop(0, 'rgba(250, 204, 21, 0.10)');
    grad.addColorStop(0.5, 'rgba(250, 204, 21, 0.04)');
    grad.addColorStop(1, 'rgba(250, 204, 21, 0.10)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, y - half, stripeEnd, half * 2);
    for (var x = 8; x < stripeEnd; x += 13) {
      if (Math.abs(x - L.strandX) < gap + 14) continue;
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.25)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x - 2, y - half + 6); ctx.lineTo(x - 2, y - 3);
      ctx.moveTo(x + 2, y - half + 6); ctx.lineTo(x + 2, y - 3);
      ctx.moveTo(x - 2, y + half - 6); ctx.lineTo(x - 2, y + 3);
      ctx.moveTo(x + 2, y + half - 6); ctx.lineTo(x + 2, y + 3);
      ctx.stroke();
      ctx.fillStyle = 'rgba(250, 204, 21, 0.55)';
      ctx.beginPath(); ctx.arc(x, y - half + 5, 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x, y + half - 5, 4.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.font = '600 12px Nunito, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.textAlign = 'left';
    ctx.fillText('cis  \u2212', 10, y - half - 10);
    ctx.fillText('trans  +', 10, y + half + 20);
  }

  function drawPore(L, blocked) {
    var x = L.strandX, y = L.poreY;
    var colour = blocked ? 'rgba(229, 72, 77, 0.85)' : 'rgba(139, 92, 246, 0.85)';
    var edge = blocked ? '#fca5a5' : '#c4b5fd';
    [-1, 1].forEach(function(side) {
      ctx.beginPath();
      ctx.moveTo(x + side * 21, y - 46);
      ctx.quadraticCurveTo(x + side * 62, y - 40, x + side * 52, y - 6);
      ctx.quadraticCurveTo(x + side * 48, y + 22, x + side * 30, y + 34);
      ctx.lineTo(x + side * 13, y + 34);
      ctx.quadraticCurveTo(x + side * 11, y + 8, x + side * 8, y - 2);
      ctx.quadraticCurveTo(x + side * 16, y - 20, x + side * 21, y - 46);
      ctx.closePath();
      ctx.fillStyle = colour;
      ctx.fill();
      ctx.strokeStyle = edge;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    });
    // Sensing region marker.
    var top = y + ZONE_EARLY * L.spacing, bottom = y + ZONE_LATE * L.spacing;
    ctx.strokeStyle = blocked ? 'rgba(252,165,165,0.6)' : 'rgba(125, 211, 252, 0.55)';
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x - 70, top); ctx.lineTo(x - 56, top);
    ctx.moveTo(x + 56, top); ctx.lineTo(x + 70, top);
    ctx.moveTo(x - 70, bottom); ctx.lineTo(x - 56, bottom);
    ctx.moveTo(x + 56, bottom); ctx.lineTo(x + 70, bottom);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  function drawStrand(L) {
    var x = L.strandX, S = L.spacing;
    var first = Math.floor(state.pos - (L.poreY + 30) / S);
    var last = Math.ceil(state.pos + (H - L.poreY + 30) / S);
    // Backbone.
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    var startY = L.poreY - (Math.max(first, 0) - state.pos) * S;
    ctx.moveTo(x, Math.min(startY, L.poreY + (state.pos) * S));
    ctx.lineTo(x, H + 10);
    ctx.stroke();
    // Motor protein sitting on top of the pore.
    ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.beginPath(); ctx.ellipse(x, L.poreY - 58, 26, 14, 0, 0, Math.PI * 2); ctx.fill();

    for (var i = Math.max(first, 0); i <= last; i++) {
      var y = L.poreY - (i - state.pos) * S;
      if (y < -30 || y > H + 30) continue;
      var letter = baseAt(i);
      var call = state.calls[i];
      var offset = state.pos - i;
      var isTarget = state.phase === 'playing' && i === state.next;
      var inZone = offset >= ZONE_EARLY && offset <= ZONE_LATE;
      var r = 15;
      ctx.save();
      if (call) ctx.globalAlpha = 0.5;
      else if (i > state.next && offset < ZONE_EARLY - 3) ctx.globalAlpha = 0.95;
      ctx.fillStyle = BASE_COLOURS[letter];
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      if (isTarget) {
        ctx.globalAlpha = 1;
        ctx.strokeStyle = inZone ? '#ffffff' : 'rgba(255,255,255,0.45)';
        ctx.lineWidth = inZone ? 3 : 1.5;
        ctx.beginPath(); ctx.arc(x, y, r + 4, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.globalAlpha = call ? 0.75 : 1;
      ctx.fillStyle = '#0b1020';
      ctx.font = '800 16px Nunito, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(letter, x, y + 1);
      if (call) {
        ctx.globalAlpha = 1;
        ctx.font = '700 13px Nunito, sans-serif';
        ctx.textAlign = 'left';
        if (call.ok) {
          ctx.fillStyle = '#4ade80';
          ctx.fillText('\u2713', x + r + 8, y + 1);
        } else {
          ctx.fillStyle = '#f87171';
          ctx.fillText(call.letter ? '\u2717 called ' + call.letter : '\u2717 missed', x + r + 8, y + 1);
        }
      }
      ctx.restore();
    }
  }

  function drawSquiggle(L, top, height) {
    var x0 = L.panelX, w = L.panelW;
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    roundRect(x0, top, w, height, 8);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.font = '600 11px Nunito, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('IONIC CURRENT (pA)', x0 + 10, top + 16);
    var data = state.squiggle;
    var n = Math.min(data.length, Math.floor(w - 20));
    if (n < 2) return;
    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    for (var k = 0; k < n; k++) {
      var v = data[data.length - n + k];
      var px = x0 + 10 + k * ((w - 20) / n);
      var py = top + height - 8 - v * (height - 30);
      if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  function drawHud(L) {
    var x0 = L.panelX, w = L.panelW, y = 24;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 22px Nunito, sans-serif';
    if (!L.narrow) {
      ctx.fillText('Pore Caller', x0, y + 6);
      y += 34;
    }
    var stats = [
      ['Score', String(state.score)],
      ['Bases', String(state.correct)],
      ['Read quality', 'Q' + qScore()],
      ['Speed', state.speed.toFixed(1) + ' b/s'],
      ['Streak', state.streak + (multiplier() > 1 ? '  \u00d7' + multiplier() : '')],
      ['Active pores', null]
    ];
    var perRow = L.narrow ? 6 : 3;
    var colW = w / perRow;
    var errs = totalErrors();
    stats.forEach(function(s, i) {
      var cx = x0 + (i % perRow) * colW;
      var cy = y + Math.floor(i / perRow) * 46;
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.font = '600 11px Nunito, sans-serif';
      ctx.fillText(s[0].toUpperCase(), cx, cy);
      if (s[1] === null) {
        for (var p = 0; p < MAX_ERRORS; p++) {
          ctx.fillStyle = p < MAX_ERRORS - errs ? '#8b5cf6' : 'rgba(229,72,77,0.5)';
          ctx.beginPath(); ctx.arc(cx + 7 + p * 20, cy + 14, 7, 0, Math.PI * 2); ctx.fill();
        }
        return;
      }
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 18px Nunito, sans-serif';
      ctx.fillText(s[1], cx, cy + 20);
    });
    var livesY = y + Math.ceil(stats.length / perRow) * 46 + 14;
    if (L.narrow) return;

    // Classification ladder.
    var cy2 = livesY + 4;
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.font = '600 11px Nunito, sans-serif';
    ctx.fillText('READ CLASSIFICATION', x0, cy2);
    RANKS.forEach(function(rank, i) {
      var ry = cy2 + 20 + i * 19;
      var reached = i <= state.rank;
      ctx.fillStyle = reached ? 'rgba(125,211,252,0.9)' : 'rgba(255,255,255,0.25)';
      ctx.font = '600 12px Nunito, sans-serif';
      ctx.fillText(rank, x0, ry);
      ctx.font = (reached ? 'italic ' : '') + '700 12px Nunito, sans-serif';
      ctx.fillStyle = reached ? '#ffffff' : 'rgba(255,255,255,0.25)';
      ctx.fillText(reached ? state.organism[i] : RANK_THRESHOLDS[i] + ' bases', x0 + 62, ry);
    });
    var sqTop = cy2 + 20 + RANKS.length * 19;
    drawSquiggle(L, sqTop, Math.max(70, H - sqTop - 70));

    // Called read, FASTQ-ish.
    var readY = H - 46;
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.font = '600 11px Nunito, sans-serif';
    ctx.fillText('BASECALLED READ', x0, readY);
    ctx.font = '600 13px Menlo, Consolas, monospace';
    var maxChars = Math.floor(w / 8.2);
    var from = Math.max(0, state.next - maxChars);
    var cx3 = x0;
    for (var b = from; b < state.next; b++) {
      var c = state.calls[b];
      var ch = !c || !c.letter ? '-' : c.letter;
      ctx.fillStyle = c && c.ok ? BASE_COLOURS[ch] : '#f87171';
      ctx.fillText(ch, cx3, readY + 20);
      cx3 += 8.2;
    }
  }

  function drawCentredText(lines, y) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    lines.forEach(function(l) {
      ctx.font = l.font;
      ctx.fillStyle = l.colour || '#ffffff';
      ctx.fillText(l.text, W / 2, y);
      y += l.gap || 26;
    });
  }

  function drawIntro() {
    ctx.fillStyle = 'rgba(7, 10, 22, 0.78)';
    ctx.fillRect(0, 0, W, H);
    var best = readBest();
    var lines = [
      { text: 'Pore Caller', font: '800 40px Nunito, sans-serif', gap: 44 },
      { text: 'A strand of DNA is about to translocate through your nanopore.', font: '600 16px Nunito, sans-serif', colour: '#cbd5e1' },
      { text: 'Call each base with A, C, G or T while it sits in the pore (between the dashed marks).', font: '600 16px Nunito, sans-serif', colour: '#cbd5e1' },
      { text: 'Miss a base, call the wrong one or call when the pore is empty and a pore gets blocked.', font: '600 16px Nunito, sans-serif', colour: '#cbd5e1' },
      { text: 'Lose all ' + MAX_ERRORS + ' pores and your run is over. The strand speeds up as you go.', font: '600 16px Nunito, sans-serif', colour: '#cbd5e1', gap: 36 },
      { text: 'Call enough bases and your read will be classified, from domain down to species.', font: '700 16px Nunito, sans-serif', colour: '#7dd3fc', gap: 48 },
      { text: 'Press Space or tap a base to start', font: '800 20px Nunito, sans-serif', colour: '#fbbf24', gap: 34 }
    ];
    if (best) lines.push({ text: 'Your best: ' + best.score + ' points, ' + best.bases + ' bases at Q' + best.q + ' (' + best.taxon + ')', font: '600 14px Nunito, sans-serif', colour: '#94a3b8' });
    drawCentredText(lines, Math.max(70, H / 2 - 170));
  }

  function drawGameOver() {
    ctx.fillStyle = 'rgba(7, 10, 22, 0.86)';
    ctx.fillRect(0, 0, W, H);
    var e = state.errors;
    var lines = [
      { text: 'Run complete', font: '800 36px Nunito, sans-serif', gap: 66 },
      { text: String(state.score), font: '800 56px Nunito, sans-serif', colour: '#fbbf24', gap: 34 },
      { text: state.newBest ? 'New personal best!' : 'Best: ' + state.best.score, font: '700 15px Nunito, sans-serif', colour: state.newBest ? '#4ade80' : '#94a3b8', gap: 40 },
      { text: state.correct + ' bases called at Q' + qScore() + '  \u00b7  longest streak ' + state.bestStreak, font: '600 17px Nunito, sans-serif', colour: '#e2e8f0', gap: 26 },
      { text: e.sub + ' substitutions \u00b7 ' + e.del + ' deletions \u00b7 ' + e.ins + ' insertions', font: '600 14px Nunito, sans-serif', colour: '#94a3b8', gap: 40 },
      { text: state.rank < 0 ? 'Read too short to classify' : 'Classified to ' + RANKS[state.rank] + ': ' + classificationText(),
        font: (state.rank >= 5 ? 'italic ' : '') + '800 20px Nunito, sans-serif', colour: '#7dd3fc', gap: 26 },
      { text: state.rank < RANKS.length - 1
          ? (RANK_THRESHOLDS[state.rank + 1] - state.correct) + ' more correct bases would have reached ' + RANKS[state.rank + 1] + ' level.'
          : 'Species-level call. Longer reads really do classify better!',
        font: '600 14px Nunito, sans-serif', colour: '#94a3b8', gap: 26 },
      { text: 'Real nanopores translocate around 400 bases per second. You managed ' + state.speed.toFixed(1) + '.', font: '600 13px Nunito, sans-serif', colour: '#64748b' }
    ];
    drawCentredText(lines, Math.max(60, H / 2 - 190));
  }

  function draw() {
    var L = layout();
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0b1020';
    ctx.fillRect(0, 0, W, H);
    if (state.shake > 0) ctx.translate((Math.random() - 0.5) * 10 * state.shake * 4, 0);
    drawStrand(L);
    drawMembrane(L);
    drawPore(L, state.freeze > 0 || state.phase === 'over');
    drawHud(L);
    if (state.flash && state.phase === 'playing') {
      ctx.globalAlpha = Math.min(1, state.flash.t * 2);
      ctx.fillStyle = state.flash.colour;
      ctx.font = '800 17px Nunito, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(state.flash.text, L.strandX, 34);
      ctx.globalAlpha = 1;
    }
    if (state.paused && state.phase === 'playing') {
      ctx.fillStyle = 'rgba(7,10,22,0.7)';
      ctx.fillRect(0, 0, W, H);
      drawCentredText([{ text: 'Paused', font: '800 32px Nunito, sans-serif', gap: 34 },
        { text: 'Press Space to resume', font: '600 16px Nunito, sans-serif', colour: '#cbd5e1' }], H / 2 - 20);
    }
    if (state.phase === 'intro') drawIntro();
    if (state.phase === 'over') drawGameOver();
    ctx.restore();
  }

  function frame(now) {
    var dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    update(dt);
    draw();
    rafId = requestAnimationFrame(frame);
  }

  // ---------- DOM ----------

  function injectStyles() {
    if (document.getElementById('poreGameStyles')) return;
    var css =
      '#poreGameOverlay{position:fixed;inset:0;z-index:20000;background:rgba(3,6,15,.82);display:flex;align-items:center;justify-content:center;font-family:Nunito,sans-serif}' +
      '#poreGameOverlay .pg-frame{position:relative;width:min(960px,96vw);background:#0b1020;border-radius:14px;box-shadow:0 20px 60px rgba(0,0,0,.6);overflow:hidden;border:1px solid rgba(255,255,255,.08)}' +
      '#poreGameOverlay canvas{display:block;width:100%;touch-action:manipulation}' +
      '#poreGameOverlay .pg-close{position:absolute;top:8px;right:10px;background:none;border:0;color:#94a3b8;font-size:26px;line-height:1;cursor:pointer;z-index:2}' +
      '#poreGameOverlay .pg-close:hover{color:#fff}' +
      '#poreGameOverlay .pg-buttons{display:flex;gap:8px;padding:10px;justify-content:center;flex-wrap:wrap;background:#0b1020;border-top:1px solid rgba(255,255,255,.06)}' +
      '#poreGameOverlay .pg-base{flex:1;max-width:120px;height:54px;border:0;border-radius:10px;font-size:24px;font-weight:800;color:#0b1020;cursor:pointer;user-select:none}' +
      '#poreGameOverlay .pg-base:active{transform:translateY(1px);filter:brightness(1.2)}' +
      '#poreGameOverlay .pg-action{height:44px;padding:0 18px;border-radius:10px;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.06);color:#fff;font-weight:700;cursor:pointer}' +
      '#poreGameOverlay .pg-action:hover{background:rgba(255,255,255,.14)}' +
      '#poreGameOverlay .pg-action.primary{background:#fbbf24;color:#0b1020;border-color:#fbbf24}' +
      '#poreGameOverlay .pg-status{width:100%;text-align:center;color:#94a3b8;font-size:13px;min-height:18px}';
    var style = document.createElement('style');
    style.id = 'poreGameStyles';
    style.textContent = css;
    document.head.appendChild(style);
  }

  function makeButton(cls, text, onClick) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.textContent = text;
    b.addEventListener('click', onClick);
    return b;
  }

  function showBaseButtons() {
    buttonRow.innerHTML = '';
    BASES.forEach(function(letter) {
      var b = makeButton('pg-base', letter, function() {});
      b.style.background = BASE_COLOURS[letter];
      b.setAttribute('aria-label', 'Call base ' + letter);
      // pointerdown for low latency on touch screens.
      b.addEventListener('pointerdown', function(ev) { ev.preventDefault(); callBase(letter); });
      buttonRow.appendChild(b);
    });
  }

  function showGameOverButtons() {
    buttonRow.innerHTML = '';
    var status = document.createElement('div');
    status.className = 'pg-status';
    status.setAttribute('role', 'status');
    var text = shareText();
    buttonRow.appendChild(makeButton('pg-action primary', 'Play again (Space)', restart));
    buttonRow.appendChild(makeButton('pg-action', 'Copy score', function() {
      var done = function() { status.textContent = 'Copied to clipboard.'; };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, function() { fallbackCopy(text); done(); });
      } else { fallbackCopy(text); done(); }
    }));
    if (navigator.share) {
      buttonRow.appendChild(makeButton('pg-action', 'Share\u2026', function() {
        navigator.share({ text: text }).catch(function() {});
      }));
    }
    buttonRow.appendChild(makeButton('pg-action', 'Post on Bluesky', function() {
      window.open('https://bsky.app/intent/compose?text=' + encodeURIComponent(text), '_blank', 'noopener');
    }));
    buttonRow.appendChild(makeButton('pg-action', 'Post on X', function() {
      window.open('https://twitter.com/intent/tweet?text=' + encodeURIComponent(text), '_blank', 'noopener');
    }));
    buttonRow.appendChild(makeButton('pg-action', 'Post on LinkedIn', function() {
      window.open('https://www.linkedin.com/feed/?shareActive=true&text=' + encodeURIComponent(text), '_blank', 'noopener');
    }));
    buttonRow.appendChild(status);
  }

  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) { /* ignore */ }
    document.body.removeChild(ta);
  }

  function resize() {
    if (!canvas) return;
    var frameEl = canvas.parentNode;
    W = frameEl.clientWidth;
    H = Math.round(Math.min(620, Math.max(420, window.innerHeight * 0.96 - 90)));
    dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.height = H + 'px';
  }

  function onKey(ev) {
    if (!overlay) return;
    var key = ev.key;
    if (key === 'Escape') { close(); }
    else if (key === ' ' || key === 'Spacebar') {
      if (state.phase === 'intro') startPlaying();
      else if (state.phase === 'over') restart();
      else state.paused = !state.paused;
    } else if (/^[acgtACGT]$/.test(key) && !ev.repeat && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
      callBase(key.toUpperCase());
    } else if (key === 'Enter' && state.phase === 'over') {
      restart();
    } else {
      return;
    }
    ev.preventDefault();
    ev.stopPropagation();
  }

  function onBlur() {
    if (state && state.phase === 'playing') state.paused = true;
  }

  function restart() {
    var keepSquiggle = state ? state.squiggle : [];
    state = newState();
    state.squiggle = keepSquiggle;
    showBaseButtons();
    startPlaying();
  }

  function open() {
    if (overlay) return;
    injectStyles();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    overlay = document.createElement('div');
    overlay.id = 'poreGameOverlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Pore Caller game');
    var frameEl = document.createElement('div');
    frameEl.className = 'pg-frame';
    canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    ctx = canvas.getContext('2d');
    buttonRow = document.createElement('div');
    buttonRow.className = 'pg-buttons';
    var closeBtn = makeButton('pg-close', '\u00d7', close);
    closeBtn.setAttribute('aria-label', 'Close game');
    frameEl.appendChild(closeBtn);
    frameEl.appendChild(canvas);
    frameEl.appendChild(buttonRow);
    overlay.appendChild(frameEl);
    overlay.addEventListener('pointerdown', function(ev) {
      if (ev.target === overlay) close();
    });
    canvas.addEventListener('pointerdown', function() {
      if (state.phase === 'intro') startPlaying();
      else if (state.phase === 'playing' && state.paused) state.paused = false;
    });
    document.body.appendChild(overlay);
    state = newState();
    showBaseButtons();
    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('blur', onBlur);
    lastTime = performance.now();
    rafId = requestAnimationFrame(frame);
  }

  function close() {
    if (!overlay) return;
    cancelAnimationFrame(rafId);
    window.removeEventListener('resize', resize);
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('blur', onBlur);
    overlay.parentNode.removeChild(overlay);
    overlay = canvas = ctx = buttonRow = null;
    state = null;
  }

  window.martiPoreGame = {
    trigger: TRIGGER,
    open: open,
    close: close,
    // Returns true (and launches) when the search text is the secret word.
    checkTrigger: function(text) {
      if (String(text || '').trim().toLowerCase() !== TRIGGER) return false;
      open();
      return true;
    }
  };
})();
