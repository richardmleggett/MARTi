/*
 * MARTi Easter egg: "Metagenome Binner".
 * Type "binner" into the search box on the Samples page and press Enter to
 * play. It only launches when no samples match, so real searches come first.
 *
 * A match-3 game. The board is a mixed bag of reads from a metagenome. Swap
 * neighbouring reads to line up three or more from the same organism and they
 * are binned. Bin enough reads to close an organism's genome. Organisms appear
 * at different abundances, so rare genomes are harder to close, as they are in
 * a real sample. Host reads cannot be binned; they are removed (host depletion)
 * when reads next to them are binned.
 *
 *   match 4 -> long read: clears its whole row or column
 *   match 5, L or T shape -> reference genome: swap it with any read to bin every read of
 *              that organism on the board
 *
 * Self-contained: no dependencies, no network.
 */
(function() {
  'use strict';

  var TRIGGER = 'binner';
  var SIZE = 8;
  var START_MOVES = 25;
  var BONUS_MOVES = 3;
  var TARGET = 40;             // reads needed to close a genome
  var HOST_RATE = 0.07;        // chance a new read is host
  var BEST_KEY = 'marti.binner.best';

  var ORGS = [
    { name: 'Escherichia coli', short: 'E. coli', colour: '#3b82f6', shape: 'rod', abundance: 0.24 },
    { name: 'Staphylococcus aureus', short: 'S. aureus', colour: '#f5a623', shape: 'cluster', abundance: 0.20 },
    { name: 'Streptococcus pneumoniae', short: 'S. pneumoniae', colour: '#e5484d', shape: 'chain', abundance: 0.17 },
    { name: 'Vibrio cholerae', short: 'V. cholerae', colour: '#14b8a6', shape: 'comma', abundance: 0.15 },
    { name: 'Borrelia burgdorferi', short: 'B. burgdorferi', colour: '#a855f7', shape: 'spiral', abundance: 0.13 },
    { name: 'Saccharomyces cerevisiae', short: 'S. cerevisiae', colour: '#84cc16', shape: 'yeast', abundance: 0.11 }
  ];
  var HOST_COLOUR = '#64748b';

  var overlay, canvas, ctx, buttonRow, dpr = 1;
  var W = 0, H = 0;
  var state = null;
  var rafId = null;
  var lastTime = 0;
  var tileId = 0;

  // ---------- model ----------

  function randomOrg() {
    var x = Math.random(), acc = 0;
    for (var i = 0; i < ORGS.length; i++) {
      acc += ORGS[i].abundance;
      if (x < acc) return i;
    }
    return ORGS.length - 1;
  }

  function makeTile(kind, org, stripe) {
    return { id: ++tileId, kind: kind, org: org, stripe: stripe || null,
      ox: 0, oy: 0, vy: 0, speed: 0, clearing: false, born: 0 };
  }

  function randomTile() {
    if (Math.random() < HOST_RATE) return makeTile('host', -1);
    return makeTile('org', randomOrg());
  }

  function at(r, c) {
    if (r < 0 || c < 0 || r >= SIZE || c >= SIZE) return null;
    return state.grid[r][c];
  }

  function sameOrg(a, b) {
    return a && b && a.kind === 'org' && b.kind === 'org' && a.org === b.org;
  }

  function newState() {
    var s = {
      phase: 'intro',        // intro | play | over
      step: 'idle',          // idle | swap | swapback | clear | fall
      grid: [],
      score: 0,
      moves: START_MOVES,
      chain: 0,
      bestChain: 0,
      bins: ORGS.map(function() { return 0; }),
      closed: ORGS.map(function() { return false; }),
      hostRemoved: 0,
      longReads: 0,
      refs: 0,
      selected: null,
      cursor: null,
      drag: null,
      pending: null,
      creations: [],
      clearTimer: 0,
      flash: null,
      idle: 0,
      hint: null,
      floaters: []
    };
    return s;
  }

  function fillBoard() {
    var attempts = 0;
    do {
      state.grid = [];
      for (var r = 0; r < SIZE; r++) {
        state.grid.push([]);
        for (var c = 0; c < SIZE; c++) {
          var t;
          do {
            t = randomTile();
          } while (t.kind === 'org' &&
            ((sameOrg(t, at(r, c - 1)) && sameOrg(t, at(r, c - 2))) ||
             (sameOrg(t, at(r - 1, c)) && sameOrg(t, at(r - 2, c)))));
          state.grid[r].push(t);
        }
      }
      attempts++;
    } while (!findValidMove() && attempts < 50);
  }

  function findRuns() {
    var runs = [];
    var r, c, len;
    for (r = 0; r < SIZE; r++) {
      c = 0;
      while (c < SIZE) {
        len = 1;
        while (c + len < SIZE && sameOrg(at(r, c), at(r, c + len))) len++;
        if (len >= 3 && at(r, c).kind === 'org') {
          var cells = [];
          for (var k = 0; k < len; k++) cells.push([r, c + k]);
          runs.push({ cells: cells, dir: 'h', org: at(r, c).org });
        }
        c += len;
      }
    }
    for (c = 0; c < SIZE; c++) {
      r = 0;
      while (r < SIZE) {
        len = 1;
        while (r + len < SIZE && sameOrg(at(r, c), at(r + len, c))) len++;
        if (len >= 3 && at(r, c).kind === 'org') {
          var cellsV = [];
          for (var k2 = 0; k2 < len; k2++) cellsV.push([r + k2, c]);
          runs.push({ cells: cellsV, dir: 'v', org: at(r, c).org });
        }
        r += len;
      }
    }
    return runs;
  }

  function swapCells(a, b) {
    var t = state.grid[a[0]][a[1]];
    state.grid[a[0]][a[1]] = state.grid[b[0]][b[1]];
    state.grid[b[0]][b[1]] = t;
  }

  function findValidMove() {
    for (var r = 0; r < SIZE; r++) {
      for (var c = 0; c < SIZE; c++) {
        var here = at(r, c);
        if (!here) continue;
        var options = [[r, c + 1], [r + 1, c]];
        for (var i = 0; i < options.length; i++) {
          var o = options[i];
          var there = at(o[0], o[1]);
          if (!there) continue;
          if (here.kind === 'ref' || there.kind === 'ref') return [[r, c], o];
          swapCells([r, c], o);
          var ok = findRuns().length > 0;
          swapCells([r, c], o);
          if (ok) return [[r, c], o];
        }
      }
    }
    return null;
  }

  function reshuffle() {
    var tiles = [];
    state.grid.forEach(function(row) { row.forEach(function(t) { tiles.push(t); }); });
    for (var attempt = 0; attempt < 200; attempt++) {
      for (var i = tiles.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var tmp = tiles[i]; tiles[i] = tiles[j]; tiles[j] = tmp;
      }
      for (var r = 0; r < SIZE; r++) {
        for (var c = 0; c < SIZE; c++) state.grid[r][c] = tiles[r * SIZE + c];
      }
      if (!findRuns().length && findValidMove()) break;
    }
    if (findRuns().length || !findValidMove()) fillBoard();
    state.grid.forEach(function(row) { row.forEach(function(t) { t.oy = -0.6; t.speed = 3; t.vy = 0; }); });
    flash('No moves left: re-shuffling the library', '#fbbf24');
  }

  // ---------- turn flow ----------

  function isAdjacent(a, b) {
    return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) === 1;
  }

  function trySwap(a, b) {
    if (state.phase !== 'play' || state.step !== 'idle') return;
    if (!at(a[0], a[1]) || !at(b[0], b[1]) || !isAdjacent(a, b)) return;
    state.selected = null;
    state.hint = null;
    state.idle = 0;
    swapCells(a, b);
    animateSwap(a, b);
    state.pending = { a: a, b: b };
    state.step = 'swap';
  }

  function animateSwap(a, b) {
    var ta = at(a[0], a[1]), tb = at(b[0], b[1]);
    // Tiles are now in their new cells; offset them back to where they were.
    ta.ox = b[1] - a[1]; ta.oy = b[0] - a[0]; ta.speed = 7; ta.vy = 0;
    tb.ox = a[1] - b[1]; tb.oy = a[0] - b[0]; tb.speed = 7; tb.vy = 0;
  }

  function afterSwap() {
    var a = state.pending.a, b = state.pending.b;
    var ta = at(a[0], a[1]), tb = at(b[0], b[1]);
    if (ta.kind === 'ref' || tb.kind === 'ref') {
      state.moves -= 1;
      state.chain = 1;
      var clear = refClear(ta, tb, a, b);
      state.refs += 1;
      startClear(clear, []);
      return;
    }
    var runs = findRuns();
    if (!runs.length) {
      swapCells(a, b);
      animateSwap(a, b);
      state.step = 'swapback';
      return;
    }
    state.moves -= 1;
    state.chain = 1;
    resolveRuns(runs, [a, b]);
  }

  function refClear(ta, tb, a, b) {
    var clear = new Set([key(a), key(b)]);
    var other = ta.kind === 'ref' ? tb : ta;
    var all = ta.kind === 'ref' && tb.kind === 'ref';
    for (var r = 0; r < SIZE; r++) {
      for (var c = 0; c < SIZE; c++) {
        var t = at(r, c);
        if (all || (other.kind === 'host' && t.kind === 'host') ||
            (other.kind === 'org' && sameOrg(t, other))) clear.add(key([r, c]));
      }
    }
    flash(all ? 'Two references: the whole sample is binned!'
      : other.kind === 'host' ? 'Reference mapping: host reads removed'
      : 'Reference mapping: every ' + ORGS[other.org].short + ' read binned', '#ffffff');
    return clear;
  }

  function key(cell) { return cell[0] * SIZE + cell[1]; }
  function cellOf(k) { return [Math.floor(k / SIZE), k % SIZE]; }

  function resolveRuns(runs, swapped) {
    var clear = new Set();
    var creations = [];
    runs.forEach(function(run) {
      run.cells.forEach(function(cell) { clear.add(key(cell)); });
      if (run.cells.length < 4) return;
      var spot = null;
      if (swapped) {
        swapped.forEach(function(s) {
          if (run.cells.some(function(cell) { return cell[0] === s[0] && cell[1] === s[1]; })) spot = s;
        });
      }
      if (!spot) spot = run.cells[Math.floor(run.cells.length / 2)];
      if (creations.some(function(cr) { return cr.cell[0] === spot[0] && cr.cell[1] === spot[1]; })) return;
      if (run.cells.length >= 5) {
        creations.push({ cell: spot, tile: makeTile('ref', -1) });
      } else {
        creations.push({ cell: spot, tile: makeTile('org', run.org, run.dir) });
      }
    });
    // L and T shapes (a cell in both a row match and a column match) also make a reference.
    var inH = new Set(), inV = new Set();
    runs.forEach(function(run) {
      run.cells.forEach(function(cell) { (run.dir === 'h' ? inH : inV).add(key(cell)); });
    });
    inH.forEach(function(k) {
      if (!inV.has(k)) return;
      var spot = cellOf(k);
      creations = creations.filter(function(cr) {
        return !runs.some(function(run) {
          return run.cells.some(function(cell) { return key(cell) === k; }) &&
            run.cells.some(function(cell) { return cell[0] === cr.cell[0] && cell[1] === cr.cell[1]; });
        });
      });
      creations.push({ cell: spot, tile: makeTile('ref', -1) });
    });
    startClear(clear, creations);
  }

  function startClear(clear, creations) {
    // Long reads (striped tiles) clear their line, and can set each other off.
    var queue = Array.from(clear);
    var fired = new Set();
    while (queue.length) {
      var k = queue.shift();
      var cell = cellOf(k);
      var t = at(cell[0], cell[1]);
      if (!t || !t.stripe || fired.has(k)) continue;
      fired.add(k);
      state.longReads += 1;
      for (var i = 0; i < SIZE; i++) {
        var nk = t.stripe === 'h' ? key([cell[0], i]) : key([i, cell[1]]);
        if (!clear.has(nk)) { clear.add(nk); queue.push(nk); }
      }
    }
    // Host depletion: host reads next to binned reads are removed.
    Array.from(clear).forEach(function(k2) {
      var c2 = cellOf(k2);
      [[0, 1], [0, -1], [1, 0], [-1, 0]].forEach(function(d) {
        var n = at(c2[0] + d[0], c2[1] + d[1]);
        if (n && n.kind === 'host') clear.add(key([c2[0] + d[0], c2[1] + d[1]]));
      });
    });

    var gained = 0;
    clear.forEach(function(k3) {
      var c3 = cellOf(k3);
      var t3 = at(c3[0], c3[1]);
      if (!t3) return;
      t3.clearing = true;
      if (t3.kind === 'org') {
        state.bins[t3.org] += 1;
        gained += 10 * state.chain;
      } else if (t3.kind === 'host') {
        state.hostRemoved += 1;
        gained += 15 * state.chain;
      }
    });
    state.score += gained;
    if (gained) {
      var first = cellOf(clear.values().next().value);
      state.floaters.push({ text: '+' + gained, r: first[0], c: first[1], t: 0.9 });
    }
    if (state.chain > 1) flash('Cascade \u00d7' + state.chain, '#fbbf24');
    state.bestChain = Math.max(state.bestChain, state.chain);
    checkClosures();
    state.creations = creations;
    state.clearTimer = 0.22;
    state.step = 'clear';
  }

  function checkClosures() {
    ORGS.forEach(function(org, i) {
      if (!state.closed[i] && state.bins[i] >= TARGET) {
        state.closed[i] = true;
        state.moves += BONUS_MOVES;
        state.score += 500;
        flash('Genome closed: ' + org.name + '!  +' + BONUS_MOVES + ' moves', org.colour);
      }
    });
  }

  function finishClear() {
    for (var r = 0; r < SIZE; r++) {
      for (var c = 0; c < SIZE; c++) {
        var t = at(r, c);
        if (t && t.clearing) state.grid[r][c] = null;
      }
    }
    state.creations.forEach(function(cr) {
      cr.tile.born = 0.3;
      state.grid[cr.cell[0]][cr.cell[1]] = cr.tile;
    });
    state.creations = [];
    applyGravity();
    state.step = 'fall';
  }

  function applyGravity() {
    for (var c = 0; c < SIZE; c++) {
      var write = SIZE - 1;
      for (var r = SIZE - 1; r >= 0; r--) {
        var t = state.grid[r][c];
        if (!t) continue;
        if (write !== r) {
          state.grid[write][c] = t;
          state.grid[r][c] = null;
          t.oy = r - write;   // negative: drawn above, falls down
          t.vy = 0;
          t.speed = 0;
        }
        write--;
      }
      var missing = write + 1;
      for (var r2 = write; r2 >= 0; r2--) {
        var nt = randomTile();
        nt.oy = -missing - 0.4;
        nt.vy = 0;
        state.grid[r2][c] = nt;
      }
    }
  }

  function afterFall() {
    var runs = findRuns();
    if (runs.length) {
      state.chain += 1;
      resolveRuns(runs, null);
      return;
    }
    state.chain = 0;
    state.step = 'idle';
    if (state.moves <= 0) {
      endGame();
      return;
    }
    if (!findValidMove()) reshuffle();
  }

  function genomesClosed() {
    return state.closed.filter(Boolean).length;
  }

  function readsBinned() {
    return state.bins.reduce(function(a, b) { return a + b; }, 0);
  }

  function endGame() {
    state.phase = 'over';
    state.selected = null;
    var best = readBest();
    var result = { score: state.score, closed: genomesClosed(), reads: readsBinned() };
    state.newBest = state.score > 0 && (!best || state.score > best.score);
    if (state.newBest) writeBest(result);
    state.best = state.newBest ? result : (best || result);
    showGameOverButtons();
  }

  function shareText() {
    var closedNames = ORGS.filter(function(o, i) { return state.closed[i]; })
      .map(function(o) { return o.short; });
    return 'I binned ' + readsBinned() + ' reads and closed ' + genomesClosed() + ' of ' + ORGS.length +
      ' genomes' + (closedNames.length ? ' (' + closedNames.join(', ') + ')' : '') +
      ' for a score of ' + state.score + ' in Metagenome Binner, the hidden game in MARTi. Can you beat it? \ud83e\udda0 #MARTi #metagenomics';
  }

  function flash(text, colour) {
    state.flash = { text: text, colour: colour, t: 1.6 };
  }

  function readBest() {
    try { return JSON.parse(localStorage.getItem(BEST_KEY)) || null; } catch (e) { return null; }
  }

  function writeBest(best) {
    try { localStorage.setItem(BEST_KEY, JSON.stringify(best)); } catch (e) { /* ignore */ }
  }

  // ---------- update ----------

  function approach(v, speed, dt) {
    var step = speed * dt;
    if (Math.abs(v) <= step) return 0;
    return v - Math.sign(v) * step;
  }

  function update(dt) {
    if (state.flash) {
      state.flash.t -= dt;
      if (state.flash.t <= 0) state.flash = null;
    }
    state.floaters = state.floaters.filter(function(f) { f.t -= dt; return f.t > 0; });
    var settled = true;
    for (var r = 0; r < SIZE; r++) {
      for (var c = 0; c < SIZE; c++) {
        var t = at(r, c);
        if (!t) continue;
        if (t.born > 0) t.born = Math.max(0, t.born - dt);
        if (t.ox) t.ox = approach(t.ox, t.speed || 7, dt);
        if (t.oy) {
          if (t.speed) {
            t.oy = approach(t.oy, t.speed, dt);
          } else {
            t.vy = Math.min(t.vy + 60 * dt, 22);
            t.oy = Math.min(0, t.oy + t.vy * dt);
          }
        }
        if (t.ox || t.oy) settled = false;
        else { t.speed = 0; t.vy = 0; }
      }
    }
    if (state.phase !== 'play') return;
    if (state.step === 'swap' && settled) afterSwap();
    else if (state.step === 'swapback' && settled) state.step = 'idle';
    else if (state.step === 'clear') {
      state.clearTimer -= dt;
      if (state.clearTimer <= 0) finishClear();
    } else if (state.step === 'fall' && settled) afterFall();
    if (state.step === 'idle') {
      state.idle += dt;
      if (state.idle > 6 && !state.hint) state.hint = findValidMove();
    }
  }

  // ---------- drawing ----------

  function layout() {
    var narrow = W < 680;
    var board = narrow ? Math.min(W - 24, H - 110) : Math.min(H - 32, W * 0.6);
    var cell = Math.floor(board / SIZE);
    board = cell * SIZE;
    return {
      narrow: narrow,
      cell: cell,
      bx: narrow ? Math.round((W - board) / 2) : 16,
      by: narrow ? H - board - 12 : Math.round((H - board) / 2),
      board: board,
      panelX: narrow ? 14 : 16 + board + 26,
      panelW: narrow ? W - 28 : W - board - 58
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

  function drawIcon(shape, cx, cy, s, colour) {
    ctx.save();
    ctx.fillStyle = colour;
    ctx.strokeStyle = colour;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    var u = s / 100;
    if (shape === 'rod') {
      roundRect(cx - 28 * u, cy - 12 * u, 50 * u, 24 * u, 12 * u);
      ctx.fill();
      ctx.lineWidth = 3 * u;
      ctx.beginPath();
      ctx.moveTo(cx + 22 * u, cy - 2 * u);
      ctx.quadraticCurveTo(cx + 28 * u, cy - 12 * u, cx + 34 * u, cy - 4 * u);
      ctx.quadraticCurveTo(cx + 38 * u, cy + 2 * u, cx + 42 * u, cy - 6 * u);
      ctx.moveTo(cx + 22 * u, cy + 4 * u);
      ctx.quadraticCurveTo(cx + 28 * u, cy + 14 * u, cx + 34 * u, cy + 8 * u);
      ctx.stroke();
    } else if (shape === 'cluster') {
      [[-13, -12], [5, -15], [-18, 6], [0, 2], [16, 0], [-5, 19], [13, 17]].forEach(function(p) {
        ctx.beginPath(); ctx.arc(cx + p[0] * u, cy + p[1] * u, 10 * u, 0, Math.PI * 2); ctx.fill();
      });
    } else if (shape === 'chain') {
      for (var i = 0; i < 5; i++) {
        var px = cx + (-30 + i * 15) * u;
        var py = cy + Math.sin(i * 1.1) * 8 * u;
        ctx.beginPath(); ctx.ellipse(px, py, 8 * u, 9 * u, 0, 0, Math.PI * 2); ctx.fill();
      }
    } else if (shape === 'comma') {
      ctx.lineWidth = 16 * u;
      ctx.beginPath();
      ctx.arc(cx - 6 * u, cy + 18 * u, 26 * u, -Math.PI * 0.95, -Math.PI * 0.35);
      ctx.stroke();
      ctx.lineWidth = 3 * u;
      ctx.beginPath();
      ctx.moveTo(cx + 9 * u, cy - 3 * u);
      ctx.quadraticCurveTo(cx + 20 * u, cy - 14 * u, cx + 26 * u, cy - 4 * u);
      ctx.quadraticCurveTo(cx + 32 * u, cy + 6 * u, cx + 38 * u, cy - 4 * u);
      ctx.stroke();
    } else if (shape === 'spiral') {
      ctx.lineWidth = 7 * u;
      ctx.beginPath();
      for (var x = -34; x <= 34; x += 2) {
        var y = Math.sin(x / 34 * Math.PI * 3) * 12;
        if (x === -34) ctx.moveTo(cx + x * u, cy + y * u); else ctx.lineTo(cx + x * u, cy + y * u);
      }
      ctx.stroke();
    } else if (shape === 'yeast') {
      ctx.beginPath(); ctx.ellipse(cx - 6 * u, cy + 4 * u, 22 * u, 19 * u, -0.3, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(cx + 18 * u, cy - 15 * u, 10 * u, 9 * u, -0.3, 0, Math.PI * 2); ctx.fill();
    } else if (shape === 'host') {
      // A short stretch of double helix.
      ctx.lineWidth = 4 * u;
      for (var strand = 0; strand < 2; strand++) {
        ctx.beginPath();
        for (var hx = -30; hx <= 30; hx += 2) {
          var hy = Math.sin(hx / 30 * Math.PI * 1.5 + strand * Math.PI) * 14;
          if (hx === -30) ctx.moveTo(cx + hx * u, cy + hy * u); else ctx.lineTo(cx + hx * u, cy + hy * u);
        }
        ctx.stroke();
      }
      ctx.lineWidth = 2 * u;
      for (var rx = -24; rx <= 24; rx += 8) {
        var ry = Math.sin(rx / 30 * Math.PI * 1.5) * 14;
        ctx.beginPath(); ctx.moveTo(cx + rx * u, cy + ry * u); ctx.lineTo(cx + rx * u, cy - ry * u); ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawTile(t, x, y, s) {
    var pad = s * 0.06;
    var scale = 1;
    if (t.clearing) scale = Math.max(0, state.clearTimer / 0.22);
    if (t.born > 0) scale = 1 + Math.sin((t.born / 0.3) * Math.PI) * 0.18;
    ctx.save();
    ctx.translate(x + s / 2, y + s / 2);
    ctx.scale(scale, scale);
    ctx.translate(-s / 2, -s / 2);
    if (t.kind === 'ref') {
      var g = ctx.createLinearGradient(0, 0, s, s);
      ORGS.forEach(function(o, i) { g.addColorStop(i / (ORGS.length - 1), o.colour); });
      roundRect(pad, pad, s - 2 * pad, s - 2 * pad, s * 0.18);
      ctx.fillStyle = g;
      ctx.fill();
      roundRect(pad * 2.6, pad * 2.6, s - 5.2 * pad, s - 5.2 * pad, s * 0.13);
      ctx.fillStyle = '#0b1020';
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 ' + Math.round(s * 0.26) + 'px Nunito, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('REF', s / 2, s / 2 + 1);
      ctx.restore();
      return;
    }
    var colour = t.kind === 'host' ? HOST_COLOUR : ORGS[t.org].colour;
    roundRect(pad, pad, s - 2 * pad, s - 2 * pad, s * 0.18);
    ctx.fillStyle = colour;
    ctx.globalAlpha = t.kind === 'host' ? 0.35 : 0.22;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.lineWidth = Math.max(1.5, s * 0.03);
    ctx.strokeStyle = colour;
    ctx.stroke();
    drawIcon(t.kind === 'host' ? 'host' : ORGS[t.org].shape, s / 2, s / 2, s * 0.8,
      t.kind === 'host' ? '#94a3b8' : colour);
    if (t.stripe) {
      // Long read: a bold arrow running the length of the line it clears.
      ctx.strokeStyle = '#ffffff';
      ctx.fillStyle = '#ffffff';
      ctx.lineWidth = Math.max(2, s * 0.05);
      ctx.globalAlpha = 0.9;
      var m = s * 0.16, e = s - m, mid = s / 2, head = s * 0.1;
      ctx.beginPath();
      if (t.stripe === 'h') {
        ctx.moveTo(m, mid); ctx.lineTo(e, mid);
        ctx.moveTo(e - head, mid - head); ctx.lineTo(e, mid); ctx.lineTo(e - head, mid + head);
        ctx.moveTo(m + head, mid - head); ctx.lineTo(m, mid); ctx.lineTo(m + head, mid + head);
      } else {
        ctx.moveTo(mid, m); ctx.lineTo(mid, e);
        ctx.moveTo(mid - head, e - head); ctx.lineTo(mid, e); ctx.lineTo(mid + head, e - head);
        ctx.moveTo(mid - head, m + head); ctx.lineTo(mid, m); ctx.lineTo(mid + head, m + head);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawBoard(L) {
    ctx.fillStyle = 'rgba(255,255,255,0.03)';
    roundRect(L.bx - 6, L.by - 6, L.board + 12, L.board + 12, 12);
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.rect(L.bx - 6, L.by - 6, L.board + 12, L.board + 12);
    ctx.clip();
    var wiggle = state.hint ? Math.sin(performance.now() / 90) * L.cell * 0.05 : 0;
    for (var r = 0; r < SIZE; r++) {
      for (var c = 0; c < SIZE; c++) {
        var t = at(r, c);
        if (!t) continue;
        var x = L.bx + (c + t.ox) * L.cell;
        var y = L.by + (r + t.oy) * L.cell;
        if (state.hint && state.hint.some(function(h) { return h[0] === r && h[1] === c; })) x += wiggle;
        drawTile(t, x, y, L.cell);
      }
    }
    ctx.restore();
    [state.selected, state.cursor].forEach(function(cell, i) {
      if (!cell || state.phase !== 'play') return;
      ctx.strokeStyle = i === 0 ? '#ffffff' : 'rgba(251,191,36,0.9)';
      ctx.lineWidth = i === 0 ? 3 : 2;
      roundRect(L.bx + cell[1] * L.cell + 2, L.by + cell[0] * L.cell + 2, L.cell - 4, L.cell - 4, L.cell * 0.18);
      ctx.stroke();
    });
    state.floaters.forEach(function(f) {
      ctx.globalAlpha = Math.min(1, f.t * 2);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 ' + Math.round(L.cell * 0.32) + 'px Nunito, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(f.text, L.bx + (f.c + 0.5) * L.cell, L.by + (f.r + 0.5) * L.cell - (0.9 - f.t) * 40);
      ctx.globalAlpha = 1;
    });
  }

  function drawPanel(L) {
    var x0 = L.panelX, w = L.panelW, y = 30;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    if (!L.narrow) {
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 22px Nunito, sans-serif';
      ctx.fillText('Metagenome Binner', x0, y);
      y += 36;
    } else {
      y = 22;
    }
    var stats = [['Score', String(state.score)], ['Moves left', String(state.moves)],
      ['Genomes closed', genomesClosed() + '/' + ORGS.length]];
    var colW = w / 3;
    stats.forEach(function(s, i) {
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.font = '600 11px Nunito, sans-serif';
      ctx.fillText(s[0].toUpperCase(), x0 + i * colW, y);
      ctx.fillStyle = i === 1 && state.moves <= 5 ? '#f87171' : '#ffffff';
      ctx.font = '800 20px Nunito, sans-serif';
      ctx.fillText(s[1], x0 + i * colW, y + 22);
    });
    if (L.narrow) return;
    y += 58;
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.font = '600 11px Nunito, sans-serif';
    ctx.fillText('BINS  (' + TARGET + ' READS CLOSES A GENOME)', x0, y);
    ctx.textAlign = 'right';
    ctx.fillText('ABUNDANCE', x0 + w, y);
    ctx.textAlign = 'left';
    y += 14;
    var rowH = Math.min(46, (H - y - 70) / ORGS.length);
    ORGS.forEach(function(o, i) {
      var ry = y + i * rowH;
      ctx.fillStyle = 'rgba(255,255,255,0.04)';
      roundRect(x0, ry, w, rowH - 6, 8);
      ctx.fill();
      drawIcon(o.shape, x0 + 18, ry + (rowH - 6) / 2, 30, o.colour);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'italic 700 13px Nunito, sans-serif';
      ctx.fillText(o.name, x0 + 40, ry + 17);
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.font = '600 11px Nunito, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(Math.round(o.abundance * 100) + '%', x0 + w - 8, ry + 17);
      ctx.textAlign = 'left';
      var barX = x0 + 40, barW = w - 100, barY = ry + rowH - 19;
      var frac = Math.min(1, state.bins[i] / TARGET);
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      roundRect(barX, barY, barW, 6, 3); ctx.fill();
      if (frac > 0) {
        ctx.fillStyle = o.colour;
        roundRect(barX, barY, Math.max(6, barW * frac), 6, 3); ctx.fill();
      }
      ctx.fillStyle = state.closed[i] ? '#4ade80' : 'rgba(255,255,255,0.7)';
      ctx.font = '700 11px Nunito, sans-serif';
      ctx.fillText(state.closed[i] ? '\u2713 closed' : Math.round(frac * 100) + '%', barX + barW + 8, barY + 7);
    });
    var hy = y + ORGS.length * rowH + 14;
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.font = '600 12px Nunito, sans-serif';
    ctx.fillText('Host reads removed: ' + state.hostRemoved, x0, hy);
    ctx.fillText('Match 4 = long read \u00b7 Match 5, L or T = reference genome', x0, hy + 20);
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
    ctx.fillStyle = 'rgba(7, 10, 22, 0.84)';
    ctx.fillRect(0, 0, W, H);
    var best = readBest();
    var body = '600 16px Nunito, sans-serif';
    var lines = [
      { text: 'Metagenome Binner', font: '800 40px Nunito, sans-serif', gap: 46 },
      { text: 'Your sample is a mixed bag of reads from six organisms, plus some host DNA.', font: body, colour: '#cbd5e1' },
      { text: 'Swap neighbouring reads to line up 3 or more from the same organism and bin them.', font: body, colour: '#cbd5e1' },
      { text: 'Bin ' + TARGET + ' reads to close a genome and earn ' + BONUS_MOVES + ' extra moves. Rare organisms are harder!', font: body, colour: '#cbd5e1' },
      { text: 'Host reads (grey) can\u2019t be binned, but binning next to them removes them.', font: body, colour: '#cbd5e1', gap: 36 },
      { text: 'Match 4 for a long read that clears a whole line.', font: '700 16px Nunito, sans-serif', colour: '#7dd3fc' },
      { text: 'Match 5, or an L or T shape, for a reference genome: swap it to bin every read of one organism.', font: '700 16px Nunito, sans-serif', colour: '#7dd3fc', gap: 46 },
      { text: 'Click or press Space to start', font: '800 20px Nunito, sans-serif', colour: '#fbbf24', gap: 32 },
      { text: 'Swap by dragging, or click two reads. Keyboard: arrows, then Space to pick up a read.', font: '600 13px Nunito, sans-serif', colour: '#94a3b8', gap: 24 }
    ];
    if (best) lines.push({ text: 'Your best: ' + best.score + ' points, ' + best.closed + '/' + ORGS.length + ' genomes closed', font: '600 14px Nunito, sans-serif', colour: '#94a3b8' });
    drawCentredText(lines, Math.max(60, H / 2 - 190));
  }

  function drawGameOver() {
    ctx.fillStyle = 'rgba(7, 10, 22, 0.88)';
    ctx.fillRect(0, 0, W, H);
    var closedNames = ORGS.filter(function(o, i) { return state.closed[i]; }).map(function(o) { return o.short; });
    var missing = ORGS.map(function(o, i) { return { o: o, left: TARGET - state.bins[i] }; })
      .filter(function(m) { return m.left > 0; })
      .sort(function(a, b) { return a.left - b.left; })[0];
    var lines = [
      { text: 'Out of moves', font: '800 36px Nunito, sans-serif', gap: 66 },
      { text: String(state.score), font: '800 56px Nunito, sans-serif', colour: '#fbbf24', gap: 34 },
      { text: state.newBest ? 'New personal best!' : 'Best: ' + state.best.score, font: '700 15px Nunito, sans-serif', colour: state.newBest ? '#4ade80' : '#94a3b8', gap: 40 },
      { text: genomesClosed() + ' of ' + ORGS.length + ' genomes closed', font: '800 22px Nunito, sans-serif', colour: '#7dd3fc', gap: 26 },
      { text: closedNames.length ? closedNames.join(' \u00b7 ') : 'No genomes closed this time', font: 'italic 600 15px Nunito, sans-serif', colour: '#e2e8f0', gap: 34 },
      { text: readsBinned() + ' reads binned \u00b7 ' + state.hostRemoved + ' host reads removed \u00b7 best cascade \u00d7' + Math.max(1, state.bestChain), font: '600 14px Nunito, sans-serif', colour: '#94a3b8', gap: 26 },
      { text: missing ? 'Closest open genome: ' + missing.o.name + ', ' + missing.left + (missing.left === 1 ? ' read' : ' reads') + ' short.' : 'Every genome closed. A perfect metagenome!', font: '600 14px Nunito, sans-serif', colour: '#94a3b8' }
    ];
    drawCentredText(lines, Math.max(56, H / 2 - 180));
  }

  function draw() {
    var L = layout();
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0b1020';
    ctx.fillRect(0, 0, W, H);
    drawBoard(L);
    drawPanel(L);
    if (state.flash && state.phase === 'play') {
      ctx.globalAlpha = Math.min(1, state.flash.t * 2);
      ctx.fillStyle = 'rgba(7,10,22,0.75)';
      ctx.font = '800 18px Nunito, sans-serif';
      var tw = ctx.measureText(state.flash.text).width;
      var fx = L.bx + L.board / 2;
      var fy = L.by + L.board / 2;
      roundRect(fx - tw / 2 - 16, fy - 22, tw + 32, 40, 10);
      ctx.fill();
      ctx.fillStyle = state.flash.colour;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(state.flash.text, fx, fy);
      ctx.globalAlpha = 1;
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

  // ---------- input ----------

  function cellAt(ev) {
    var L = layout();
    var rect = canvas.getBoundingClientRect();
    var x = (ev.clientX - rect.left) * (W / rect.width);
    var y = (ev.clientY - rect.top) * (H / rect.height);
    var c = Math.floor((x - L.bx) / L.cell);
    var r = Math.floor((y - L.by) / L.cell);
    if (r < 0 || c < 0 || r >= SIZE || c >= SIZE) return null;
    return { cell: [r, c], x: x, y: y, size: L.cell };
  }

  function onPointerDown(ev) {
    if (!state) return;
    if (state.phase === 'intro') { startPlaying(); return; }
    if (state.phase !== 'play') return;
    var hit = cellAt(ev);
    state.cursor = null;
    if (!hit) { state.selected = null; return; }
    if (state.selected && isAdjacent(state.selected, hit.cell)) {
      trySwap(state.selected, hit.cell);
      return;
    }
    state.selected = hit.cell;
    state.drag = hit;
    if (canvas.setPointerCapture) {
      try { canvas.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
    }
  }

  function onPointerMove(ev) {
    if (!state || !state.drag) return;
    var hit = cellAt(ev) || {};
    var rect = canvas.getBoundingClientRect();
    var x = (ev.clientX - rect.left) * (W / rect.width);
    var y = (ev.clientY - rect.top) * (H / rect.height);
    var dx = x - state.drag.x, dy = y - state.drag.y;
    var threshold = state.drag.size * 0.4;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < threshold) return;
    var from = state.drag.cell;
    var to = Math.abs(dx) > Math.abs(dy)
      ? [from[0], from[1] + Math.sign(dx)]
      : [from[0] + Math.sign(dy), from[1]];
    state.drag = null;
    if (at(to[0], to[1])) trySwap(from, to);
    void hit;
  }

  function onPointerUp() {
    if (state) state.drag = null;
  }

  function onKey(ev) {
    if (!overlay) return;
    var k = ev.key;
    var dirs = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (k === 'Escape') {
      if (state.selected) state.selected = null; else close();
    } else if (k === ' ' || k === 'Spacebar' || k === 'Enter') {
      if (state.phase === 'intro') startPlaying();
      else if (state.phase === 'over') restart();
      else if (state.cursor) {
        state.selected = state.selected && state.selected[0] === state.cursor[0] && state.selected[1] === state.cursor[1]
          ? null : state.cursor.slice();
      } else {
        state.cursor = [Math.floor(SIZE / 2), Math.floor(SIZE / 2)];
      }
    } else if (dirs[k] && state.phase === 'play') {
      var d = dirs[k];
      if (state.selected) {
        var to = [state.selected[0] + d[0], state.selected[1] + d[1]];
        if (at(to[0], to[1])) {
          state.cursor = to.slice();
          trySwap(state.selected, to);
        }
      } else {
        var cur = state.cursor || [Math.floor(SIZE / 2), Math.floor(SIZE / 2)];
        state.cursor = [Math.max(0, Math.min(SIZE - 1, cur[0] + d[0])), Math.max(0, Math.min(SIZE - 1, cur[1] + d[1]))];
      }
    } else {
      return;
    }
    ev.preventDefault();
    ev.stopPropagation();
  }

  // ---------- DOM ----------

  function injectStyles() {
    if (document.getElementById('binGameStyles')) return;
    var css =
      '#binGameOverlay{position:fixed;inset:0;z-index:20000;background:rgba(3,6,15,.82);display:flex;align-items:center;justify-content:center;font-family:Nunito,sans-serif}' +
      '#binGameOverlay .bg-frame{position:relative;width:min(980px,96vw);background:#0b1020;border-radius:14px;box-shadow:0 20px 60px rgba(0,0,0,.6);overflow:hidden;border:1px solid rgba(255,255,255,.08)}' +
      '#binGameOverlay canvas{display:block;width:100%;touch-action:none;cursor:pointer}' +
      '#binGameOverlay .bg-close{position:absolute;top:8px;right:10px;background:none;border:0;color:#94a3b8;font-size:26px;line-height:1;cursor:pointer;z-index:2}' +
      '#binGameOverlay .bg-close:hover{color:#fff}' +
      '#binGameOverlay .bg-buttons{display:flex;gap:8px;padding:10px;justify-content:center;flex-wrap:wrap;border-top:1px solid rgba(255,255,255,.06)}' +
      '#binGameOverlay .bg-buttons:empty{display:none}' +
      '#binGameOverlay .bg-action{height:44px;padding:0 18px;border-radius:10px;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.06);color:#fff;font-weight:700;cursor:pointer}' +
      '#binGameOverlay .bg-action:hover{background:rgba(255,255,255,.14)}' +
      '#binGameOverlay .bg-action.primary{background:#fbbf24;color:#0b1020;border-color:#fbbf24}' +
      '#binGameOverlay .bg-status{width:100%;text-align:center;color:#94a3b8;font-size:13px;min-height:18px}';
    var style = document.createElement('style');
    style.id = 'binGameStyles';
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

  function showGameOverButtons() {
    buttonRow.innerHTML = '';
    var status = document.createElement('div');
    status.className = 'bg-status';
    status.setAttribute('role', 'status');
    var text = shareText();
    buttonRow.appendChild(makeButton('bg-action primary', 'Play again (Space)', restart));
    buttonRow.appendChild(makeButton('bg-action', 'Copy score', function() {
      var done = function() { status.textContent = 'Copied to clipboard.'; };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, function() { fallbackCopy(text); done(); });
      } else { fallbackCopy(text); done(); }
    }));
    if (navigator.share) {
      buttonRow.appendChild(makeButton('bg-action', 'Share\u2026', function() {
        navigator.share({ text: text }).catch(function() {});
      }));
    }
    buttonRow.appendChild(makeButton('bg-action', 'Post on Bluesky', function() {
      window.open('https://bsky.app/intent/compose?text=' + encodeURIComponent(text), '_blank', 'noopener');
    }));
    buttonRow.appendChild(makeButton('bg-action', 'Post on X', function() {
      window.open('https://twitter.com/intent/tweet?text=' + encodeURIComponent(text), '_blank', 'noopener');
    }));
    buttonRow.appendChild(makeButton('bg-action', 'Post on LinkedIn', function() {
      window.open('https://www.linkedin.com/feed/?shareActive=true&text=' + encodeURIComponent(text), '_blank', 'noopener');
    }));
    buttonRow.appendChild(status);
    resize();
  }

  function resize() {
    if (!canvas) return;
    var frameEl = canvas.parentNode;
    W = frameEl.clientWidth;
    var extra = buttonRow && buttonRow.childNodes.length ? 80 : 20;
    H = Math.round(Math.min(640, Math.max(440, window.innerHeight * 0.96 - extra)));
    dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.height = H + 'px';
  }

  function startPlaying() {
    state.phase = 'play';
    state.idle = 0;
  }

  function restart() {
    state = newState();
    fillBoard();
    buttonRow.innerHTML = '';
    resize();
    startPlaying();
  }

  function open() {
    if (overlay) return;
    injectStyles();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    overlay = document.createElement('div');
    overlay.id = 'binGameOverlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Metagenome Binner game');
    var frameEl = document.createElement('div');
    frameEl.className = 'bg-frame';
    canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    ctx = canvas.getContext('2d');
    buttonRow = document.createElement('div');
    buttonRow.className = 'bg-buttons';
    var closeBtn = makeButton('bg-close', '\u00d7', close);
    closeBtn.setAttribute('aria-label', 'Close game');
    frameEl.appendChild(closeBtn);
    frameEl.appendChild(canvas);
    frameEl.appendChild(buttonRow);
    overlay.appendChild(frameEl);
    overlay.addEventListener('pointerdown', function(ev) { if (ev.target === overlay) close(); });
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    document.body.appendChild(overlay);
    state = newState();
    fillBoard();
    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('keydown', onKey, true);
    lastTime = performance.now();
    rafId = requestAnimationFrame(frame);
  }

  function close() {
    if (!overlay) return;
    cancelAnimationFrame(rafId);
    window.removeEventListener('resize', resize);
    window.removeEventListener('keydown', onKey, true);
    overlay.parentNode.removeChild(overlay);
    overlay = canvas = ctx = buttonRow = null;
    state = null;
  }

  window.martiBinGame = {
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
