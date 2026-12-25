/*
 * The BSL-4 explainer: wires the building model (sim.js), the 3D stage
 * (scene.js, dioramas.js), the walk and drills (story.js), the figures
 * (widgets.js) and the explainer shell (js/explainer.js) together, and runs
 * the clock.
 *
 * Everything is a classic script, so the page works opened straight from disk.
 * three.js and the scene load only once WebGL is known to work; until then,
 * and if anything fails, the page stays a readable article.
 */
(function (B4) {
'use strict';
const { init: initExplainer, cssVar, onThemeChange, isDark } = window.Explainer;
const sim = B4.sim;
const story = B4.story;
const W = B4.widgets;

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const pa = (P) => (Math.abs(P) < 0.5 ? '0' : (P < 0 ? '−' : '+') + Math.abs(Math.round(P))) + ' Pa';

// Things in the building -> the topic each opens, and a closer view if the
// topic's own isn't the right one.
const TOPIC_OF = {
  gate: 'security', fence: 'security', lobby: 'security', dock: 'security', controlroom: 'power', generators: 'power', electrical: 'power',
  ln2: 'storage', store: 'storage', stacks: 'airhandling', intake: 'airhandling', supply: 'airhandling', fans: 'airhandling', hepa: 'hepa',
  chemtank: 'chemshower', chem: 'chemshower', change: 'journey', shower: 'journey', suitroom: 'suit', hot: 'hotlab', bsc: 'hotlab',
  animal: 'animals', proc: 'animals', cabinet: 'cabinetlab', corridor: 'shell', breathing: 'breathing', effluent: 'effluent',
  waste: 'waste', autoclave: 'waste', steam: 'effluent', airlock: 'fumigation', dunk: 'waste',
};
const VIEW_OF = {
  stacks: 'stacks', intake: 'stacks', supply: 'supply', fans: 'fans', controlroom: 'controlroom', electrical: 'electrical', generators: 'power',
  lobby: 'lobby', dock: 'dock', autoclave: 'autoclave', dunk: 'autoclave', change: 'change', shower: 'change', ln2: 'power',
};
const ROOM_OF = {
  change: 'change', shower: 'shower', suitroom: 'suit', chem: 'chemA', hot: 'lab', store: 'store', animal: 'animal', proc: 'proc',
  waste: 'waste', airlock: 'airlock', cabinet: 'cabLab', corridor: 'corridor',
};

/* ----------------------------------------------------------------------------
 * State
 * ------------------------------------------------------------------------- */

const b = new sim.Building();
const S = {
  show: { air: true, pressure: false, waste: false, breath: false, security: false, labels: true },
  auto: new Set(),          // overlays a topic or a story switched on, not the user
  spray: {},
  run: null,                // the walk or drill being played
  movers: [],
  keepOut: [],
};
const shown = (k) => S.show[k] || S.auto.has(k);

let scene = null;
let EXP = null;

/* ----------------------------------------------------------------------------
 * Overlays, breakages, doors
 * ------------------------------------------------------------------------- */

function setShow(key, on) {
  S.show[key] = on;
  if (!on) S.auto.delete(key);
  syncChips();
}
function setAuto(keys) {
  S.auto = new Set(keys || []);
  syncChips();
}

// Things that can fail. get: is it broken? set: break or mend it.
const BREAKS = {
  fanA: { label: 'Exhaust fan A', get: () => !b.fan[0].ok, set: (x) => { b.fan[0].ok = !x; } },
  fanB: { label: 'Exhaust fan B', get: () => !b.fan[1].ok, set: (x) => { b.fan[1].ok = !x; } },
  utility: { label: 'City power', get: () => !b.utility, set: (x) => { b.utility = !x; } },
  generator: { label: 'Generator', get: () => !b.gen.ok, set: (x) => { b.gen.ok = !x; } },
  interlock: { label: 'Supply interlock', get: () => !b.interlock, set: (x) => { b.interlock = !x; } },
  compressors: { label: 'Air compressors', get: () => !b.air.compressors[0] && !b.air.compressors[1], set: (x) => { b.air.compressors = [!x, !x]; } },
};
function breakIt(key, broken) { BREAKS[key].set(broken); syncChips(); W.emit('break', key); }
function fixAll() { b.reset(); S.spray = {}; syncChips(); W.emit('break', null); }

// Doors open for whoever is walking up to them, if the interlock allows it.
const autoDoors = new Set();
function runDoors(walkers) {
  for (const d of sim.DOORS) {
    let ahead = null, inWay = false;
    for (const w of walkers) {
      if (w.f !== 'lab') continue;
      const dist = Math.hypot(w.x - d.x, w.z - d.z);
      if (dist < 0.8) inWay = true;
      if (!w.next || dist > 1.8) continue;
      const [nx, nz] = w.next;
      const crosses = d.axis === 'z' ? (w.x - d.x) * (nx - d.x) < 0 && Math.abs(w.z - d.z) < 0.9 : (w.z - d.z) * (nz - d.z) < 0 && Math.abs(w.x - d.x) < 0.9;
      if (!crosses) continue;
      ahead = w;
      if (dist < 1.0 && b.linkOf[d.id].open < 0.7) w.blocked = true;
    }
    if (ahead) { if (b.request(d.id, true)) autoDoors.add(d.id); }
    else if (!inWay && autoDoors.has(d.id)) { b.request(d.id, false); autoDoors.delete(d.id); }
  }
}

/* ----------------------------------------------------------------------------
 * People: you, and the two workers a drill can send for a walk
 * ------------------------------------------------------------------------- */

const WALK = 2.6;
const A = {
  b,
  you(o) {
    const y = scene.people.you;
    y.on = true;
    y.f = o.f;
    y.x = o.at[0]; y.z = o.at[1];
    y.outfit = o.outfit || 'street';
    y.pose = o.pose || 'stand';
    y.face = o.face === undefined ? null : o.face;
    if (o.face !== undefined && !o.path) y.ry = o.face;
    y.hose = o.hose || null;
    y.lying = !!o.lying;
    if (y.lying) y.lyingNow = y.lyingNow || 0;
    y.path = (o.path || []).map(([x, z]) => [o.f, x, z]);
    y.pace = o.speed || WALK;
  },
  walk(who, path, then) {
    const o = scene.people[who];
    S.movers = S.movers.filter((m) => m.o !== o);
    S.movers.push({ o, path: path.map((p) => p.slice()), then, f: 'lab', x: o.p.group.position.x, z: o.p.group.position.z });
  },
  spray(key) { S.spray = { [key]: true }; },
};

function movePeople(dt) {
  const y = scene.people.you;
  const walkers = [];
  let me = null;
  if (y.on) { me = { f: y.f, x: y.x, z: y.z, next: y.path.length ? [y.path[0][1], y.path[0][2]] : null, blocked: false }; walkers.push(me); }
  for (const m of S.movers) { m.next = m.path[0] || null; m.blocked = false; walkers.push(m); }
  runDoors(walkers);
  if (me) y.speed = me.blocked ? 0 : y.pace;
  for (const m of S.movers) {
    const g = m.o.p.group;
    if (m.path.length) {
      m.o.pose = 'walk';
      if (!m.blocked) {
        const dx = m.path[0][0] - m.x, dz = m.path[0][1] - m.z, d = Math.hypot(dx, dz), st = 1.9 * dt;
        if (d <= st) { m.x = m.path[0][0]; m.z = m.path[0][1]; m.path.shift(); } else { m.x += (dx / d) * st; m.z += (dz / d) * st; }
        turn(g, Math.atan2(dx, dz), dt);
      } else m.o.pose = 'stand';
      g.position.set(m.x, 0, m.z);
      if (!m.path.length && m.then) {
        m.o.pose = m.then.pose || 'stand';
        if (m.then.spray) S.spray[m.then.spray] = true;
      }
    } else if (m.then && m.then.face !== undefined) turn(g, m.then.face, dt);
  }
}
function turn(g, a, dt) {
  let d = ((a - g.rotation.y + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  g.rotation.y += d * Math.min(1, dt * 8);
}
function sendHome() {
  for (const m of S.movers) {
    const [x, z, ry] = m.o.home;
    m.o.p.group.position.set(x, 0, z);
    m.o.p.group.rotation.y = ry;
    m.o.pose = 'work';
  }
  S.movers = [];
  const y = scene.people.you;
  y.on = false; y.path = []; y.lying = false; y.hose = null;
}

/* ----------------------------------------------------------------------------
 * Playing the walk and the drills
 * ------------------------------------------------------------------------- */

const captions = (id) => $$('#' + CSS.escape(id) + ' ol.b4-steps > li');

function startRun(id, at = 0) {
  const isWalk = id === 'journey';
  const steps = isWalk ? story.JOURNEY : (story.SCENARIO[id] || {}).beats;
  if (!steps || !steps.length) { endRun(); scene.focus('overview'); return; }
  endRun();
  fixAll();
  const lines = captions(id);
  if (lines.length !== steps.length) console.warn(`${id}: ${steps.length} steps but ${lines.length} captions`);
  S.run = { id, isWalk, steps, lines, i: -1, playing: !isWalk, t: 0, arrived: false };
  const sel = $('#k-scenario');
  sel.value = id;
  goTo(at);
}

function goTo(i) {
  const r = S.run;
  if (!r) return;
  i = sim.clamp(i, 0, r.steps.length - 1);
  // A drill's breakages build on one another, so going back means replaying.
  if (!r.isWalk && i <= r.i) { fixAll(); sendHome(); for (let k = 0; k < i; k++) if (r.steps[k].run) r.steps[k].run(A); }
  r.i = i;
  r.t = 0;
  r.arrived = false;
  const st = r.steps[i];
  S.spray = {};
  setAuto(st.show);
  if (r.isWalk) {
    A.you({ f: st.f, at: st.from, outfit: st.outfit, path: st.path });
    scene.setFloors(st.floors);
    scene.follow(true, st.cam);
  } else {
    if (st.run) st.run(A);
    scene.setSelected(null);
    scene.focus(st.view);
  }
  showStory();
  syncChips();
  W.emit('step', { id: r.id, i });
}

function tickRun(dt) {
  const r = S.run;
  if (!r) return;
  const st = r.steps[r.i];
  const y = scene.people.you;
  if (r.isWalk && !r.arrived && !y.path.length) {
    r.arrived = true;
    r.t = 0;
    const t = st.then || {};
    if (t.outfit) y.outfit = t.outfit;
    if (t.pose) y.pose = t.pose;
    if (t.face !== undefined) y.face = t.face;
    if (t.hose) y.hose = t.hose;
    if (t.spray) S.spray = { [t.spray]: true };
  }
  if (!r.playing) return;
  r.t += dt;
  // Long enough to read the caption, at an unhurried 15 characters a second.
  const read = (r.lines[r.i] ? r.lines[r.i].textContent.length : 100) / 15 + 2;
  const hold = Math.max(st.dur || 0, read);
  if ((!r.isWalk || r.arrived) && r.t > hold) {
    if (r.i < r.steps.length - 1) goTo(r.i + 1);
    else { r.playing = false; showStory(); }
  }
}

function endRun() {
  if (!S.run) return;
  S.run = null;
  sendHome();
  for (const id of autoDoors) b.request(id, false);
  autoDoors.clear();
  scene.follow(false);
  fixAll();
  setAuto(null);
  $('#story').hidden = true;
  $('#k-scenario').value = 'normal';
  W.emit('step', null);
}

function showStory() {
  const r = S.run;
  const card = $('#story');
  card.hidden = !r;
  if (!r) return;
  const sec = document.getElementById(r.id);
  $('#story-head-l').textContent = sec ? sec.dataset.title : '';
  $('#story-head-r').textContent = `${r.i + 1} of ${r.steps.length}`;
  $('#story-text').innerHTML = r.lines[r.i] ? r.lines[r.i].innerHTML : '';
  const last = r.i === r.steps.length - 1;
  $('#story-back').disabled = r.i === 0;
  $('#story-next').textContent = last ? 'Finish' : 'Next ▶';
  $('#story-play').textContent = r.playing ? 'Pause' : last ? 'Replay' : 'Auto-play';
  $('#story-play').setAttribute('aria-pressed', String(r.playing));
  if (r.fitted !== $('#story-text').clientWidth) fitStory();
  positionStory();
}

// The caption panel holds still for a whole run, so Next can be clicked again
// and again without chasing it. Two things would otherwise move it: captions
// of different lengths, and the pressure key, which makes the dock taller.
function fitStory() {
  const r = S.run, p = $('#story-text');
  if (!r) return;
  // Measured outside the panel, which is a live region: a screen reader would
  // read every caption out.
  const cs = getComputedStyle(p), probe = document.createElement('div');
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText = `position:fixed;left:0;top:0;visibility:hidden;pointer-events:none;width:${p.clientWidth}px;font:${cs.font}`;
  document.body.append(probe);
  let h = 0;
  for (const li of r.lines) { probe.innerHTML = li.innerHTML; h = Math.max(h, probe.getBoundingClientRect().height); }
  probe.remove();
  p.style.minHeight = Math.ceil(h) + 'px';
  r.fitted = p.clientWidth;
}

function positionStory() {
  const key = $('#pressure-legend'), was = key.hidden;
  key.hidden = false;
  const top = $('#dock').getBoundingClientRect().top;
  key.hidden = was;
  $('#story').style.bottom = Math.round(window.innerHeight - top + 8) + 'px';
}

function wireStory() {
  $('#story-back').addEventListener('click', () => goTo(S.run.i - 1));
  $('#story-next').addEventListener('click', () => { if (S.run.i === S.run.steps.length - 1) finish(); else goTo(S.run.i + 1); });
  $('#story-play').addEventListener('click', () => {
    const r = S.run;
    if (!r.playing && r.i === r.steps.length - 1) { r.playing = true; goTo(0); return; }
    r.playing = !r.playing;
    r.t = 0;
    showStory();
  });
  $('#story-more').addEventListener('click', () => { if (S.run) EXP.open(S.run.id); });
  $('#story-close').addEventListener('click', finish);
}
function finish() { endRun(); scene.focus('overview'); scene.setSelected(null); }

/* ----------------------------------------------------------------------------
 * What the scene draws each frame
 * ------------------------------------------------------------------------- */

const view = { b, flows: {}, spray: {}, labelText: {}, keepOut: [] };
function buildView() {
  view.labels = S.show.labels;
  view.flows.air = shown('air');
  view.flows.waste = shown('waste');
  view.flows.breath = shown('breath');
  view.pressure = shown('pressure');
  view.security = shown('security');
  view.spray = S.spray;
  view.keepOut = S.keepOut;
  const t = {};
  if (view.pressure) for (const [id, room] of Object.entries(ROOM_OF)) t[id] = pa(b.zoneOf[room].shown);
  const live = b.fan.filter((f) => f.speed > 0.2).length;
  t.fans = `${live} of 2 running`;
  t.generators = b.gen.running ? 'running' : b.gen.ok ? 'standing by' : 'out of service';
  t.breathing = AIR_TEXT[b.air.source];
  if (b.power !== 'utility') t.electrical = b.power === 'ups' ? 'carrying the controls' : b.power === 'generator' ? 'generator feeding' : 'flat';
  view.labelText = t;
  return view;
}
const AIR_TEXT = { compressor: 'compressors', receiver: 'running on the tank', bank: 'running on bottles', none: 'no air' };

/* ----------------------------------------------------------------------------
 * Readouts
 * ------------------------------------------------------------------------- */

function updateHUD() {
  const st = b.status();
  const s = $('#hud-status');
  if (s.textContent !== st.text) s.textContent = st.text;
  s.dataset.level = String(st.level);
  const P = b.zoneOf.lab.shown;
  $('#hud-p').textContent = pa(P);
  $('#hud-p-note').textContent = P > 2 ? 'air is pushing out' : P > -20 ? 'barely pulling in' : 'air is pulled in';
  $('#hud-compact').textContent = 'Suit lab ' + pa(P);
  const q = b.totalExhaust();
  $('#hud-fans').textContent = `${Math.round(b.fexh * 100)}%, ${Math.round((q * 3600) / 100) * 100 >= 1000 ? (Math.round((q * 3600) / 100) * 100).toLocaleString() : Math.round(q * 3600)} m³/h`;
  $('#hud-power').textContent = { utility: 'city power', ups: `batteries, ${Math.round(b.ups * 100)}%`, generator: 'generator', none: 'none' }[b.power];
  $('#hud-air').textContent = { compressor: 'compressors', receiver: 'storage tank', bank: `bottle bank, ${Math.round(b.air.bank * 100)}%`, none: 'none' }[b.air.source];
  $('#hud-extra').textContent = b.aerosol > 0 ? `Airborne after the spill: ${b.aerosol >= 0.01 ? Math.round(b.aerosol * 100) + '%' : (b.aerosol * 100).toPrecision(1) + '%'}` : '';
  W.drawCascade($('#hud-cascade'), b);
  syncBreaks();
}

function syncBreaks() {
  $$('[data-break]').forEach((el) => {
    const on = BREAKS[el.dataset.break].get();
    if (el.getAttribute('aria-pressed') !== String(on)) el.setAttribute('aria-pressed', String(on));
  });
}

/* ----------------------------------------------------------------------------
 * Dock
 * ------------------------------------------------------------------------- */

const FLOOR_VIEW = { outside: 'outside', all: 'overview', filters: 'filters', lab: 'lab', support: 'support', levels: 'levels:all', virions: 'virions:all' };

function focusOn(spec, floors = true) {
  if (!spec) return;
  const [w, key] = spec.split(':');
  if (key) scene.focusExtra(w, key);
  else scene.focus(w, { floors });
  syncChips();
}

function syncChips() {
  if (!scene) return;
  $$('[data-overlay]').forEach((el) => el.setAttribute('aria-pressed', String(el.dataset.overlay === 'labels' ? S.show.labels : shown(el.dataset.overlay))));
  const now = scene.world === 'site' ? scene.mode : scene.world;
  $$('[data-floor]').forEach((el) => el.setAttribute('aria-pressed', String(el.dataset.floor === now)));
  $('#pressure-legend').hidden = !shown('pressure') || scene.world !== 'site';
  $('#hud').hidden = scene.world !== 'site';      // nothing to read out there
  syncBreaks();
  positionStory();
}

function wireDock() {
  const sel = $('#k-scenario');
  const add = (value, text) => { const o = document.createElement('option'); o.value = value; o.textContent = text; sel.appendChild(o); };
  add('normal', 'Normal day');
  add('journey', 'Walk in and out');
  for (const s of story.SCENARIOS) if (s.beats.length) add(s.id, s.name);
  sel.addEventListener('change', () => { if (sel.value === 'normal') finish(); else { EXP.close(); startRun(sel.value); } });

  $$('[data-floor]').forEach((el) => el.addEventListener('click', () => {
    if (S.run) endRun();
    scene.setSelected(null);
    focusOn(FLOOR_VIEW[el.dataset.floor]);
  }));
  $$('[data-overlay]').forEach((el) => el.addEventListener('click', () => {
    const k = el.dataset.overlay;
    setShow(k, !(k === 'labels' ? S.show.labels : shown(k)));
    // Pressures and pipes are drawn on particular floors; go where they show.
    if (scene.world !== 'site' && k !== 'labels' && shown(k)) focusOn('overview');
  }));
  const host = $('#breaks');
  for (const [key, x] of Object.entries(BREAKS)) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'xp-chip b4-break';
    el.dataset.break = key;
    el.setAttribute('aria-pressed', 'false');
    el.textContent = x.label;
    host.appendChild(el);
  }
  $('#fix-all').addEventListener('click', fixAll);
  $('#reset-view').addEventListener('click', () => { if (S.run) endRun(); scene.setSelected(null); focusOn('overview'); });
  $('#tg-rotate').addEventListener('click', () => { const on = !scene.rotating; scene.autoRotate(on); $('#tg-rotate').setAttribute('aria-pressed', String(on)); });
  $('#more').addEventListener('click', () => {
    const p = $('#more-panel');
    p.hidden = !p.hidden;
    $('#more').setAttribute('aria-expanded', String(!p.hidden));
    positionStory();
  });

  // The dock starts collapsed where vertical space is short.
  const dock = $('#dock');
  const setDock = (open) => {
    dock.classList.toggle('collapsed', !open);
    $('#dock-toggle').setAttribute('aria-expanded', String(open));
    positionStory();
  };
  setDock(window.innerHeight >= 640 && window.innerWidth > 640);
  $('#dock-toggle').addEventListener('click', () => setDock(dock.classList.contains('collapsed')));
  const hud = $('#hud');
  $('#hud-toggle').addEventListener('click', () => {
    const small = window.innerWidth <= 900;
    const open = small ? hud.classList.toggle('expanded-mobile') : !hud.classList.toggle('collapsed');
    $('#hud-toggle').setAttribute('aria-expanded', String(open));
  });
  if (window.innerWidth <= 900) $('#hud-toggle').setAttribute('aria-expanded', 'false');

  // Buttons anywhere on the page: break something, or play a sequence. On a
  // phone the drawer covers the model, so get out of the way.
  document.addEventListener('click', (e) => {
    const k = e.target.closest('[data-break]');
    if (k) { breakIt(k.dataset.break, !BREAKS[k.dataset.break].get()); return; }
    const r = e.target.closest('[data-run]');
    if (r) { startRun(r.dataset.run); if (window.innerWidth <= 900 || r.dataset.close !== undefined) EXP.close(); return; }
    const li = e.target.closest('#journey ol.b4-steps > li');
    if (li && !e.target.closest('a')) { startRun('journey', captions('journey').indexOf(li)); if (window.innerWidth <= 900) EXP.close(); }
  });

  document.addEventListener('keydown', (e) => {
    const t = e.target;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (t && t.closest && t.closest('input, select, textarea')) return;
    const floors = ['outside', 'all', 'filters', 'lab', 'support', 'levels', 'virions'];
    if (S.run && e.key === 'ArrowRight') { if (S.run.i < S.run.steps.length - 1) goTo(S.run.i + 1); }
    else if (S.run && e.key === 'ArrowLeft') { if (S.run.i > 0) goTo(S.run.i - 1); }
    else if (S.run && e.key === 'Escape' && !EXP.current) finish();
    else if (/^[1-7]$/.test(e.key)) $(`[data-floor="${floors[e.key - 1]}"]`).click();
    else if (e.key === 'p') setShow('pressure', !shown('pressure'));
    else if (e.key === 'a') setShow('air', !shown('air'));
    else if (e.key === 'l') setShow('labels', !S.show.labels);
  });
}

/* ----------------------------------------------------------------------------
 * Topics <-> scene
 * ------------------------------------------------------------------------- */

let mounted = [];
function onOpen(id, section) {
  unmountWidgets();
  const own = S.run && S.run.id === id;
  if (S.run && !own) endRun();
  updateOffset();
  if (!own) {
    setAuto((section.dataset.show || '').split(' ').filter(Boolean));
    scene.setSelected(section.dataset.select || null);
    focusOn(section.dataset.focus);
  }
  section.querySelectorAll('[data-widget]').forEach((el) => {
    const h = W.mount(el.dataset.widget, el, ctx);
    if (h) mounted.push(h);
  });
  measureSoon();
}

function onClose() {
  unmountWidgets();
  if (!S.run) { setAuto(null); scene.setSelected(null); }
  updateOffset();
  measureSoon();
}

function unmountWidgets() {
  for (const h of mounted) h.destroy();
  mounted = [];
}

// Keep whatever the camera is looking at visible beside the drawer.
function updateOffset() {
  const open = document.documentElement.classList.contains('xp-drawer-open');
  if (!open) scene.setOffset(0, 0);
  else if (window.innerWidth > 900) scene.setOffset($('#xp-drawer').getBoundingClientRect().width / 2, 0);
  else scene.setOffset(0, Math.min(window.innerHeight * 0.78, 720) / 2);
}

// Rectangles the 3D labels should stay out from under.
function measure() {
  S.keepOut = ['.xp-title', '#hud', '#dock', '#story', '#xp-menu-btn', '#theme-toggle'].map((s) => $(s)).filter((el) => el && !el.hidden && el.offsetParent !== null || el && el.id === 'story' && !el.hidden)
    .map((el) => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }).filter((r) => r[2] > r[0]);
  if (document.documentElement.classList.contains('xp-drawer-open') && window.innerWidth > 900) S.keepOut.push([window.innerWidth - $('#xp-drawer').offsetWidth, 0, window.innerWidth, window.innerHeight]);
}
function measureSoon() { setTimeout(measure, 340); }

function onPick(id) {
  let topic;
  if (/^bsl[1-4]$/.test(id)) topic = id;
  else if (id.startsWith('v-')) topic = B4.dioramas.VIRUS[id].topic;
  else topic = TOPIC_OF[id];
  if (!topic || !EXP.byId.has(topic)) return;
  if (S.run) endRun();
  if (EXP.current !== topic) EXP.open(topic);
  if (id.startsWith('v-')) scene.focusExtra('virions', id.slice(2));
  else if (!/^bsl/.test(id)) {
    if (VIEW_OF[id]) scene.focus(VIEW_OF[id]);
    scene.setSelected(id);
  }
  syncChips();
}

function onHover(id, x, y) {
  const tip = $('#tip');
  if (!id) { tip.hidden = true; return; }
  const t = scene.THINGS[id];
  const v = !t && B4.dioramas && B4.dioramas.VIRUS[id];
  tip.innerHTML = '';
  const n = document.createElement('b');
  n.textContent = t ? t.name : v ? v.name : id.replace('bsl', 'BSL-');
  tip.appendChild(n);
  const sub = v ? v.sub : ROOM_OF[id] ? pa(b.zoneOf[ROOM_OF[id]].shown) : view.labelText[id];
  if (sub) tip.appendChild(document.createTextNode(' · ' + sub));
  const s = document.createElement('div');
  s.textContent = 'Click to read about it';
  s.style.opacity = '0.75';
  tip.appendChild(s);
  tip.hidden = false;
  tip.style.left = Math.min(x + 14, window.innerWidth - 270) + 'px';
  tip.style.top = Math.min(y + 16, window.innerHeight - 60) + 'px';
}

/* ----------------------------------------------------------------------------
 * Boot
 * ------------------------------------------------------------------------- */

const ctx = {
  b, S, A, sim, BREAKS, breakIt, fixAll, startRun, endRun, goTo, setShow, focusOn, pa,
  get scene() { return scene; },
  get EXP() { return EXP; },
};

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error('Could not load ' + src));
    document.head.appendChild(s);
  });
}

// The head script hides the article while the model loads; reveal whichever
// version won.
function booted() { document.documentElement.classList.remove('xp-booting'); }

function webglOK() {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch (e) { return false; }
}

async function boot() {
  if (!webglOK()) { booted(); return; }   // the page stays an article
  // Build the scene before switching the page into app mode, so any failure
  // leaves the readable article in place.
  try {
    for (const src of ['../js/vendor/three/three.global.js', '../js/vendor/three/OrbitControls.global.js',
      '../js/vendor/three/BufferGeometryUtils.global.js', 'media/bsl4/kit.js', 'media/bsl4/dioramas.js', 'media/bsl4/scene.js']) await loadScript(src);
    scene = B4.scene.createScene($('#stage'), { labelLayer: $('#labels'), onPick, onHover });
  } catch (err) {
    console.error(err);
    booted();
    return;
  }
  EXP = initExplainer({ onOpen, onClose });
  booted();
  const theme = () => { scene.setDark(isDark()); scene.setAccent(cssVar('--link')); W.emit('theme'); };
  theme();
  onThemeChange(theme);
  wireDock();
  wireStory();
  $('#p-ramp').style.background = 'linear-gradient(90deg,' + [0, -28, -56, -84, -112, -140].map(B4.scene.pressureColor).join(',') + ')';
  syncChips();
  measure();
  window.addEventListener('resize', () => { updateOffset(); fitStory(); positionStory(); measureSoon(); });

  let last = performance.now(), hudT = 1, mT = 0;
  const seen = new Set();
  function loop(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    // One failing figure must not stop the clock: log each distinct error
    // once and keep going.
    try {
      b.step(dt);
      movePeople(dt);
      tickRun(dt);
      scene.frame(dt, buildView());
      hudT += dt; mT += dt;
      if (hudT > 0.12) { updateHUD(); hudT = 0; }
      if (mT > 0.8) { measure(); mT = 0; }
      W.tick(dt, ctx);
    } catch (err) {
      const key = String(err && err.message);
      if (!seen.has(key)) { seen.add(key); console.error(err); }
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
  document.documentElement.classList.add('xp-running');
}

B4.app = ctx;
boot();
})(window.BSL4 = window.BSL4 || {});
