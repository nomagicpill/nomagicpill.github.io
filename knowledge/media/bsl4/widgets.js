/*
 * Figures and calculators for the BSL-4 explainer.
 *
 * Each widget mounts into a <div data-widget="name"> inside a topic when the
 * topic opens and is destroyed when it closes, so only what is on screen
 * runs. Facts are never typed here: widgets read them from the tables and
 * lists in the page (class b4-src), which is also what a reader without
 * JavaScript sees. Colours come from CSS tokens. Becomes BSL4.widgets.
 */
(function (B4) {
'use strict';
const { cssVar } = window.Explainer;
const sim = B4.sim;
const { clamp, lerp } = sim;

/* ----------------------------------------------------------------------------
 * Registry, events, ticking
 * ------------------------------------------------------------------------- */

const REG = {};
let active = [];

function mount(type, host, ctx) {
  const make = REG[type];
  if (!make) { console.warn('No widget called ' + type); return null; }
  host.innerHTML = '';
  const w = make(host, ctx) || {};
  active.push(w);
  return {
    destroy() {
      active = active.filter((x) => x !== w);
      if (w.destroy) w.destroy();
      host.innerHTML = '';
    },
  };
}
function emit(type, data) { for (const w of active.slice()) if (w.on) w.on(type, data); }
let acc = 0;
function tick(dt, ctx) {
  acc += dt;
  if (acc < 0.12) return;
  acc = 0;
  for (const w of active) if (w.slow) w.slow(ctx);
}

/* ----------------------------------------------------------------------------
 * Small DOM helpers
 * ------------------------------------------------------------------------- */

function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const k in attrs) {
    if (k === 'class') e.className = attrs[k];
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), attrs[k]);
    else if (attrs[k] !== undefined && attrs[k] !== null) e.setAttribute(k, attrs[k]);
  }
  for (const c of kids) if (c !== undefined && c !== null) e.append(c);
  return e;
}
const NS = 'http://www.w3.org/2000/svg';
function sv(tag, attrs = {}, text) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (text !== undefined) e.textContent = text;
  return e;
}
const btn = (label, onclick, cls = 'xp-btn') => el('button', { class: cls, type: 'button', onclick }, label);
const cap = (text) => el('div', { class: 'xp-caption' }, text);
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

// One-of-many chips.
function choices(list, start, onPick, label) {
  const box = el('div', { class: 'xp-controls', role: 'group', 'aria-label': label });
  const items = list.map(([value, text]) => {
    const c = btn(text, () => pick(value), 'xp-chip');
    c.dataset.value = value;
    box.append(c);
    return c;
  });
  function pick(v, quiet) {
    for (const c of items) c.setAttribute('aria-pressed', String(c.dataset.value === String(v)));
    if (!quiet) onPick(v);
  }
  pick(start, true);
  box.pick = pick;
  return box;
}

function slider(label, { min, max, step, value, fmt, oninput }) {
  const out = el('output', {}, fmt(value));
  const id = 'w' + Math.random().toString(36).slice(2, 8);
  const input = el('input', { type: 'range', id, min, max, step, value });
  input.addEventListener('input', () => { out.textContent = fmt(Number(input.value)); oninput(Number(input.value)); });
  const box = el('div', { class: 'xp-field' }, el('label', { for: id }, label + ' ', out), input);
  box.input = input;
  return box;
}

const readout = (label) => { const v = el('b', {}, '–'); return { box: el('div', {}, el('span', {}, label), v), v }; };

// A page table the figure draws from: hidden in the app unless asked for.
function tableToggle(sel) {
  const t = $(sel);
  if (!t) return null;
  const wrap = t.closest('.b4-src') || t;
  const c = btn('Show the table', () => {
    const on = wrap.classList.toggle('show');
    c.textContent = on ? 'Hide the table' : 'Show the table';
    c.setAttribute('aria-expanded', String(on));
  }, 'xp-chip');
  c.setAttribute('aria-expanded', 'false');
  wrap.classList.remove('show');
  return c;
}

function tipFor(host) {
  const t = el('div', { class: 'b4-tip', hidden: '' });
  host.classList.add('b4-host');
  host.append(t);
  return {
    show(html, x, y) {
      t.innerHTML = html;
      t.hidden = false;
      const w = t.offsetWidth, W = host.clientWidth;
      t.style.left = clamp(x - w / 2, 4, W - w - 4) + 'px';
      t.style.top = Math.max(2, y - t.offsetHeight - 10) + 'px';
    },
    hide() { t.hidden = true; },
  };
}
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

/* ----------------------------------------------------------------------------
 * A line chart: axes, series drawn from functions, reference marks, crosshair
 * ------------------------------------------------------------------------- */

function lineChart(host, o) {
  const W = 430, H = o.h || 230, p = Object.assign({ l: 46, r: 14, t: 14, b: 34 }, o.pad);
  const s = sv('svg', { viewBox: `0 0 ${W} ${H}`, class: 'b4-chart', role: 'img', 'aria-label': o.alt });
  host.append(s);
  const tip = tipFor(host);
  const f = (a) => (a.log ? Math.log10 : (v) => v);
  const X = (v) => { const g = f(o.x); return lerp(p.l, W - p.r, (g(v) - g(o.x.min)) / (g(o.x.max) - g(o.x.min))); };
  const Y = (v) => { const g = f(o.y); return lerp(H - p.b, p.t, (g(Math.max(v, o.y.min)) - g(o.y.min)) / (g(o.y.max) - g(o.y.min))); };
  const inv = (px) => { const g = f(o.x), u = clamp((px - p.l) / (W - p.r - p.l), 0, 1), v = lerp(g(o.x.min), g(o.x.max), u); return o.x.log ? Math.pow(10, v) : v; };
  const under = sv('g'), lines = sv('g'), over = sv('g');
  s.append(under, lines, over);
  for (const [v, t] of o.y.ticks) {
    under.append(sv('line', { x1: p.l, x2: W - p.r, y1: Y(v), y2: Y(v), class: 'grid' }), sv('text', { x: p.l - 6, y: Y(v) + 4, class: 'dim end' }, t));
  }
  under.append(sv('line', { x1: p.l, x2: W - p.r, y1: H - p.b, y2: H - p.b, class: 'axis' }));
  for (const [v, t] of o.x.ticks) under.append(sv('text', { x: X(v), y: H - p.b + 15, class: 'dim mid' }, t));
  under.append(sv('text', { x: (p.l + W - p.r) / 2, y: H - 4, class: 'dim mid' }, o.x.label));
  const cross = sv('line', { y1: p.t, y2: H - p.b, class: 'cross', visibility: 'hidden' });
  s.append(cross);
  let series = [];
  const api = {
    X, Y, over, svg: s,
    draw(list) {
      series = list;
      lines.replaceChildren();
      for (const q of list) {
        // Where the curve is off the bottom of the chart, lift the pen.
        let d = '', on = false;
        for (let i = 0; i <= 320; i++) {
          const x = inv(lerp(p.l, W - p.r, i / 320)), y = q.fn(x);
          if (y < o.y.min) { on = false; continue; }
          d += (on ? 'L' : 'M') + X(x).toFixed(1) + ' ' + Y(Math.min(y, o.y.max)).toFixed(1);
          on = true;
        }
        lines.append(sv('path', { d, class: 'line ' + q.cls }));
      }
    },
  };
  s.addEventListener('pointermove', (e) => {
    const r = s.getBoundingClientRect(), k = W / r.width, px = (e.clientX - r.left) * k;
    if (px < p.l - 6 || px > W - p.r + 6) { leave(); return; }
    const x = inv(px);
    cross.setAttribute('x1', X(x)); cross.setAttribute('x2', X(x)); cross.setAttribute('visibility', 'visible');
    tip.show(o.tip(x, series), X(x) / k + s.offsetLeft, Math.min(...series.map((q) => Y(clamp(q.fn(x), o.y.min, o.y.max)))) / k + (s.getBoundingClientRect().top - host.getBoundingClientRect().top));
  });
  const leave = () => { tip.hide(); cross.setAttribute('visibility', 'hidden'); };
  s.addEventListener('pointerleave', leave);
  return api;
}
const key = (list) => el('div', { class: 'xp-legend' }, ...list.map(([cls, text]) => el('span', {}, el('i', { class: 'b4-key ' + cls }), text)));

/* ----------------------------------------------------------------------------
 * Pressure staircase for the readouts panel
 * ------------------------------------------------------------------------- */

const STAIRS = [['Hall', 'corridor'], ['Change', 'change'], ['Shower', 'shower'], ['Suits', 'suit'], ['Chem', 'chemA'], ['Lab', 'lab'], ['Animals', 'animal']];
function drawCascade(c, b) {
  const dpr = Math.min(2, window.devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight;
  if (w < 8 || h < 8) return;
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
  const g = c.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  const vals = STAIRS.map(([, id]) => b.zoneOf[id].shown);
  const lo = Math.min(-140, ...vals), hi = Math.max(20, ...vals);
  const top = 14, bot = h - 4, Y = (P) => lerp(top, bot, (hi - P) / (hi - lo));
  const n = STAIRS.length, cw = w / n;
  g.font = '9.5px Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  const ink = cssVar('--xp-ink-3'), bad = cssVar('--xp-critical-mark'), axis = cssVar('--xp-axis');
  STAIRS.forEach(([name], i) => {
    const P = vals[i], y0 = Y(0), y1 = Y(P), x = i * cw + 1;
    g.fillStyle = P > 1 ? bad : B4.scene ? B4.scene.pressureColor(P) : axis;
    g.fillRect(x, Math.min(y0, y1), cw - 2, Math.max(1.5, Math.abs(y1 - y0)));
    g.fillStyle = ink;
    g.fillText(name, x + cw / 2 - 1, 9);
  });
  g.strokeStyle = axis;
  g.beginPath(); g.moveTo(0, Math.round(Y(0)) + 0.5); g.lineTo(w, Math.round(Y(0)) + 0.5); g.stroke();
}

/* ----------------------------------------------------------------------------
 * The four levels, one at a time (reads #level-table)
 * ------------------------------------------------------------------------- */

REG.levels = (host, ctx) => {
  const rows = $$('#level-table tbody tr').map((tr) => ({ name: tr.cells[0].textContent.trim(), cells: Array.from(tr.cells).slice(1) }));
  const list = el('dl', { class: 'b4-levels' });
  const pick = choices([['1', 'BSL-1'], ['2', 'BSL-2'], ['3', 'BSL-3'], ['4', 'BSL-4']], host.dataset.level || '4', (v) => show(v, true), 'Biosafety level');
  host.append(pick, list, el('div', { class: 'xp-controls' }, tableToggle('#level-table')));
  function show(v, move) {
    const n = Number(v);
    list.replaceChildren(...rows.map((r) => {
      const c = r.cells[n - 1], added = c.hasAttribute('data-new');
      return el('div', { class: added ? 'new' : '' }, el('dt', {}, r.name), el('dd', {}, c.textContent.trim(), added ? el('em', {}, ' new at this level') : null));
    }));
    if (move) ctx.focusOn('levels:bsl' + n);
  }
  show(host.dataset.level || '4');
};

/* ----------------------------------------------------------------------------
 * Guess the level (reads #quiz-table)
 * ------------------------------------------------------------------------- */

REG.quiz = (host) => {
  const qs = $$('#quiz-table tbody tr').map((tr) => ({ q: tr.cells[0].textContent.trim(), a: tr.dataset.answer, level: tr.cells[1].textContent.trim(), why: tr.cells[2].innerHTML }));
  let i = 0, right = 0, done = false;
  const head = el('div', { class: 'b4-quiz-head' }), q = el('p', { class: 'b4-quiz-q' }), say = el('div', { class: 'b4-quiz-a', role: 'status' });
  const row = el('div', { class: 'xp-controls' }), next = btn('Next', () => { i = (i + 1) % qs.length; if (i === 0) right = 0; ask(); }, 'xp-btn xp-primary');
  const bs = ['1', '2', '3', '4'].map((n) => { const x = btn('BSL-' + n, () => answer(n)); row.append(x); return x; });
  host.append(head, q, row, say, el('div', { class: 'xp-controls' }, next, tableToggle('#quiz-table')));
  function ask() {
    done = false;
    head.textContent = `${i + 1} of ${qs.length} · ${right} right so far`;
    q.textContent = qs[i].q;
    say.textContent = '';
    next.hidden = true;
    for (const x of bs) { x.disabled = false; x.removeAttribute('data-mark'); }
  }
  function answer(n) {
    if (done) return;
    done = true;
    const ok = n === qs[i].a;
    if (ok) right++;
    bs.forEach((x, k) => { x.disabled = true; if (String(k + 1) === qs[i].a) x.dataset.mark = 'right'; else if (String(k + 1) === n) x.dataset.mark = 'wrong'; });
    say.innerHTML = `<b>${ok ? '✓ Right' : '✕ Not quite'}: ${esc(qs[i].level)}.</b> ${qs[i].why}`;
    head.textContent = `${i + 1} of ${qs.length} · ${right} right so far`;
    next.textContent = i === qs.length - 1 ? 'Start again' : 'Next';
    next.hidden = false;
  }
  ask();
};

/* ----------------------------------------------------------------------------
 * How deadly, and what level (reads #agent-table)
 * ------------------------------------------------------------------------- */

REG.fatality = (host, ctx) => {
  const rows = $$('#agent-table tbody tr[data-hi]').map((tr) => ({
    name: tr.cells[0].textContent.trim(), lo: Number(tr.dataset.lo), hi: Number(tr.dataset.hi), text: tr.cells[3].textContent.trim(), topic: tr.dataset.topic, other: tr.dataset.other,
  })).sort((a, c) => c.hi - a.hi || c.lo - a.lo);
  const W = 430, rh = 21, L = 128, R = 40, H = rows.length * rh + 34;
  const s = sv('svg', { viewBox: `0 0 ${W} ${H}`, class: 'b4-chart', role: 'group', 'aria-label': 'Share of known cases that died, by virus' });
  const X = (v) => lerp(L, W - R, v / 100);
  for (const v of [0, 25, 50, 75, 100]) s.append(sv('line', { x1: X(v), x2: X(v), y1: 4, y2: H - 28, class: v ? 'grid' : 'axis' }), sv('text', { x: X(v), y: H - 14, class: 'dim mid' }, v + '%'));
  const tip = tipFor(host);
  rows.forEach((r, i) => {
    const y = 6 + i * rh, g = sv('g', { class: 'b4-row' + (r.topic ? ' link' : ''), tabindex: '0', role: r.topic ? 'link' : 'img', 'aria-label': `${r.name}: ${r.text}` });
    g.append(sv('rect', { x: 0, y, width: W, height: rh, class: 'hit' }), sv('text', { x: L - 8, y: y + 15, class: 'end' }, r.name));
    const x0 = X(r.lo), x1 = Math.max(X(r.hi), x0 + 8);
    g.append(sv('rect', { x: r.hi - r.lo < 2 ? x1 - 8 : x0, y: y + 6, width: r.hi - r.lo < 2 ? 8 : x1 - x0, height: 9, rx: 4, class: r.other ? 'bar other' : 'bar' }));
    if (r.other) g.append(sv('text', { x: W - 2, y: y + 15, class: 'dim end' }, r.other));
    const over = () => tip.show(`<b>${esc(r.name)}</b><br>${esc(r.text)}`, (X((r.lo + r.hi) / 2) / W) * s.clientWidth, (y / H) * s.clientHeight + s.getBoundingClientRect().top - host.getBoundingClientRect().top);
    g.addEventListener('pointerenter', over); g.addEventListener('focus', over);
    g.addEventListener('pointerleave', tip.hide); g.addEventListener('blur', tip.hide);
    const go = () => { if (r.topic) ctx.EXP.open(r.topic); };
    g.addEventListener('click', go);
    g.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    s.append(g);
  });
  host.prepend(s);
  host.append(key([['s1', 'needs BSL-4 (US)'], ['mute', 'handled at BSL-2']]), cap('Share of known cases that died, lowest to highest figure quoted. Click a virus to read about it.'), el('div', { class: 'xp-controls' }, tableToggle('#agent-table')));
};

/* ----------------------------------------------------------------------------
 * HEPA filters: how much gets through, by particle size
 * ------------------------------------------------------------------------- */

const pct = (x) => (x >= 0.01 ? (x * 100).toFixed(1) + '%' : x >= 1e-5 ? (x * 100).toPrecision(2) + '%' : '');
const oneIn = (x) => (x <= 1e-15 ? 'fewer than 1 in a quadrillion' : '1 in ' + Number((1 / x).toPrecision(2)).toLocaleString());

REG.hepa = (host) => {
  const box = el('div');
  host.append(box);
  const chart = lineChart(box, {
    h: 250, alt: 'Fraction of particles passing a HEPA filter against particle size, on log scales. The curve peaks near 0.2 micrometers and falls away on both sides.',
    x: { log: true, min: 0.01, max: 3, label: 'particle size, micrometers', ticks: [[0.01, '0.01'], [0.03, '0.03'], [0.1, '0.1'], [0.3, '0.3'], [1, '1'], [3, '3']] },
    y: { log: true, min: 1e-10, max: 1, ticks: [[1, 'all'], [1e-2, '1 in 100'], [1e-4, '10,000'], [1e-6, '1 million'], [1e-8, '100 m'], [1e-10, '10 bn']] },
    pad: { l: 56 },
    tip: (x, ss) => `<b>${x < 0.1 ? Math.round(x * 1000) + ' nm' : x.toPrecision(2) + ' µm'}</b><br>` + ss.map((q) => `${q.name}: ${oneIn(q.fn(x))}`).join('<br>'),
  });
  const mark = (x, y, t, dy, anchor) => chart.over.append(sv('circle', { cx: chart.X(x), cy: chart.Y(y), r: 4.5, class: 'dot' }), sv('text', { x: chart.X(x) + (anchor === 'end' ? -8 : 8), y: chart.Y(y) + dy, class: anchor || '' }, t));
  const worst = sim.mostPenetrating();
  const pick = choices([['1', 'One filter'], ['2', 'Two in a row'], ['why', 'Why it works']], '2', draw, 'What to show');
  const lg = el('div');
  host.append(lg, pick);
  function draw(v) {
    chart.over.replaceChildren();
    const one = { name: 'one filter', cls: 's1', fn: (x) => sim.penetration(x, 1) }, two = { name: 'two filters', cls: 's2', fn: (x) => sim.penetration(x, 2) };
    if (v === 'why') {
      chart.draw([one, { name: 'jitter alone', cls: 's2', fn: (x) => sim.penetrationBy(x).diffusion }, { name: 'touching a fiber alone', cls: 's3', fn: (x) => sim.penetrationBy(x).interception }]);
      lg.replaceChildren(key([['s1', 'both together'], ['s2', 'caught only by jittering'], ['s3', 'caught only by brushing a fiber']]));
    } else {
      chart.draw(v === '2' ? [one, two] : [one]);
      lg.replaceChildren(v === '2' ? key([['s1', 'one filter'], ['s2', 'two in a row']]) : '');
    }
    mark(0.3, sim.penetration(0.3), '0.3 µm, the test size', -6);
    mark(worst.d, worst.p, 'worst case', -8, 'end');
  }
  draw('2');
};

/* ----------------------------------------------------------------------------
 * Air changes: how fast a room clears
 * ------------------------------------------------------------------------- */

REG.clearance = (host) => {
  let ach = 12;
  const box = el('div');
  const a = readout('90% gone'), c = readout('99% gone'), d = readout('99.9% gone');
  const chart = lineChart(box, {
    h: 200, alt: 'Airborne material remaining against time for the chosen air change rate',
    x: { min: 0, max: 60, label: 'minutes after the release', ticks: [[0, '0'], [15, '15'], [30, '30'], [45, '45'], [60, '60']] },
    y: { log: true, min: 1e-4, max: 1, ticks: [[1, '100%'], [0.1, '10%'], [0.01, '1%'], [0.001, '0.1%'], [1e-4, '0.01%']] },
    tip: (x, s) => `<b>${Math.round(x)} min</b><br>${pct(s[0].fn(x)) || 'under 0.001%'} left`,
  });
  const set = (v) => {
    ach = v;
    chart.draw([{ name: 'left in the air', cls: 's1', fn: (m) => Math.exp((-ach * m) / 60) }]);
    for (const [r, f] of [[a, 0.9], [c, 0.99], [d, 0.999]]) r.v.textContent = Math.round(sim.clearanceMinutes(ach, f)) + ' min';
  };
  host.append(slider('Air changes an hour', { min: 2, max: 20, step: 1, value: ach, fmt: String, oninput: set }), box, el('div', { class: 'b4-readouts' }, a.box, c.box, d.box), cap('Assumes the air mixes perfectly. Real rooms have dead corners, so real clearances take longer.'));
  set(ach);
};

/* ----------------------------------------------------------------------------
 * Heat kill
 * ------------------------------------------------------------------------- */

REG.heat = (host) => {
  let T = 121;
  const need = (t, logs) => (logs * sim.SPORE.D121) / Math.pow(10, (t - 121.1) / sim.SPORE.z);
  const dur = (m) => (m < 1 / 60 ? 'under a second' : m < 1.5 ? Math.round(m * 60) + ' seconds' : m < 120 ? Math.round(m) + ' minutes' : m < 60 * 48 ? Math.round(m / 60) + ' hours' : Math.round(m / 1440).toLocaleString() + ' days');
  const box = el('div');
  const a = readout('to leave 1 spore in a million'), c = readout('to leave 1 in a trillion');
  const chart = lineChart(box, {
    h: 210, alt: 'Minutes needed to kill heat-resistant spores against temperature; ten degrees hotter is ten times faster',
    x: { min: 95, max: 160, label: 'temperature, °C', ticks: [[100, '100'], [110, '110'], [121, '121'], [130, '130'], [140, '140'], [150, '150'], [160, '160']] },
    y: { log: true, min: 1e-3, max: 1e4, ticks: [[1e-3, '0.06 s'], [1 / 60, '1 s'], [1, '1 min'], [60, '1 hour'], [1440, '1 day']] },
    pad: { l: 52 },
    tip: (x, s) => `<b>${Math.round(x)} °C</b><br>${dur(s[0].fn(x))} for a trillion-fold kill`,
  });
  chart.draw([{ name: 'trillion-fold kill', cls: 's1', fn: (t) => need(t, 12) }]);
  const dot = sv('circle', { r: 5.5, class: 'dot' });
  chart.over.append(dot);
  const set = (t) => {
    T = t;
    a.v.textContent = dur(need(T, 6)); c.v.textContent = dur(need(T, 12));
    dot.setAttribute('cx', chart.X(T)); dot.setAttribute('cy', chart.Y(need(T, 12)));
  };
  host.append(slider('Temperature', { min: 96, max: 160, step: 1, value: T, fmt: (v) => v + ' °C', oninput: set }), box, el('div', { class: 'b4-readouts two' }, a.box, c.box), cap('Calculated for Geobacillus spores, the toughest standard test organism, using textbook values (1.5 minutes per tenfold kill at 121 °C, ten times faster for each 10 °C). Viruses die far sooner.'));
  set(T);
};

/* ----------------------------------------------------------------------------
 * A hole in the suit
 * ------------------------------------------------------------------------- */

REG.suitleak = (host) => {
  const s = { hole: 6, pa: 250, lpm: 350 };
  const v = readout('air rushing out of the hole'), need = readout('air lost through it'), left = readout('pressure left inside');
  const say = el('p', { class: 'b4-say', role: 'status' });
  const meter = el('i'), bar = el('div', { class: 'b4-meter' }, meter);
  const set = () => {
    const r = sim.suitLeak(s.lpm, s.pa, s.hole);
    v.v.textContent = s.hole ? r.v.toFixed(0) + ' m/s' : 'no hole';
    need.v.textContent = s.hole ? Math.round(r.need) + ' L/min' : '0 L/min';
    left.v.textContent = Math.round(r.hold) + ' Pa';
    meter.style.width = clamp((r.need / s.lpm) * 100, 0, 100) + '%';
    say.textContent = !s.hole ? 'The suit is sound.' : r.hold >= s.pa - 0.5
      ? `The hose keeps up: this hole takes ${Math.round((r.need / s.lpm) * 100)}% of the supply, and everything flows outward.`
      : `The hole now takes the whole supply, so the suit sags. The flow is still outward at ${r.v.toFixed(1)} m/s, for as long as the hose stays connected.`;
  };
  const sl = (label, k, o) => slider(label, Object.assign(o, { value: s[k], oninput: (x) => { s[k] = x; set(); } }));
  host.append(
    sl('Hole, across', 'hole', { min: 0, max: 40, step: 1, fmt: (x) => x + ' mm' }),
    sl('Air supply', 'lpm', { min: 140, max: 515, step: 5, fmt: (x) => x + ' L/min' }),
    sl('Pressure in the suit', 'pa', { min: 50, max: 1000, step: 10, fmt: (x) => x + ' Pa' }),
    bar, el('div', { class: 'b4-readouts' }, v.box, need.box, left.box), say,
    cap('A simple orifice calculation. The supply range is what two published suit specifications cover. No published figure for the pressure inside a worn suit turned up, so that slider is a guess.'));
  set();
};

/* ----------------------------------------------------------------------------
 * The floor plan, live: pressures by colour, doors you can click
 * ------------------------------------------------------------------------- */

const TINY = { chemA: 'Chem.', chemB: 'Chem.' };   // too small for a full name
const SHORT = { corridor: 'Buffer corridor', change: 'Change', shower: 'Shower', suit: 'Suit room', chemA: 'Chem. shower', chemB: 'Chem. shower', lab: 'Suit laboratory', store: 'Storage', animal: 'Animal room', proc: 'Procedure', waste: 'Waste', airlock: 'Fumigation', cabEntry: 'Change', cabLab: 'Cabinet lab' };
REG.plan = (host, ctx) => {
  const crop = host.dataset.crop === 'chem';
  const [x0, z0, x1, z1] = crop ? [-11.6, 1.4, 4.2, 10.6] : [-21, -13, 21, 13];
  const k = crop ? 27 : 10.2;
  const s = sv('svg', { viewBox: `${x0 * k} ${z0 * k} ${(x1 - x0) * k} ${(z1 - z0) * k}`, class: 'b4-chart b4-plan', role: 'group', 'aria-label': 'Floor plan of the containment level with live pressures' });
  const cells = sim.ROOMS.map((r) => {
    const q = sv('rect', { x: r.x1 * k, y: r.z1 * k, width: (r.x2 - r.x1) * k, height: (r.z2 - r.z1) * k, class: 'room' });
    s.append(q);
    const w = (r.x2 - r.x1) * k, tall = w < 46 && !r.ring;
    const cx = r.ring ? 0 : r.cx * k, cy = r.ring ? 11.6 * k : r.cz * k;
    const t = sv('text', { x: cx, y: cy, class: 'mid name', transform: tall ? `rotate(-90 ${cx} ${cy})` : '' });
    const n = sv('tspan', { x: cx, dy: r.ring ? 3 : -2 }, (!crop && TINY[r.id]) || SHORT[r.id]), p = sv('tspan', r.ring ? { dx: 8, class: 'num' } : { x: cx, dy: 13, class: 'num' });
    t.append(n, p);
    return { r, q, t, p };
  });
  for (const c of cells) s.append(c.t);
  const say = el('p', { class: 'b4-say', role: 'status' }, crop ? 'Open one door, then try the other.' : 'Click a door (the small bars) to open or close it.');
  const doors = sim.DOORS.map((d) => {
    const L = 1.3 * k, z = d.axis === 'z', name = `Door, ${sim.ROOM[d.a].name.toLowerCase()} to ${sim.ROOM[d.b].name.toLowerCase()}`;
    const g = sv('g', { class: 'door', tabindex: '0', role: 'button', 'aria-label': name });
    g.append(sv('rect', { x: d.x * k - 9, y: d.z * k - 9, width: 18, height: 18, class: 'hit' }), sv('rect', { x: d.x * k - (z ? 2.6 : L / 2), y: d.z * k - (z ? L / 2 : 2.6), width: z ? 5.2 : L, height: z ? L : 5.2, rx: 2, class: 'leaf' }));
    const flip = () => {
      const l = ctx.b.linkOf[d.id], want = l.want < 0.5, ok = ctx.b.request(d.id, want);
      if (!ok) { g.classList.remove('no'); void g.getBoundingClientRect(); g.classList.add('no'); }
      say.textContent = ok ? `${name}: ${want ? 'opening. The two rooms are about to share one pressure.' : 'closing.'}` : `${name}: refused. Its partner is open, and the interlock allows only one at a time.`;
      slow();
    };
    g.addEventListener('click', flip);
    g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); } });
    s.append(g);
    return { d, g };
  });
  host.append(s, say, el('div', { class: 'xp-controls' }, btn('Close every door', () => { ctx.b.closeAll(); say.textContent = 'All doors closing.'; }, 'xp-chip')));
  function slow() {
    for (const c of cells) {
      const P = ctx.b.zoneOf[c.r.id].shown;
      c.q.style.fill = P > 1 ? 'var(--xp-critical-mark)' : B4.scene.pressureColor(P);
      c.t.style.fill = P < -48 || P > 1 ? '#fff' : '#14202b';
      const txt = ctx.pa(P);
      if (c.p.textContent !== txt) c.p.textContent = txt;
    }
    for (const { d, g } of doors) g.dataset.open = ctx.b.linkOf[d.id].open > 0.3 ? '1' : '0';
  }
  slow();
  return { slow, destroy() { ctx.b.closeAll(); } };
};

/* ----------------------------------------------------------------------------
 * Break it: switches for the building, with the lab's response beside them
 * ------------------------------------------------------------------------- */

REG.breaks = (host, ctx) => {
  const row = el('div', { class: 'xp-controls' });
  for (const k of host.dataset.keys.split(' ')) {
    const c = el('button', { class: 'xp-chip b4-break', type: 'button', 'data-break': k, 'aria-pressed': String(ctx.BREAKS[k].get()) }, ctx.BREAKS[k].label);
    row.append(c);
  }
  row.append(btn('Mend everything', ctx.fixAll, 'xp-chip'));
  const st = el('span', { class: 'xp-status' }), P = readout('Suit lab'), Q = readout('Exhaust airflow'), W = readout('Power'), Z = readout('Breathing air');
  host.append(el('div', { class: 'b4-lbl' }, 'Click to break it'), row, st, el('div', { class: 'b4-readouts four' }, P.box, Q.box, W.box, Z.box));
  const slow = () => {
    const s = ctx.b.status();
    st.textContent = s.text; st.dataset.level = String(s.level);
    P.v.textContent = ctx.pa(ctx.b.zoneOf.lab.shown);
    Q.v.textContent = Math.round(ctx.b.fexh * 100) + '%';
    W.v.textContent = { utility: 'city', ups: 'batteries', generator: 'generator', none: 'none' }[ctx.b.power];
    Z.v.textContent = { compressor: 'compressors', receiver: 'tank', bank: 'bottles', none: 'none' }[ctx.b.air.source];
  };
  slow();
  return { slow };
};

/* ----------------------------------------------------------------------------
 * Layers of defence (reads the lists in #routes)
 * ------------------------------------------------------------------------- */

REG.layers = (host) => {
  const routes = $$('#routes > div').map((d) => ({ id: d.dataset.route, title: $('h4', d).textContent, items: $$('li', d).map((li) => li.innerHTML) }));
  let r = routes[0], down = new Set();
  const list = el('ol', { class: 'b4-layers' }), say = el('p', { class: 'b4-say', role: 'status' });
  host.append(choices(routes.map((x) => [x.id, x.title]), r.id, (v) => { r = routes.find((x) => x.id === v); down = new Set(); draw(); }, 'Way out'), el('div', { class: 'b4-end' }, 'The virus'), list, el('div', { class: 'b4-end' }, 'The street'), say);
  function draw() {
    list.replaceChildren(...r.items.map((h, i) => {
      const x = el('button', { type: 'button', 'aria-pressed': String(down.has(i)), onclick: () => { if (down.has(i)) down.delete(i); else down.add(i); draw(); list.children[i].firstChild.focus(); } });
      x.innerHTML = `<span>${h}</span><i>${down.has(i) ? '✕ failed' : '✓ holding'}</i>`;
      return el('li', {}, x);
    }));
    const n = r.items.length - down.size;
    say.textContent = !down.size ? `${n} barriers. Click one to make it fail.` : n ? `${down.size} failed. ${n} still ${n === 1 ? 'stands' : 'stand'} between the virus and the street.` : `It took ${r.items.length} separate failures at once to open a way out.`;
  }
  draw();
};

/* ----------------------------------------------------------------------------
 * World map (reads #labs-table; land.js has the coastlines)
 * ------------------------------------------------------------------------- */

const REGION = { world: [-128, -48, 180, 74], americas: [-125, -40, -35, 62], europe: [-12, 35, 45, 62], asia: [65, -45, 155, 58] };
let landRings = null;
function land() {
  if (landRings) return landRings;
  landRings = (B4.land || '').split(' ').filter(Boolean).map((t) => {
    const out = []; let i = 0, x = 0, y = 0;
    const n = () => { let r = 0, s = 0, b; do { b = t.charCodeAt(i++) - 63; r |= (b & 31) << s; s += 5; } while (b >= 32); return r & 1 ? ~(r >> 1) : r >> 1; };
    while (i < t.length) { x += n(); y += n(); out.push([x / 10, y / 10]); }
    return out;
  });
  return landRings;
}

REG.map = (host) => {
  const labs = $$('#labs-table tbody tr').map((tr) => ({ name: tr.cells[0].textContent.trim(), place: tr.cells[1].textContent.trim(), status: tr.cells[2].textContent.trim(), note: tr.cells[3].innerHTML, lat: Number(tr.dataset.lat), lon: Number(tr.dataset.lon), on: tr.dataset.on === '1' }));
  const box = el('div', { class: 'b4-map' }), c = el('canvas', { role: 'img', 'aria-label': 'Map of the world’s BSL-4 laboratories; the table lists the same places' });
  box.append(c);
  const tip = tipFor(box), say = el('div', { class: 'b4-say b4-lab', role: 'status' });
  let region = 'world', hot = null, sel = null, pts = [];
  host.append(choices([['world', 'World'], ['americas', 'Americas'], ['europe', 'Europe'], ['asia', 'Asia and Australia']], region, (v) => { region = v; draw(); }, 'Region'), box, key([['disc', 'working'], ['ring', 'planned, unfinished or not running']]), say, el('div', { class: 'xp-controls' }, tableToggle('#labs-table')));
  const show = (l) => { sel = l; say.innerHTML = l ? `<b>${esc(l.name)}</b>, ${esc(l.place)}. ${esc(l.status)}. ${l.note}` : 'Click a dot.'; draw(); };
  function draw() {
    const w = box.clientWidth;
    if (!w) return;
    const [lo0, la0, lo1, la1] = REGION[region], mid = Math.cos((((la0 + la1) / 2) * Math.PI) / 180), kx = region === 'world' ? 0.92 : mid;
    const h = Math.round((w * (la1 - la0)) / ((lo1 - lo0) * kx)), dpr = Math.min(2, window.devicePixelRatio || 1);
    c.style.height = h + 'px'; c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const X = (lon) => ((lon - lo0) / (lo1 - lo0)) * w, Y = (lat) => ((la1 - lat) / (la1 - la0)) * h;
    g.fillStyle = cssVar('--b4-land'); g.strokeStyle = cssVar('--xp-chart-bg'); g.lineWidth = 0.6;
    for (const r of land()) { g.beginPath(); r.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); g.closePath(); g.fill(); g.stroke(); }
    // Labs that share a town fan out round it.
    const at = {}, R = region === 'world' ? 3.6 : 5.5;
    pts = labs.map((l) => { const id = Math.round(X(l.lon) / R) + ',' + Math.round(Y(l.lat) / R), n = (at[id] = (at[id] || 0) + 1) - 1, a = n * 2.4; return { l, x: X(l.lon) + (n ? Math.cos(a) * R * 1.9 : 0), y: Y(l.lat) + (n ? Math.sin(a) * R * 1.9 : 0) }; });
    const mark = cssVar('--b4-s1'), bg = cssVar('--xp-chart-bg');
    for (const p of pts.slice().sort((a, b) => (a.l === sel || a.l === hot) - (b.l === sel || b.l === hot))) {
      const big = p.l === sel || p.l === hot, r = big ? R + 2.5 : R;
      g.beginPath(); g.arc(p.x, p.y, r + 1.4, 0, 7); g.fillStyle = bg; g.fill();
      g.beginPath(); g.arc(p.x, p.y, r - (p.l.on ? 0 : 0.8), 0, 7); g.fillStyle = p.l.on ? mark : bg; g.fill();
      if (!p.l.on) { g.strokeStyle = mark; g.lineWidth = 1.7; g.stroke(); }
    }
  }
  const near = (e) => { const r = c.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; let best = null, d = 16; for (const p of pts) { const q = Math.hypot(p.x - x, p.y - y); if (q < d) { d = q; best = p; } } return best; };
  c.addEventListener('pointermove', (e) => { const p = near(e); if ((p && p.l) !== hot) { hot = p ? p.l : null; draw(); } c.style.cursor = p ? 'pointer' : ''; if (p) tip.show(`<b>${esc(p.l.name)}</b><br>${esc(p.l.place)}`, p.x, p.y); else tip.hide(); });
  c.addEventListener('pointerleave', () => { hot = null; tip.hide(); draw(); });
  c.addEventListener('click', (e) => { const p = near(e); if (p) show(p.l); });
  show(null);
  const ro = new ResizeObserver(draw);
  ro.observe(box);
  return { on(t) { if (t === 'theme') draw(); }, destroy() { ro.disconnect(); } };
};

/* ----------------------------------------------------------------------------
 * Accidents on a time line (reads #incident-table)
 * ------------------------------------------------------------------------- */

REG.incidents = (host) => {
  const rows = $$('#incident-table tbody tr').map((tr) => ({ year: Number(tr.dataset.year), kind: tr.dataset.kind, when: tr.cells[0].textContent.trim(), where: tr.cells[1].textContent.trim(), what: tr.cells[2].innerHTML }));
  const W = 430, H = 132, lanes = { person: ['Someone hurt or exposed', 44], process: ['Building or paperwork failed', 98] };
  const s = sv('svg', { viewBox: `0 0 ${W} ${H}`, class: 'b4-chart', role: 'group', 'aria-label': 'Laboratory accidents by year' });
  const X = (y) => lerp(14, W - 14, (y - 1965) / (2028 - 1965));
  for (const [t, y] of Object.values(lanes)) s.append(sv('text', { x: 4, y: y - 20, class: 'dim' }, t), sv('line', { x1: 4, x2: W - 4, y1: y, y2: y, class: 'axis' }));
  for (let y = 1970; y <= 2020; y += 10) s.append(sv('text', { x: X(y), y: H - 4, class: 'dim mid' }, String(y)));
  let i = 0;
  const say = el('div', { class: 'b4-say b4-lab', role: 'status' });
  const used = {};
  const dots = rows.map((r, n) => {
    const id = r.kind + Math.round(X(r.year) / 9), up = (used[id] = (used[id] || 0) + 1) - 1;
    const g = sv('g', { class: 'b4-ev', tabindex: '0', role: 'button', 'aria-label': `${r.when}, ${r.where}` });
    const cy = lanes[r.kind][1] + (up % 2 ? 11 : up ? -11 : 0);
    g.append(sv('circle', { cx: X(r.year), cy, r: 11, class: 'hit' }), sv('circle', { cx: X(r.year), cy, r: 5.5, class: 'pt' }));
    g.addEventListener('click', () => go(n));
    g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(n); } });
    s.append(g);
    return g;
  });
  function go(n) {
    i = (n + rows.length) % rows.length;
    dots.forEach((d, k) => { d.dataset.on = k === i ? '1' : '0'; });
    say.innerHTML = `<b>${esc(rows[i].when)}, ${esc(rows[i].where.replace(/\.$/, ''))}.</b> ${rows[i].what}`;
  }
  host.append(s, say, el('div', { class: 'xp-controls' }, btn('◀ Earlier', () => go(i - 1), 'xp-chip'), btn('Later ▶', () => go(i + 1), 'xp-chip'), tableToggle('#incident-table')));
  go(0);
};

B4.widgets = { mount, emit, tick, drawCascade };
})(window.BSL4 = window.BSL4 || {});
