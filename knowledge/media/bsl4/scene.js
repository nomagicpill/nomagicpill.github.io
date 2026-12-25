/*
 * The 3D stage for the BSL-4 explainer. Three worlds share one renderer:
 *   site     the building: grounds, support floor, containment floor, filter
 *            floor and roof, which open like a doll's house
 *   levels   four labs side by side, BSL-1 to BSL-4 (dioramas.js)
 *   virions  the viruses to scale, beside a HEPA filter fibre (dioramas.js)
 * Becomes BSL4.scene; main.js loads it once three.js has loaded.
 *
 * main.js owns all state and calls frame(dt, view) once per animation frame;
 * this module only draws it. Floor plan, doors and pressures come from sim.js.
 *
 * Coordinates are metres: x runs east, z south (toward the default camera), y
 * up. Each floor is a group whose height moves as the building opens, so
 * anything that spans floors (risers, flow particles) is placed every frame
 * from [floor, x, y, z] points.
 */
(function (B4, THREE) {
'use strict';
const { OrbitControls } = THREE;
const { C, Parts, makeMaterials, makeEnvironment, biohazardTexture, textTexture, sign, F, makePerson, makeHose } = B4.kit;
const sim = B4.sim;
const { ROOMS, ROOM, DOORS } = sim;

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);

/* ----------------------------------------------------------------------------
 * Floors
 * ------------------------------------------------------------------------- */

const BASE = { ground: 0, support: 0.15, lab: 5, filters: 9, roof: 14 };
// How far each floor rises when the building is fully opened.
const LIFT = { ground: 0, support: 0, lab: 7.5, filters: 14.5, roof: 20 };
const FLOORS = ['ground', 'support', 'lab', 'filters', 'roof'];
const HX = 21, HZ = 13;
const CUT = 2.45;             // walls are cut off here so you can see in

/* ----------------------------------------------------------------------------
 * Camera framings: floor(s) shown, target [floor, x, y, z], offset
 * floor: outside (closed), all (opened), support, lab, filters
 * ------------------------------------------------------------------------- */

const VIEWS = {
  overview: { floor: 'all', at: ['ground', 0, 19, 0], off: [34, 27, 82] },
  outside: { floor: 'outside', at: ['ground', 2, 5, 2], off: [-46, 25, 62] },
  gate: { floor: 'outside', at: ['ground', -27, 2, 27], off: [-16, 10, 22] },
  power: { floor: 'outside', at: ['ground', 32, 2, -2], off: [20, 12, 22] },
  stacks: { floor: 'outside', at: ['roof', 13.5, 3, -6], off: [18, 9, 26] },
  lab: { floor: 'lab', at: ['lab', 0, 0, 0], off: [8, 30, 34] },
  hot: { floor: 'lab', at: ['lab', 4.4, 0.6, 5.6], off: [3, 9.5, 12.5] },
  bsc: { floor: 'lab', at: ['lab', 6.4, 1.1, 3.2], off: [-1.5, 3.2, 6.2] },
  suits: { floor: 'lab', at: ['lab', -8, 0.9, 5.6], off: [1.5, 6, 9] },
  suitclose: { floor: 'lab', at: ['lab', -6.7, 1.0, 6.1], off: [0.95, 0.75, 3.3] },
  chem: { floor: 'lab', at: ['lab', -3.6, 1, 7.6], off: [1.4, 6.5, 7.5] },
  change: { floor: 'lab', at: ['lab', -14.6, 0.8, 6], off: [-1, 8, 9] },
  store: { floor: 'lab', at: ['lab', 14.5, 0.9, 5.2], off: [2, 7.5, 9] },
  animal: { floor: 'lab', at: ['lab', -1.2, 0.8, -6], off: [3.5, 8, 10] },
  cabinet: { floor: 'lab', at: ['lab', -10.4, 0.8, -4], off: [-1.5, 10, 11] },
  waste: { floor: 'lab', at: ['lab', 14.6, 0.8, -5], off: [6, 10, 10] },
  autoclave: { floor: 'lab', at: ['lab', 6.6, 1, 10], off: [4, 5.5, 9] },
  shell: { floor: 'lab', at: ['lab', 0, 0, 1], off: [-24, 22, 30] },
  pressure: { floor: 'lab', at: ['lab', 0, 0, 0], off: [0, 40, 22] },
  filters: { floor: 'filters', at: ['filters', 0, 0.5, 0], off: [10, 24, 34] },
  hepa: { floor: 'filters', at: ['filters', 4, 1, 5.4], off: [7, 7, 11] },
  fans: { floor: 'filters', at: ['filters', 13.5, 1, -5], off: [9, 8, 13] },
  supply: { floor: 'filters', at: ['filters', -13, 1, -6.5], off: [-9, 10, 16] },
  support: { floor: 'support', at: ['support', 0, 0, 0], off: [-6, 25, 34] },
  effluent: { floor: 'support', at: ['support', 2, 0.8, -4.5], off: [6, 10, 15] },
  breathing: { floor: 'support', at: ['support', 6, 0.8, 8.6], off: [2, 7, 11] },
  controlroom: { floor: 'support', at: ['support', -4, 0.8, 8.4], off: [2.5, 6.5, 9.5] },
  lobby: { floor: 'support', at: ['support', -15, 0.8, 8.6], off: [-3, 7.5, 11] },
  dock: { floor: 'support', at: ['support', -15, 0.8, -4.6], off: [-8, 9, 12] },
  electrical: { floor: 'support', at: ['support', 16, 0.8, 8.6], off: [5, 7.5, 11] },
};

/* ----------------------------------------------------------------------------
 * Things you can click: [floor, x1, y1, z1, x2, y2, z2], label anchor height
 * ------------------------------------------------------------------------- */

const THINGS = {
  gate: { name: 'Gate and guard post', box: ['ground', -34, 0, 22, -21, 4, 33], in: ['outside'], rank: 2 },
  fence: { name: 'Perimeter fence', box: ['ground', -50, 0, 33.4, 50, 3, 34.6], in: ['outside'], rank: 3 },
  generators: { name: 'Backup generators', box: ['ground', 28, 0, -10, 37, 3.6, 4], in: ['outside', 'all'], rank: 2 },
  ln2: { name: 'Liquid nitrogen', box: ['ground', 26, 0, 8, 30, 7.4, 12], in: ['outside'], rank: 4 },
  stacks: { name: 'Exhaust stacks', box: ['roof', 9.6, 0, -8.6, 17.4, 8.2, -5.4], in: ['outside', 'all'], rank: 1 },
  intake: { name: 'Fresh air intake', box: ['roof', -17, 0, -10.6, -9, 2.6, -4.4], in: ['outside', 'all'], rank: 4 },

  supply: { name: 'Supply air handlers', box: ['filters', -19.6, 0, -11.6, -7, 3, -2], in: ['filters', 'all'], rank: 2 },
  hepa: { name: 'Double HEPA filters', box: ['filters', -14, 0, 2.4, 14, 2.6, 10.2], in: ['filters', 'all'], rank: 0 },
  fans: { name: 'Exhaust fans', box: ['filters', 9, 0, -8, 18.4, 3.2, -3.4], in: ['filters', 'all'], rank: 1 },
  chemtank: { name: 'Shower backup tank', box: ['filters', -6.6, 0, -3.4, -3, 2.6, -1.0], in: ['filters'], rank: 4 },

  change: { name: 'Clean change room', room: 'change', in: ['lab'], rank: 2 },
  shower: { name: 'Personal shower', room: 'shower', in: ['lab'], rank: 3 },
  suitroom: { name: 'Suit room', room: 'suit', in: ['lab', 'all'], rank: 1 },
  chem: { name: 'Chemical shower', room: 'chemA', in: ['lab', 'all'], rank: 0 },
  hot: { name: 'Suit laboratory', room: 'lab', in: ['lab', 'all'], rank: 0 },
  store: { name: 'Pathogen storage', room: 'store', in: ['lab', 'all'], rank: 1 },
  animal: { name: 'Animal room', room: 'animal', in: ['lab', 'all'], rank: 2 },
  proc: { name: 'Procedure room', room: 'proc', in: ['lab'], rank: 3 },
  waste: { name: 'Waste autoclave', room: 'waste', in: ['lab'], rank: 2 },
  airlock: { name: 'Fumigation airlock', room: 'airlock', in: ['lab'], rank: 2 },
  cabinet: { name: 'Cabinet laboratory', room: 'cabLab', in: ['lab', 'all'], rank: 1 },
  corridor: { name: 'Buffer corridor', box: ['lab', -17.8, 0, 10.4, 3, 1.2, 12.8], in: ['lab'], rank: 3 },
  bsc: { name: 'Biosafety cabinets', box: ['lab', 2.6, 0, 2.2, 10.6, 2.2, 3.4], in: [], rank: 3 },
  autoclave: { name: 'Double-door autoclave', box: ['lab', 7.2, 0, 8.9, 8.8, 2.3, 11.1], in: ['lab'], rank: 2 },
  dunk: { name: 'Dunk tank', box: ['lab', 4.1, 0, 9.1, 5.1, 1.4, 10.9], in: ['lab'], rank: 4 },

  lobby: { name: 'Security lobby', box: ['support', -21, 0, 4, -9, 2.4, 13], in: ['support', 'all'], rank: 2 },
  controlroom: { name: 'Control room', box: ['support', -9, 0, 4, 1, 2.4, 13], in: ['support', 'all'], rank: 2 },
  breathing: { name: 'Breathing air plant', box: ['support', 1, 0, 4, 11, 2.6, 13], in: ['support', 'all'], rank: 1 },
  electrical: { name: 'Batteries and switchgear', box: ['support', 11, 0, 4, 21, 2.6, 13], in: ['support'], rank: 2 },
  effluent: { name: 'Effluent cook tanks', box: ['support', -9, 0, -13, 13, 3.4, 4], in: ['support', 'all'], rank: 0 },
  dock: { name: 'Receiving dock', box: ['support', -21, 0, -13, -9, 2.4, 4], in: ['support'], rank: 3 },
  steam: { name: 'Steam plant', box: ['support', 13, 0, -13, 21, 2.8, 4], in: ['support'], rank: 4 },
};
for (const t of Object.values(THINGS)) {
  if (t.room) { const r = ROOM[t.room]; t.box = ['lab', r.x1 + 0.1, 0, r.z1 + 0.1, r.x2 - 0.1, 2.2, r.z2 - 0.1]; }
}

/* ----------------------------------------------------------------------------
 * Air, water and breathing-air routes. Each room's air goes: intake, supply
 * HEPA, diffuser, across the room, grille, two exhaust HEPAs, fan, stack.
 * ------------------------------------------------------------------------- */

const TRAIN_X = { a: -12, b: -4.5, c: 4, d: 12 };
const AIR = [
  { room: 'change', s: [-16.8, 3.2], e: [-14.6, 9.2], train: 'a', n: 14 },
  { room: 'suit', s: [-9.4, 3.4], e: [-6.2, 9.2], train: 'a', n: 26 },
  { room: 'cabLab', s: [-12.6, -8.6], e: [-6, 0.8], train: 'b', n: 30 },
  { room: 'lab', s: [0.6, 3.2], e: [10.2, 9.2], train: 'c', n: 60 },
  { room: 'store', s: [12.4, 3.2], e: [17.2, 9.2], train: 'c', n: 20 },
  { room: 'animal', s: [-4, -8.8], e: [4, 0.9], train: 'd', n: 40 },
  { room: 'proc', s: [6.2, -8.8], e: [11, 0.9], train: 'd', n: 34 },
  { room: 'waste', s: [13, -9.2], e: [17.2, -4.8], train: 'd', n: 14 },
];
const DUCT_Y = 3.25;
const FAN_X = [11.5, 15.5];
const FAN_Z = -5.7;

const DRAINS = [
  { from: [1.2, 5.6], n: 14 }, { from: [-3.6, 8], n: 14 }, { from: [-3.6, 4], n: 6 }, { from: [-12.3, 6], n: 6 },
  { from: [0, -4], n: 12 }, { from: [8.5, -4], n: 8 }, { from: [15.4, -7], n: 5 },
];
const TANK_X = [-4.6, 1.6, 7.8];
const TANK_Z = -6.6;

/* ------------------------------------------------------------------------- */

function createScene(container, { onPick, onHover, labelLayer } = {}) {
  const mobile = window.matchMedia('(max-width: 900px)').matches;
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  container.appendChild(renderer.domElement);
  renderer.domElement.setAttribute('role', 'img');
  renderer.domElement.setAttribute('aria-label', '3D cutaway of a biosafety level 4 laboratory. Drag to orbit, scroll or pinch to zoom, click a room or machine to read about it.');

  const scene = new THREE.Scene();
  scene.environment = makeEnvironment(renderer);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.3, 900);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 2.2;
  controls.maxDistance = 230;
  controls.maxPolarAngle = 1.5;
  controls.maxTargetRadius = 90;
  controls.autoRotateSpeed = 0.5;

  const hemi = new THREE.HemisphereLight('#e8f2ff', '#8a8f8a', 1);
  const sun = new THREE.DirectionalLight('#fff3e0', 2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.05;
  const fill = new THREE.DirectionalLight('#9fc4ff', 0.5);
  fill.position.set(-40, 30, 50);
  scene.add(hemi, sun, sun.target, fill);
  // Light the containment floor from within; it matters most in the dark theme.
  const roomLights = [[4, 5.5, '#fff1e2'], [-8, 6, '#e6f2ff'], [0, -4, '#fff1e2'], [-9.5, -4, '#e6f2ff']].map(([x, z, c]) => {
    const l = new THREE.PointLight(c, 0, 15, 1.7);
    l.position.set(x, 3.3, z);
    return l;
  });

  const mats = makeMaterials();
  const worlds = { site: new THREE.Group(), levels: new THREE.Group(), virions: new THREE.Group() };
  for (const [k, g] of Object.entries(worlds)) { g.visible = k === 'site'; scene.add(g); }

  /* ----- Floor groups ----- */
  const floor = {};
  const lift = {};
  for (const id of FLOORS) {
    floor[id] = new THREE.Group();
    floor[id].position.y = BASE[id];
    lift[id] = { y: BASE[id], to: BASE[id], show: true };
    worlds.site.add(floor[id]);
  }
  roomLights.forEach((l) => floor.lab.add(l));
  const P3 = (p, out) => out.set(p[1], floor[p[0]].position.y + p[2], p[3]);

  const ground = buildGround();
  buildSupport();
  buildLab();
  buildFilters();
  buildRoof();
  const shell = buildShell();
  const risers = buildRisers();
  const doors = buildDoors();
  const tints = buildTints();
  const flows = buildFlows();
  const arrows = buildArrows();
  const rings = buildRings();
  const sprays = buildSprays();
  const people = buildPeople();
  const fanWheels = buildFanWheels();
  const selection = buildSelection();
  let extra = null;             // the other two worlds, built on first use

  /* ----- Pick volumes and labels ----- */
  const pickables = [];
  const labels = {};
  for (const [id, t] of Object.entries(THINGS)) {
    const [f, x1, y1, z1, x2, y2, z2] = t.box;
    const m = new THREE.Mesh(new THREE.BoxGeometry(x2 - x1, y2 - y1, z2 - z1), new THREE.MeshBasicMaterial());
    m.material.visible = false;
    m.position.set((x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2);
    m.userData = { id, vol: (x2 - x1) * (y2 - y1) * (z2 - z1), floor: f, world: 'site' };
    floor[f].add(m);
    pickables.push(m);
    t.pick = m;
    t.anchor = [f, (x1 + x2) / 2, y2 + 0.5, (z1 + z2) / 2];
    if (id === 'fence') t.anchor = ['ground', 26, 3.4, 34];
    if (id === 'hepa') t.anchor = ['filters', 4, 2.9, 6];
    if (id === 'corridor') t.anchor = ['lab', -10, 1.4, 11.6];
    addLabel(id, t.name, '', () => onPick && onPick(id));
  }

  function addLabel(id, name, sub, click) {
    if (!labelLayer) return;
    const el = document.createElement('div');
    el.className = 'xp-label';
    const b = document.createElement('b'), s = document.createElement('small');
    b.textContent = name;
    s.textContent = sub;
    el.appendChild(b);
    el.appendChild(s);
    if (click) el.addEventListener('click', (e) => { e.stopPropagation(); click(); });
    else el.style.pointerEvents = 'none';
    el.style.display = 'none';
    labelLayer.appendChild(el);
    labels[id] = { el, b, s, sub, w: 0 };
  }

  /* ----- Views ----- */
  let world = 'site', mode = 'all', openT = 1, openTo = 1;
  let tween = null, viewId = 'overview';
  const offset = { x: 0, y: 0, tx: 0, ty: 0 };

  function setFloors(m, instant) {
    mode = m;
    openTo = m === 'all' ? 1 : 0;
    const order = { support: 1, lab: 2, filters: 3 };
    const k = order[m];
    for (const id of FLOORS) {
      const up = id === 'roof' ? 4 : order[id] || 0;
      const gone = k !== undefined && up > k;
      lift[id].gone = gone;
      lift[id].below = k !== undefined && up > 0 && up < k;
    }
    if (instant) { openT = openTo; for (const id of FLOORS) { lift[id].y = targetY(id); floor[id].position.y = lift[id].y; } }
    renderer.shadowMap.needsUpdate = true;
  }
  function targetY(id) {
    if (lift[id].gone) return BASE[id] + 46 + (id === 'roof' ? 14 : id === 'filters' ? 7 : 0);
    return BASE[id] + LIFT[id] * openTo;
  }

  // The shape of the part of the stage that no drawer covers.
  const openAspect = () => Math.min(camera.aspect, (vw - 2 * offset.tx) / vh);

  function viewOf(id) {
    const v = VIEWS[id] || VIEWS.overview;
    const t = v.at;
    const y = BASE[t[0]] + (v.floor === 'all' ? LIFT[t[0]] : 0);
    const target = new THREE.Vector3(t[1], y + t[2], t[3]);
    const off = new THREE.Vector3(...v.off);
    if (camera.aspect < 0.8) off.multiplyScalar(id === 'overview' ? 1.3 : 1.35);
    else if (openAspect() < 1.25) off.multiplyScalar(1.15);
    return { target, pos: target.clone().add(off) };
  }

  // Aim the camera. id is a key in VIEWS; keepFloors leaves the building as is.
  function focus(id, { instant = false, floors = true } = {}) {
    if (!VIEWS[id]) return;
    viewId = id;
    showWorld('site');
    if (floors) setFloors(VIEWS[id].floor, instant);
    const { target, pos } = viewOf(id);
    flyTo(target, pos, instant);
  }

  function flyTo(target, pos, instant, dur = 1.5) {
    if (instant || still) {
      controls.target.copy(target);
      camera.position.copy(pos);
      controls.update();
      tween = null;
      if (still) { openT = openTo; for (const id of FLOORS) { lift[id].y = targetY(id); } }
      return;
    }
    tween = { t: 0, dur, fromT: controls.target.clone(), fromP: camera.position.clone(), toT: target, toP: pos };
  }

  function showWorld(w) {
    if (w === world) return;
    world = w;
    for (const [k, g] of Object.entries(worlds)) g.visible = k === w;
    renderer.shadowMap.needsUpdate = true;
    tween = null;
    applyTheme();
    if (labelLayer) { labelLayer.classList.remove('b4-fade'); void labelLayer.offsetWidth; labelLayer.classList.add('b4-fade'); }
  }

  // The other two worlds: focusExtra('levels', 'bsl2') or ('virions', 'ebola').
  function focusExtra(w, key, instant) {
    if (!extra) {
      extra = B4.dioramas.build({ worlds, mats, labels, addLabel, onPick, pickables, P: Parts });
      renderer.shadowMap.needsUpdate = true;
    }
    const fresh = world !== w;
    showWorld(w);
    viewId = w + ':' + key;
    const v = extra.view(w, key, openAspect());
    flyTo(new THREE.Vector3(...v.target), new THREE.Vector3(...v.pos), instant || fresh, 1.3);
    extra.select(w, key);
    if (fresh) { controls.autoRotate = false; }
  }

  /* ----- Picking ----- */
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function pickAt(cx, cy) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const list = pickables.filter((m) => m.userData.world === world && (world !== 'site' || (floorShown(m.userData.floor) && !(mode === 'outside' && m.userData.floor !== 'ground' && m.userData.floor !== 'roof'))));
    const hits = ray.intersectObjects(list, false);
    if (!hits.length) return null;
    hits.sort((a, b) => a.object.userData.vol - b.object.userData.vol);
    return hits[0].object.userData.id;
  }
  const floorShown = (f) => f === 'ground' || (!lift[f].gone && !lift[f].below);

  let down = null;
  const dom = renderer.domElement;
  dom.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
  dom.addEventListener('pointerup', (e) => {
    if (!down) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    down = null;
    if (moved < 6 && onPick) { const id = pickAt(e.clientX, e.clientY); if (id) onPick(id); }
  });
  let hoverT = 0;
  dom.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || !onHover) return;
    const now = performance.now();
    if (now - hoverT < 60) return;
    hoverT = now;
    const id = down ? null : pickAt(e.clientX, e.clientY);
    dom.style.cursor = id ? 'pointer' : 'grab';
    onHover(id, e.clientX, e.clientY);
  });
  dom.addEventListener('pointerleave', () => { if (onHover) onHover(null); });
  controls.addEventListener('start', () => { tween = null; controls.autoRotate = false; follow = null; });

  /* ----- Resize ----- */
  let vw = 1, vh = 1;
  function resize() {
    vw = container.clientWidth || window.innerWidth;
    vh = container.clientHeight || window.innerHeight;
    renderer.setSize(vw, vh, false);
    camera.aspect = vw / vh;
    camera.fov = camera.aspect < 0.8 ? 50 : 36;
    applyOffset();
  }
  function applyOffset() {
    if (Math.abs(offset.x) > 0.5 || Math.abs(offset.y) > 0.5) camera.setViewOffset(vw, vh, offset.x, offset.y, vw, vh);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);

  /* ----- Theme: a bright model table by day, a lit building by night ----- */
  let dark = false;
  function applyTheme() {
    const v = world === 'virions';
    const bg = new THREE.Color(v ? (dark ? '#070b12' : '#101824') : dark ? '#0a0f15' : '#dfe7ec');
    scene.background = bg;
    scene.fog = v ? null : new THREE.Fog(bg.clone(), 130, 330);
    hemi.intensity = v ? 0.5 : dark ? 0.32 : 0.75;
    hemi.color.set(dark ? '#7f9cc4' : '#eef5ff');
    sun.intensity = v ? 2.2 : dark ? 0.85 : 2.3;
    sun.color.set(dark ? '#a9c3ef' : '#fff3e0');
    fill.intensity = v ? 1.2 : dark ? 0.35 : 0.45;
    scene.environmentIntensity = v ? 0.55 : dark ? 0.42 : 0.85;
    renderer.toneMappingExposure = dark ? 1.12 : 1.0;
    roomLights.forEach((l) => { l.intensity = dark ? 34 : 9; });
    ground.setDark(dark);
    renderer.shadowMap.needsUpdate = true;
  }

  /* ----------------------------------------------------------------------
   * Per-frame update
   * ------------------------------------------------------------------- */
  let time = 0, shadowClock = 0, selected = null, follow = null;
  const V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), V3 = new THREE.Vector3();

  function frame(dt, view) {
    dt = Math.min(dt, 0.1);
    time += dt;

    // Floors open and close.
    let moving = false;
    if (world === 'site') {
      openT += clamp(openTo - openT, -dt / 1.2, dt / 1.2);
      for (const id of FLOORS) {
        const to = targetY(id);
        const L = lift[id];
        const d = to - L.y;
        if (Math.abs(d) > 0.005) {
          L.y += d * Math.min(1, dt * (L.gone ? 2.4 : 4.2));
          moving = true;
        } else L.y = to;
        floor[id].position.y = L.y;
        // A floor that has flown off, or is hidden inside the shell, isn't drawn.
        floor[id].visible = !(L.gone && L.y > to - 6) && !(L.below && Math.abs(d) < 0.5) && !(mode === 'outside' && shell.closed && (id === 'support' || id === 'lab' || id === 'filters'));
      }
      shell.update(dt);
      risers.update();
      doors.update(view);
      tints.update(dt, view);
      flows.update(dt, view);
      arrows.update(view);
      rings.update(dt, view);
      sprays.update(dt, view);
      people.update(dt, view);
      fanWheels.update(dt, view);
      selection.update();
    } else if (extra) extra.update(dt, time, world);

    if (tween) {
      tween.t += dt / tween.dur;
      const k = tween.t >= 1 ? 1 : ease(tween.t);
      controls.target.lerpVectors(tween.fromT, tween.toT, k);
      camera.position.lerpVectors(tween.fromP, tween.toP, k);
      if (tween.t >= 1) tween = null;
    } else if (follow && world === 'site') {
      const a = people.you.pos(V1);
      V2.copy(a).sub(controls.target).multiplyScalar(Math.min(1, dt * 2.2));
      controls.target.add(V2);
      camera.position.add(V2);
    }
    controls.update();

    offset.x += (offset.tx - offset.x) * Math.min(1, dt * 8);
    offset.y += (offset.ty - offset.y) * Math.min(1, dt * 8);
    applyOffset();

    // Shadows are the expensive pass: redraw while things move, else rarely.
    shadowClock += dt;
    const every = moving ? 0.05 : people.moving ? 0.12 : 0.6;
    if (shadowClock > every) { shadowClock = 0; fitShadow(); renderer.shadowMap.needsUpdate = true; }

    renderer.render(scene, camera);
    placeLabels(view);
  }

  // Keep the shadow map wrapped round whatever the camera is looking at.
  function fitShadow() {
    const d = camera.position.distanceTo(controls.target);
    const r = clamp(d * 0.62, 9, 75);
    const t = controls.target;
    sun.position.set(t.x + 38, t.y + 70, t.z + 34);
    sun.target.position.copy(t);
    const sc = sun.shadow.camera;
    if (Math.abs(sc.right - r) > r * 0.12) {
      Object.assign(sc, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 220 });
      sc.updateProjectionMatrix();
      sun.shadow.normalBias = 0.02 + r * 0.0012;
    }
  }

  /* ----- Labels ----- */
  function placeLabels(view) {
    if (!labelLayer) return;
    const placed = [];
    const ids = Object.keys(labels);
    const rankOf = (id) => (THINGS[id] ? THINGS[id].rank : (extra && extra.rank(id)) || 0);
    ids.sort((a, b) => (a === selected ? -1 : b === selected ? 1 : rankOf(a) - rankOf(b)));
    const max = mobile || vw < 700 ? 6 : 14;
    let shown = 0;
    for (const id of ids) {
      const L = labels[id], t = THINGS[id];
      let ok = view.labels;
      if (t) ok = ok && world === 'site' && (t.in.includes(mode) || (id === selected && floorShown(t.box[0]) && mode !== 'outside')) && shown < max;
      else ok = ok && extra && extra.labelOn(id, world);
      if (ok) {
        if (t) P3(t.anchor, V1); else extra.anchor(id, V1);
        V1.project(camera);
        if (V1.z > 1 || Math.abs(V1.x) > 1.02 || Math.abs(V1.y) > 1.02) ok = false;
      }
      if (ok) {
        const x = (V1.x * 0.5 + 0.5) * vw, y = (-V1.y * 0.5 + 0.5) * vh;
        const sub = t ? (view.labelText && view.labelText[id]) || '' : L.sub;
        if (L.s.textContent !== sub) { L.s.textContent = sub; L.w = 0; }
        if (!L.w) { L.el.style.display = ''; L.w = L.el.offsetWidth; L.h = L.el.offsetHeight; }
        const box = [x - L.w / 2 - 4, y - L.h - 4, x + L.w / 2 + 4, y + 4];
        const free = (view.keepOut || []).concat(placed).every((b) => box[2] < b[0] || box[0] > b[2] || box[3] < b[1] || box[1] > b[3]);
        if (free || (id === selected && !(view.keepOut || []).some((b) => !(box[2] < b[0] || box[0] > b[2] || box[3] < b[1] || box[1] > b[3])))) {
          placed.push(box);
          shown++;
          L.el.style.display = '';
          L.el.style.transform = `translate(-50%, -100%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
          L.el.dataset.selected = String(id === selected);
          continue;
        }
      }
      if (L.el.style.display !== 'none') L.el.style.display = 'none';
    }
  }

  /* ======================================================================
   * Building it
   * =================================================================== */

  function buildGround() {
    const g = floor.ground;
    const gm = new THREE.MeshStandardMaterial({ color: '#aebbaa', roughness: 0.95 });
    const plane = new THREE.Mesh(new THREE.CircleGeometry(190, 72), gm);
    plane.rotation.x = -Math.PI / 2;
    plane.position.y = -0.12;
    plane.receiveShadow = true;
    g.add(plane);
    const P = new Parts();
    // Apron, roads and parking (which stays outside the fence).
    P.box(0, -0.1, 0, 58, 0.12, 40, '#a9afb2');
    P.box(-27.5, -0.1, 29, 6.5, 0.14, 26, C.asphalt);
    P.box(0, -0.1, 47, 130, 0.13, 8, C.asphalt);
    P.box(-24, -0.1, 18.5, 14, 0.135, 6, C.asphalt);
    P.box(24, -0.1, -20, 8, 0.13, 14, C.asphalt);
    for (let i = -6; i <= 6; i++) P.box(i * 10, 0.035, 47, 4, 0.01, 0.2, '#e9e4c8');
    P.box(26, -0.1, 58, 46, 0.13, 13, C.asphalt);
    const cars = ['#b5483a', '#3e5f86', '#d9dde0', '#2f3439', '#7c8c6a', '#c9a24a'];
    for (let i = 0; i < 13; i++) {
      if (i % 5 === 3) continue;
      const x = 6 + i * 3.3, z = 60;
      P.box(x, 0.35, z, 1.8, 0.55, 4.2, cars[i % 6]);
      P.box(x, 0.9, z + 0.2, 1.6, 0.5, 2.1, '#20262b');
    }
    // Perimeter fence.
    const FX = 50, FZ = 34;
    const post = (x, z) => P.cyl(x, 0, z, 0.06, 2.9, C.steelDark, 'steel', { seg: 6 });
    for (let x = -FX; x <= FX; x += 4) { if (x < -32 || x > -24) post(x, FZ); post(x, -FZ); }
    for (let z = -FZ + 4; z < FZ; z += 4) { post(-FX, z); post(FX, z); }
    const run = (x, z, w, d) => { P.box(x, 0.1, z, w, 2.6, d, '#8fa3b0', 'glass'); for (const y of [0.15, 1.4, 2.75]) P.box(x, y, z, w, 0.04, d, C.steelDark, 'steel'); };
    run((-FX - 32) / 2, FZ, 18, 0.05); run((FX - 24) / 2 + 0.0, FZ, 74, 0.05);
    run(0, -FZ, 100, 0.05); run(-FX, 0, 0.05, 68); run(FX, 0, 0.05, 68);
    // Gate house, barrier arms, bollards.
    P.box(-22.2, 0, 30, 3.4, 2.9, 4, '#d8d3c6'); P.box(-22.2, 2.9, 30, 4.2, 0.22, 4.8, '#4b555e');
    P.box(-23.95, 1.0, 30, 0.04, 1.3, 3.2, '#9fd0e8', 'glass');
    P.box(-22.2, 1.0, 32.02, 2.6, 1.3, 0.04, '#9fd0e8', 'glass');
    for (const z of [27, 33]) {
      P.box(-24.4, 0, z, 0.5, 1.1, 0.5, C.yellow);
      for (let i = 0; i < 7; i++) P.box(-25.0 - i * 0.85, 0.95, z, 0.85, 0.12, 0.1, i % 2 ? C.white : C.red);
    }
    for (let i = 0; i < 17; i++) { const x = -19 + i * 2.4; P.cyl(x, 0, 17.6, 0.14, 0.95, C.yellow, 'matte', { seg: 10 }); }
    // Lights and cameras on poles.
    for (const [x, z] of [[-46, 30], [0, 30.5], [46, 30], [46, -30], [-46, -30], [-34, 20]]) {
      P.cyl(x, 0, z, 0.1, 7, C.steelDark, 'steel', { seg: 8 });
      P.box(x, 7, z, 1.3, 0.1, 0.4, C.dark); P.box(x, 6.97, z, 1.1, 0.03, 0.3, '#fff3cf', 'glow');
      P.box(x + 0.2, 5.6, z + 0.25, 0.16, 0.16, 0.42, C.white); P.box(x + 0.2, 5.63, z + 0.47, 0.1, 0.1, 0.02, '#101418');
    }
    // Generators, fuel, transformer, nitrogen.
    for (const z of [-7, -1]) {
      P.box(32.4, 0, z, 7.4, 0.25, 3.6, C.concreteDark);
      P.box(32.4, 0.25, z, 6.6, 2.5, 2.8, '#4e7a5a');
      for (let i = 0; i < 7; i++) P.box(30 + i * 0.55, 0.7, z + 1.41, 0.34, 1.5, 0.03, '#35543e');
      P.cyl(34.6, 2.75, z, 0.17, 1.5, C.steelDark, 'steel');
      P.box(29.02, 0.9, z, 0.04, 1.2, 1.7, C.dark);
    }
    P.tank(33, 1.3, 3.6, 0.95, 4.6, 'x', '#dfe4e7'); for (const x of [31.6, 34.4]) P.box(x, 0, 3.6, 0.4, 0.6, 1.6, C.concreteDark);
    P.cyl(28, 0.5, 10, 1.15, 5.4, C.white, 'matte', { seg: 24 }); P.ball(28, 5.9, 10, 1.15, C.white, 'matte', { sy: 0.45, seg: 24 });
    for (const a of [0, 2.1, 4.2]) P.cyl(28 + Math.cos(a) * 0.9, 0, 10 + Math.sin(a) * 0.9, 0.09, 0.8, C.steelDark, 'steel', { seg: 6 });
    P.box(30.3, 0, 10, 1.1, 1.9, 2.4, C.steel, 'steel');
    P.box(32.5, 0, -14, 2.6, 2.2, 2.2, '#6d7a84'); for (const s of [-0.7, 0, 0.7]) P.cyl(32.5 + s, 2.2, -14, 0.09, 0.8, '#a4532f', 'matte', { seg: 8 });
    // The stair and lift tower that links the floors.
    const site = P.build(mats);
    g.add(site);
    const T = new Parts();
    for (const [x, z, s] of [[-60, 18, 1.4], [-64, -6, 1.7], [-57, -26, 1.2], [-40, -44, 1.5], [-12, -46, 1.7], [18, -44, 1.3], [44, -45, 1.6], [62, -20, 1.5], [60, 8, 1.2], [63, 28, 1.6], [-62, 36, 1.2], [-44, 56, 1.5], [-24, 60, 1.3], [-8, 57, 1.1]]) F.tree(T, x, z, s, -0.1);
    g.add(T.build(mats));
    return { setDark(d) { gm.color.set(d ? '#141b20' : '#94aa83'); } };
  }

  // Walls along one axis with openings: [centre, width]. Glass above a sill if asked.
  function wall(P, axis, fixed, from, to, { gaps = [], h = CUT, t = 0.2, color = C.wall, cap = C.cap, sill = null } = {}) {
    const cuts = gaps.map(([c, w]) => [c - w / 2, c + w / 2]).sort((a, b) => a[0] - b[0]);
    let s = from;
    const seg = (a, b) => {
      if (b - a < 0.02) return;
      const m = (a + b) / 2, L = b - a;
      const put = (y, hh, col, mat, th = t) => (axis === 'x' ? P.box(m, y, fixed, L, hh, th, col, mat) : P.box(fixed, y, m, th, hh, L, col, mat));
      if (sill === null) put(0, h, color); else {
        put(0, sill, color);
        put(sill, h - sill - 0.06, '#b7def0', 'glass', 0.06);
        put(h - 0.06, 0.06, color);
        const n = Math.max(1, Math.round(L / 1.6));
        for (let i = 0; i <= n; i++) { const u = a + (L * i) / n; axis === 'x' ? P.box(u, sill, fixed, 0.07, h - sill, t * 0.7, color) : P.box(fixed, sill, u, t * 0.7, h - sill, 0.07, color); }
      }
      put(h, 0.05, cap, cap === C.capHot ? 'glow' : 'matte', t + 0.03);
    };
    for (const [a, b] of cuts) { seg(s, a); s = b; }
    seg(s, to);
    for (const [c, w, noLintel] of gaps) {
      if (noLintel || h < 2.2) continue;
      axis === 'x' ? P.box(c, 2.12, fixed, w, h - 2.12, t, color) : P.box(fixed, 2.12, c, t, h - 2.12, w, color);
      axis === 'x' ? P.box(c, h, fixed, w, 0.05, t + 0.03, cap, cap === C.capHot ? 'glow' : 'matte') : P.box(fixed, h, c, t + 0.03, 0.05, w, cap, cap === C.capHot ? 'glow' : 'matte');
    }
  }

  function slab(P, y = 0, thick = 0.4) {
    P.box(0, y - thick, 0, HX * 2 + 0.5, thick, HZ * 2 + 0.5, C.slab);
    P.box(0, y - thick - 0.06, 0, HX * 2 + 0.56, 0.07, HZ * 2 + 0.56, C.slabEdge);
    // The stair and lift core.
    P.box(-23.2, y - thick, 0, 4, thick, 8, C.slab);
  }
  function core(P, h) {
    P.box(-25.1, 0, 0, 0.2, h, 8, '#c4cad0'); P.box(-23.2, 0, -3.9, 4, h, 0.2, '#c4cad0'); P.box(-23.2, 0, 3.9, 4, Math.min(h, 0.9), 0.2, '#c4cad0');
    for (let i = 0; i < 8; i++) P.box(-23.9, i * 0.28, -2.9 + i * 0.32, 1.7, 0.28, 0.32, '#aab2b9');
    P.box(-23.2, 0, 2.1, 2.6, Math.min(h, 2.4), 2.0, C.steel, 'steel');
  }

  function buildSupport() {
    const P = new Parts();
    slab(P, 0, 0.15);
    const H = 2.3, ext = { h: H, cap: C.capExt, color: '#cfd4d8', t: 0.3 };
    wall(P, 'z', -HX, -HZ, HZ, { ...ext, gaps: [[0, 1.6], [9, 2.4, true]] });
    wall(P, 'z', HX, -HZ, HZ, ext);
    wall(P, 'x', -HZ, -HX, HX, { ...ext, gaps: [[-15, 4, true]] });
    wall(P, 'x', HZ, -HX, HX, { ...ext, h: 0.5 });
    const inn = { h: H, cap: C.cap };
    wall(P, 'x', 4, -HX, HX, { ...inn, gaps: [[-15, 1.1], [-1, 1.1], [6, 1.1], [16, 1.1]] });
    wall(P, 'z', -9, -HZ, HZ, { ...inn, gaps: [[-4, 1.1], [7, 1.1]] });
    wall(P, 'z', 1, 4, HZ, { ...inn, gaps: [[10.5, 1.1]] });
    wall(P, 'z', 11, 4, HZ, { ...inn, gaps: [[10.5, 1.1]] });
    wall(P, 'z', 13, -HZ, 4, { ...inn, gaps: [[-1, 1.1]] });
    core(P, H);

    // Security lobby: desk, turnstiles, scanner, guard.
    P.box(-14, 0, 6.2, 4.4, 1.05, 0.9, '#7a5a3c'); P.box(-14, 1.05, 6.2, 4.6, 0.06, 1.05, C.dark);
    for (const x of [-15.2, -13.6]) { P.box(x, 1.11, 6.1, 0.55, 0.34, 0.05, C.black); P.box(x, 1.13, 6.07, 0.5, 0.29, 0.01, '#4aa3ff', 'glow'); }
    for (let i = 0; i < 4; i++) { const z = 7.6 + i * 1.3; P.box(-11.6, 0, z, 1.5, 1.0, 0.26, C.steel, 'steel'); P.box(-11.6, 1.0, z, 1.5, 0.03, 0.2, '#6fe3a0', 'glow'); if (i < 3) P.box(-11.6, 0.35, z + 0.65, 0.05, 0.6, 0.9, '#9fd0e8', 'glass'); }
    P.box(-18.4, 0, 10.4, 0.9, 2.2, 1.3, C.cabinet); P.box(-17.0, 0, 10.4, 0.18, 2.2, 1.1, C.cabinet); P.box(-19.8, 0, 10.4, 0.18, 2.2, 1.1, C.cabinet);
    for (let i = 0; i < 3; i++) P.box(-20.2, 0, 5.4 + i * 0.95, 0.75, 0.45, 0.75, '#5a6b7a');

    // Control room: the building automation wall and two consoles.
    P.box(-4, 0.7, 4.28, 8.2, 1.45, 0.12, C.black);
    const wallCols = ['#2dd4a0', '#4aa3ff', '#ffb347', '#2dd4a0', '#4aa3ff', '#2dd4a0'];
    for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) {
      const x = -7.35 + i * 1.34, y = 0.78 + j * 0.68;
      P.box(x, y, 4.36, 1.24, 0.6, 0.02, '#0d1a22');
      for (let k = 0; k < 5; k++) P.box(x - 0.48 + k * 0.24, y + 0.08, 4.375, 0.14, 0.08 + ((i * 3 + j * 5 + k * 7) % 6) * 0.07, 0.01, wallCols[(i + j) % 6], 'glow');
    }
    F.desk(P, -6.2, 0, 8, 2, 3); F.desk(P, -2.2, 0, 8, 2, 3);
    P.box(-4, 0, 11.6, 3, 0.75, 1.1, '#b08d62');

    // Breathing air: two compressors, filters, receivers and a bottle bank.
    for (const [i, x] of [[0, 3.2], [1, 6]]) {
      P.box(x, 0, 6.2, 2.1, 0.2, 1.5, C.concreteDark); P.box(x, 0.2, 6.2, 1.9, 1.5, 1.3, ['#3c7fb8', '#3c7fb8'][i]);
      P.box(x, 1.0, 6.86, 0.9, 0.5, 0.03, C.dark); P.box(x + 0.6, 1.2, 6.87, 0.16, 0.08, 0.02, '#7dff9a', 'glow');
      P.cyl(x - 0.5, 1.7, 6.2, 0.22, 0.25, C.steel, 'steel');
    }
    for (const x of [8.4, 9.9]) { P.cyl(x, 0.25, 5.8, 0.55, 1.9, C.white, 'matte', { seg: 22 }); P.ball(x, 2.15, 5.8, 0.55, C.white, 'matte', { sy: 0.4, seg: 22 }); }
    for (let i = 0; i < 4; i++) P.cyl(4.0 + i * 0.5, 0.5, 9.0, 0.13, 1.1, C.teal, 'matte', { seg: 12 });
    P.box(4.75, 0.3, 9.0, 2.2, 0.08, 0.4, C.steel, 'steel');
    for (let i = 0; i < 12; i++) P.cyl(7.6 + (i % 6) * 0.42, 0, 10.6 + Math.floor(i / 6) * 0.45, 0.16, 1.5, ['#e8ecef', '#d5dbe0'][i % 2], 'matte', { seg: 12 });
    P.box(8.65, 0.9, 10.35, 2.6, 0.06, 0.05, C.steel, 'steel');
    P.duct([[3.2, 2.0, 6.2], [9.9, 2.0, 6.2]], 0.1, C.breath, 'steel');

    // Batteries and switchgear.
    for (let i = 0; i < 6; i++) {
      P.box(12.4 + i * 0.95, 0, 5.2, 0.9, 2.1, 0.9, '#3a444d'); P.box(12.4 + i * 0.95, 1.5, 5.66, 0.5, 0.16, 0.02, i % 2 ? '#7dff9a' : '#4aa3ff', 'glow');
      for (let k = 0; k < 3; k++) P.box(12.4 + i * 0.95, 0.3 + k * 0.34, 5.66, 0.7, 0.2, 0.02, '#20272d');
    }
    for (let i = 0; i < 5; i++) { P.box(13 + i * 1.2, 0, 11.2, 1.15, 2.0, 0.9, '#8f9aa3'); P.box(13 + i * 1.2, 1.2, 11.66, 0.7, 0.4, 0.02, C.dark); P.ball(13 + i * 1.2 + 0.35, 1.75, 11.67, 0.05, '#ff6a4a', 'glow'); }

    // Effluent decontamination: three cook tanks in a bund, pumps, headers.
    P.box(1.6, 0, -6.2, 20, 0.12, 11.4, '#9aa8b0');
    for (const [w, d, x, z] of [[20, 0.2, 1.6, -0.5], [20, 0.2, 1.6, -11.9], [0.2, 11.4, -8.4, -6.2], [0.2, 11.4, 11.6, -6.2]]) P.box(x, 0, z, w, 0.5, d, C.yellow);
    TANK_X.forEach((x, i) => {
      P.tank(x, 1.65, TANK_Z, 1.15, 5.4, 'z', '#b9c6cf', 'steel');
      for (const z of [-8.4, -4.8]) P.box(x, 0.1, z, 1.7, 0.9, 0.4, C.steelDark);
      for (const z of [-8.6, -6.6, -4.6]) P.ring(x, 1.65, z, 1.17, 0.035, C.steelDark, 'steel', 'z');
      P.cyl(x, 2.75, -6.6, 0.3, 0.3, C.steelDark, 'steel'); P.cyl(x + 0.55, 2.7, -5.2, 0.09, 0.5, C.red, 'matte');
      P.box(x + 0.9, 0.9, -3.5, 0.5, 0.8, 0.12, C.dark); P.box(x + 0.9, 1.35, -3.43, 0.34, 0.2, 0.02, ['#ffb347', '#ff5a4a', '#7dff9a'][i], 'glow');
      P.duct([[x, 3.3, -2], [x, 3.3, TANK_Z], [x, 2.9, TANK_Z]], 0.16, '#a9b23a', 'steel');
      P.duct([[x, 0.6, -9.3], [x, 0.6, -11]], 0.14, C.cooked, 'steel');
      P.cyl(x - 1.4, 0.12, -10.4, 0.26, 0.55, '#3c7fb8', 'matte'); P.box(x - 1.4, 0.12, -10.9, 0.4, 0.4, 0.5, C.dark);
    });
    P.duct([[-12.3, 3.3, -2], [15.4, 3.3, -2]], 0.2, '#a9b23a', 'steel');
    P.duct([[TANK_X[0], 0.6, -11], [10.6, 0.6, -11], [10.6, 0.6, -13.4]], 0.16, C.cooked, 'steel');

    // Receiving dock and the clean side; steam plant.
    P.box(-15, 0, -11.4, 5, 0.02, 2.4, C.yellow);
    for (let i = 0; i < 6; i++) P.box(-19.6 + (i % 3) * 1.1, Math.floor(i / 3) * 0.75, -3 + (i % 2) * 0.15, 0.95, 0.7, 0.95, ['#b98a55', '#c49a66', '#a87a48'][i % 3]);
    P.box(-11.2, 0, -10.4, 2, 1.1, 1.2, C.steel, 'steel'); F.bench(P, -11, 0, 2.6, 2, 3);
    P.box(-17.6, 0, 2.7, 3, 0.9, 1, C.cabinet); P.box(-17.8, 0.9, 2.7, 0.5, 0.4, 0.4, C.orange); P.box(-16.9, 0.9, 2.7, 0.45, 0.35, 0.35, C.white);
    for (const z of [-9.4, -4.6]) { P.tank(17, 1.5, z, 1.15, 4, 'x', '#c65b3c'); for (const x of [15.6, 18.4]) P.box(x, 0, z, 0.35, 0.6, 1.7, C.steelDark); P.cyl(18.2, 2.5, z, 0.22, 1.2, C.steel, 'steel'); }
    F.desk(P, 17, 0, 1, 0, 1);

    const g = P.build(mats);
    floor.support.add(g);
  }

  function buildLab() {
    const P = new Parts();
    slab(P);
    const R = ROOM;
    // Floors: seamless resin, coved at the walls.
    for (const r of ROOMS) {
      if (r.ring) continue;
      P.box(r.cx, 0, r.cz, r.x2 - r.x1, 0.012, r.z2 - r.z1, r.hot ? '#c4d2d8' : '#dfe5e8');
    }
    P.box(0, 0, 11.5, 42, 0.008, 3, '#e6eaec'); P.box(0, 0, -11.5, 42, 0.008, 3, '#e6eaec'); P.box(-19.5, 0, 0, 3, 0.008, 20, '#e6eaec'); P.box(19.5, 0, 0, 3, 0.008, 20, '#e6eaec');

    const ext = { cap: C.capExt, color: '#cfd4d8', t: 0.32 };
    wall(P, 'z', -HX, -HZ, HZ, { ...ext, gaps: [[0, 1.3]] });
    wall(P, 'z', HX, -HZ, HZ, ext);
    wall(P, 'x', -HZ, -HX, HX, ext);
    wall(P, 'x', HZ, -HX, HX, { ...ext, h: 0.55 });
    // The containment boundary: thick, sealed, capped in orange.
    const box = { cap: C.capHot, color: C.wallHot, t: 0.34 };
    wall(P, 'z', -18, -10, 10, { ...box, gaps: [[6, 1.1], [-4, 1.1]] });
    wall(P, 'z', 18, -10, 10, { ...box, gaps: [[-1, 1.7], [-7, 1.5, true]] });
    wall(P, 'x', -10, -18, 18, box);
    wall(P, 'x', 10, -18, -2.2, { ...box, sill: 0.95, t: 0.28 });
    wall(P, 'x', 10, -2.2, 18, { ...box, sill: 0.95, t: 0.28, gaps: [[4.6, 1.0, true], [8, 1.5, true]] });
    const mid = { cap: C.cap, color: C.wall };
    wall(P, 'z', -13.6, 2, 10, { ...mid, gaps: [[6, 1.0]] });
    wall(P, 'z', -11, 2, 10, { ...mid, gaps: [[6, 1.0]] });
    wall(P, 'z', -5, 2, 10, { ...mid, cap: C.capHot, gaps: [[8, 1.1], [4, 1.1]], t: 0.26 });
    wall(P, 'z', -2.2, 2, 10, { ...mid, cap: C.capHot, gaps: [[8, 1.1], [4, 1.1]], t: 0.26 });
    wall(P, 'x', 6, -5, -2.2, { ...mid, cap: C.capHot, t: 0.26 });
    wall(P, 'z', 11, 2, 10, { ...mid, gaps: [[5, 1.1]], sill: 1.0 });
    wall(P, 'x', 2, -18, -2.2, mid);
    wall(P, 'x', 2, -2.2, 18, { ...mid, gaps: [[1.5, 1.2], [8, 1.2]], sill: 1.0 });
    wall(P, 'z', -14, -10, 2, { ...mid, gaps: [[-4, 1.0]] });
    wall(P, 'z', -5, -10, 2, { ...mid, cap: C.capHot });
    wall(P, 'z', 5, -10, 2, { ...mid, gaps: [[-4, 1.1]], sill: 1.0 });
    wall(P, 'z', 12, -10, 2, { ...mid, gaps: [[-1, 1.7], [-7, 1.1]] });
    wall(P, 'x', -4, 12, 18, mid);
    core(P, CUT);

    // Clean change: lockers and a bench.
    F.lockers(P, -15.8, 0, 2.4, 0, 8); F.lockers(P, -15.8, 0, 9.6, 2, 8);
    P.box(-15.8, 0, 6, 2.2, 0.45, 0.42, '#b08d62');
    // Personal showers: three stalls you walk through.
    for (const z of [3.4, 8.7]) { P.box(-12.3, 0, z, 2.2, 0.03, 1.9, '#9ec6d4'); P.cyl(-12.3, 2.2, z, 0.14, 0.05, C.steel, 'steel'); P.rod([-12.3, 2.25, z], [-13.3, 2.25, z], 0.025, C.steel, 'steel'); }
    P.box(-12.3, 0.013, 6, 2.2, 0.03, 1.7, '#9ec6d4'); P.cyl(-12.3, 2.3, 6, 0.16, 0.05, C.steel, 'steel'); P.rod([-12.3, 2.33, 6], [-12.3, 2.33, 5.0], 0.025, C.steel, 'steel');
    P.box(-12.3, 0, 4.75, 2.2, 1.9, 0.05, '#9fd0e8', 'glass'); P.box(-12.3, 0, 7.25, 2.2, 1.9, 0.05, '#9fd0e8', 'glass');

    // Suit room: suits on hangers, hoses, a leak-test bench.
    P.rod([-10.6, 2.15, 2.6], [-5.6, 2.15, 2.6], 0.03, C.steel, 'steel');
    for (let i = 0; i < 6; i++) hangingSuit(P, -10.2 + i * 0.86, 2.6, i % 3 === 2 ? C.suitWhite : C.suit);
    for (let i = 0; i < 6; i++) { P.box(-10.2 + i * 0.86, 0, 3.15, 0.34, 0.26, 0.32, C.boot); }
    P.box(-8.2, 0, 9.4, 3.2, 0.8, 0.8, C.cabinet); P.box(-8.2, 0.8, 9.4, 3.3, 0.05, 0.85, C.bench);
    P.box(-9.2, 0.85, 9.4, 0.4, 0.28, 0.3, C.dark); P.box(-9.2, 0.92, 9.24, 0.3, 0.16, 0.01, '#7dff9a', 'glow');
    for (let i = 0; i < 4; i++) P.box(-8.3 + i * 0.42, 0.85, 9.4, 0.26, 0.12, 0.2, ['#6db6e8', '#6db6e8', C.white, C.yellow][i]);
    P.box(-9.4, 0, 7.4, 1.6, 0.45, 0.42, '#b08d62');
    P.coil(-6.4, 2.75, 5.4, 1.05); P.coil(-7.8, 2.75, 5.0, 1.05);
    P.rod([-10.8, 2.8, 5.2], [-2.4, 2.8, 5.2], 0.035, C.breath, 'steel');

    // Two chemical showers, lined in steel.
    for (const z of [8, 4]) {
      P.box(-3.6, 0.012, z, 2.5, 0.05, 3.6, C.steelDark, 'steel');
      for (const x of [-4.55, -2.65]) for (const dz of [-1.45, 1.45]) {
        P.rod([x, 0.2, z + dz], [x, 2.4, z + dz], 0.03, C.steel, 'steel');
        for (let k = 0; k < 5; k++) P.ball(x + (x < -3.6 ? 0.06 : -0.06), 0.5 + k * 0.42, z + dz, 0.045, C.teal, 'matte');
      }
      P.ring(-3.6, 2.42, z, 0.75, 0.035, C.steel, 'steel');
      P.coil(-3.6, 2.7, z + 0.9, 0.7, C.coil, { turns: 7 });
    }

    // The suit laboratory.
    for (const x of [4, 6.4, 8.8]) F.bsc2(P, x, 0, 2.62, 0, { w: 1.7 });
    F.bench(P, 2.2, 0, 6.1, 0, 3.6, 0.85, { shelf: true }); F.bench(P, 2.2, 0, 7.1, 2, 3.6, 0.85);
    F.microscope(P, 1.1, 0.9, 7.2, 2); F.bench(P, 7.4, 0, 6.4, 0, 2.8, 0.85, { shelf: true });
    F.incubator(P, -1.6, 0, 6.2, 1); F.incubator(P, -1.6, 0, 5.4, 1); F.centrifuge(P, 10.4, 0, 7.4, 3);
    F.freezer(P, 10.45, 0, 3, 3, { h: 1.7 });
    P.box(-1.75, 1.3, 9.0, 0.04, 0.6, 0.9, C.dark); P.box(-1.72, 1.34, 9.0, 0.02, 0.52, 0.82, '#4aa3ff', 'glow');
    // Breathing-air rails with coiled hoses to plug into.
    for (const z of [4.3, 8.4]) P.rod([-2, 2.85, z], [10.8, 2.85, z], 0.045, C.breath, 'steel');
    P.rod([-2, 2.85, 4.3], [-2, 2.85, 8.4], 0.045, C.breath, 'steel');
    for (const [x, z] of [[0.2, 4.3], [2.4, 4.3], [10, 4.3], [0, 8.4], [3.1, 8.4], [6.2, 8.4], [9.2, 8.4]]) P.coil(x, 2.82, z, 1.15);
    F.autoclave(P, 8, 0, 10, 0, { depth: 2.0 });
    F.dunk(P, 4.6, 0, 10, 0, { depth: 1.7 });
    P.cyl(1.2, 0.013, 5.2, 0.13, 0.02, C.dark);

    // Pathogen storage: freezers behind a cage, liquid-nitrogen dewars.
    for (let i = 0; i < 5; i++) F.freezer(P, 12.0 + i * 1.12, 0, 2.7, 0);
    for (let i = 0; i < 4; i++) F.dewar(P, 13 + i * 1.0, 0, 8.9);
    F.bench(P, 16.9, 0, 6, 3, 2.2, 0.75);
    for (let i = 0; i <= 12; i++) P.cyl(11.9 + i * 0.48, 0, 4.1, 0.018, 2.0, C.steelDark, 'steel', { seg: 6 });
    P.box(14.8, 1.98, 4.1, 5.9, 0.05, 0.05, C.steelDark, 'steel'); P.box(12.9, 0.9, 4.16, 0.22, 0.28, 0.08, C.red);
    P.rod([11.2, 2.85, 7], [17.6, 2.85, 7], 0.045, C.breath, 'steel'); P.coil(14, 2.82, 7, 1.15); P.coil(16, 2.82, 7, 1.15);

    // Animal room.
    for (const x of [-3.7, -1.7]) F.cageRack(P, x, 0, -9.4, 0);
    for (const z of [-7, -5]) F.cageRack(P, 4.4, 0, z, 3);
    F.bsc2(P, -4.4, 0, -4.2, 1, { w: 1.6 }); F.bench(P, 1.6, 0, -9.5, 0, 2.6, 0.75);
    P.rod([-4.6, 2.85, -4.6], [4.6, 2.85, -4.6], 0.045, C.breath, 'steel'); P.coil(0.2, 2.82, -4.6, 1.15); P.coil(-2.6, 2.82, -4.6, 1.15);
    P.cyl(0, 0.013, -2, 0.13, 0.02, C.dark);

    // Procedure room.
    F.table(P, 8.4, 0, -5.4, 1); F.bench(P, 7.6, 0, -9.5, 0, 3.6, 0.8, { shelf: true }); F.bsc2(P, 10.6, 0, -9.3, 0, { w: 1.5 });
    P.rod([5.4, 2.85, -3], [11.6, 2.85, -3], 0.045, C.breath, 'steel'); P.coil(6.6, 2.82, -3, 1.15); P.coil(10, 2.82, -3, 1.15);
    P.cyl(8.4, 0.013, -2.4, 0.13, 0.02, C.dark);

    // Waste room and its pass-through autoclave; the fumigation airlock.
    F.autoclave(P, 18, 0, -7, 1, { depth: 2.0 });
    for (const z of [-9.3, -8.5]) { P.cyl(13, 0, z, 0.32, 0.9, C.red, 'matte'); P.cyl(13, 0.9, z, 0.34, 0.06, C.dark, 'matte'); }
    F.bench(P, 14.6, 0, -9.5, 0, 1.8, 0.75);
    P.box(16.6, 0, 1.3, 0.8, 1.5, 0.7, C.white); P.box(16.6, 1.0, 0.94, 0.4, 0.3, 0.02, C.dark); P.box(16.6, 1.05, 0.925, 0.3, 0.2, 0.01, '#ffb347', 'glow'); P.cyl(16.6, 1.5, 1.3, 0.1, 0.5, C.dark, 'matte');
    P.box(14.6, 0, -1.2, 1.4, 0.85, 0.8, C.steel, 'steel'); P.box(14.6, 0.85, -1.2, 0.7, 0.55, 0.5, C.white);

    // Cabinet laboratory: a line of Class III gloveboxes, joined end to end.
    F.bsc3(P, -9.6, 0, -7.6, 0, 4); F.bsc3(P, -9.6, 0, -2.6, 0, 3);
    P.box(-6.0, 0, -7.6, 0.9, 1.9, 0.9, C.steel, 'steel'); P.ring(-6.0, 1.3, -7.13, 0.26, 0.03, C.dark, 'steel', 'z');
    F.dunk(P, -13.0, 0, -7.6, 1, { depth: 1.0 }); F.bench(P, -9.6, 0, 1.3, 2, 5, 0.75);
    F.lockers(P, -16.8, 0, 1.6, 2, 4); P.box(-16, 0.013, -8, 2.4, 0.03, 2.4, '#9ec6d4'); P.cyl(-16, 2.25, -8, 0.16, 0.05, C.steel, 'steel'); P.box(-16, 0, -6.7, 3.6, 1.9, 0.05, '#9fd0e8', 'glass');

    // Corridor: pressure gauges by the doors, status panels.
    for (const [x, z] of [[-18.22, 7.3], [-18.22, -2.7]]) { P.box(x, 1.25, z, 0.05, 0.42, 0.34, C.dark); P.box(x - 0.03, 1.4, z, 0.01, 0.16, 0.22, '#7dff9a', 'glow'); }
    P.box(18.24, 1.25, 0.6, 0.05, 0.42, 0.34, C.dark); P.box(18.27, 1.4, 0.6, 0.01, 0.16, 0.22, '#7dff9a', 'glow');

    // Ceiling diffusers (blue) and exhaust grilles (orange) seen edge-on.
    for (const a of AIR) { P.box(a.s[0], 2.78, a.s[1], 0.6, 0.06, 0.6, C.supply, 'glow'); P.box(a.e[0], 2.78, a.e[1], 0.6, 0.06, 0.6, C.dirty, 'glow'); }
    floor.lab.add(P.build(mats));

    // Biohazard signs on the way into the hot side.
    const tex = biohazardTexture({ word: 'BSL-4' });
    const put = (x, y, z, ry, s = 0.62) => { const m = sign(tex, s, s * 1.34); m.position.set(x, y, z); m.rotation.y = ry; floor.lab.add(m); };
    put(-18.2, 1.5, 4.9, -Math.PI / 2); put(-5.15, 1.5, 6.9, -Math.PI / 2); put(-5.15, 1.5, 2.9, -Math.PI / 2); put(18.2, 1.5, -2.3, Math.PI / 2); put(-18.2, 1.5, -5.1, -Math.PI / 2);
  }

  function hangingSuit(P, x, z, color) {
    P.ball(x, 1.5, z, 0.23, color, 'matte', { sz: 0.6, sy: 1.5 }); P.ball(x, 1.05, z, 0.22, color, 'matte', { sz: 0.55, sy: 1.3 });
    for (const s of [-1, 1]) { P.rod([x + s * 0.2, 1.72, z], [x + s * 0.27, 1.05, z], 0.07, color, 'matte'); P.ball(x + s * 0.27, 0.99, z, 0.06, C.white, 'matte'); P.rod([x + s * 0.1, 0.95, z], [x + s * 0.11, 0.36, z], 0.09, color, 'matte'); }
    P.ball(x, 1.95, z, 0.2, '#cfeeff', 'glass'); P.ball(x, 1.95, z - 0.05, 0.19, color, 'matte', { sz: 0.7 });
  }

  function buildFilters() {
    const P = new Parts();
    slab(P);
    const ext = { cap: C.capExt, color: '#cfd4d8', t: 0.3, h: 1.2 };
    wall(P, 'z', -HX, -HZ, HZ, { ...ext, h: 1.6, gaps: [[0, 1.3]] }); wall(P, 'z', HX, -HZ, HZ, ext); wall(P, 'x', -HZ, -HX, HX, { ...ext, h: 2.4 }); wall(P, 'x', HZ, -HX, HX, { ...ext, h: 0.4 });
    core(P, 1.6);
    // Yellow safety walkway.
    P.box(0, 0, 11.4, 38, 0.012, 1.1, '#e8d27a'); P.box(0, 0, 0.7, 38, 0.012, 0.9, '#e8d27a');

    // Supply: two air handlers, HEPA box, main duct and branches.
    for (const z of [-9.8, -5.6]) {
      P.box(-15.6, 0, z, 7.4, 0.2, 3.0, C.concreteDark);
      for (let i = 0; i < 4; i++) { P.box(-18.3 + i * 1.8, 0.2, z, 1.74, 2.3, 2.7, ['#d5e3ec', '#c5d8e4'][i % 2]); P.box(-18.3 + i * 1.8, 0.6, z + 1.36, 0.9, 1.4, 0.03, '#aebfcb'); P.box(-18.0 + i * 1.8, 1.2, z + 1.39, 0.06, 0.3, 0.03, C.dark); }
      P.cyl(-13.4, 1.0, z + 1.38, 0.0001, 0.001, C.dark);
    }
    P.box(-10.4, 0.2, -7.7, 1.9, 2.4, 6.4, C.steel, 'steel');
    for (let i = 0; i < 4; i++) { P.box(-9.43, 0.5, -10 + i * 1.55, 0.05, 1.7, 1.25, '#e9f3f8'); for (let k = 0; k < 7; k++) P.box(-9.4, 0.55, -10.5 + i * 1.55 + k * 0.17, 0.03, 1.6, 0.03, '#a9c3d3'); }
    P.duct([[-9.4, 2.0, -11.2], [-8.2, 2.0, -11.2], [-8.2, DUCT_Y, -11.2], [17.2, DUCT_Y, -11.2]], 0.62, C.supply, 'matte');
    P.duct([[-9.4, 2.0, -11.2], [-13, 2.9, -11.2], [-17, 2.9, -11.2]], 0.5, C.supply, 'matte');
    for (const a of AIR) {
      const x0 = a.s[0], z0 = a.s[1];
      if (z0 > 0) P.duct([[x0, DUCT_Y - 0.4, -11.2], [x0, DUCT_Y - 0.4, z0], [x0, 0, z0]], 0.36, C.supply, 'matte');
      else P.duct([[x0, DUCT_Y - 0.4, -11.2], [x0, DUCT_Y - 0.4, z0], [x0, 0, z0]], 0.36, C.supply, 'matte');
    }

    // Exhaust: room ducts (orange, still contaminated) to four filter trains.
    for (const a of AIR) {
      const tx = TRAIN_X[a.train], [ex, ez] = a.e;
      P.duct([[ex, 0, ez], [ex, DUCT_Y, ez], [tx, DUCT_Y, ez], [tx, DUCT_Y, 10.2], [tx, 1.3, 10.2], [tx, 1.3, 9.2]], 0.4, C.dirty, 'matte');
    }
    for (const x of Object.values(TRAIN_X)) {
      damper(P, x, 1.3, 9.55);
      hepaHousing(P, x, 7.9); hepaHousing(P, x, 4.9);
      P.duct([[x, 1.3, 6.9], [x, 1.3, 5.9]], 0.5, '#ffc08a', 'matte');
      P.duct([[x, 1.3, 3.9], [x, 1.3, -1.8]], 0.5, C.cleanEx, 'matte');
      damper(P, x, 1.3, 3.0);
      // A twin beside it, on standby.
      hepaHousing(P, x + 2.2, 7.9, true); hepaHousing(P, x + 2.2, 4.9, true);
      P.duct([[x, 1.3, 9.35], [x + 2.2, 1.3, 9.35], [x + 2.2, 1.3, 8.9]], 0.3, C.dirty, 'matte');
      P.duct([[x + 2.2, 1.3, 6.9], [x + 2.2, 1.3, 5.9]], 0.4, C.steel, 'steel');
      P.duct([[x + 2.2, 1.3, 3.9], [x + 2.2, 1.3, 2.4], [x, 1.3, 2.4]], 0.3, C.steel, 'steel');
    }
    P.duct([[-12, 1.3, -1.8], [15.5, 1.3, -1.8]], 0.8, C.cleanEx, 'matte');
    // Two exhaust fans.
    for (const x of FAN_X) {
      P.duct([[x, 1.3, -1.8], [x, 1.3, -4.4]], 0.7, C.cleanEx, 'matte');
      P.box(x, 0, FAN_Z, 3.2, 0.25, 3.0, C.concreteDark);
      P.rod([x - 0.55, 1.55, FAN_Z], [x + 0.55, 1.55, FAN_Z], 1.3, '#3f6f9c', 'matte', { seg: 30 });
      P.ring(x + 0.56, 1.55, FAN_Z, 0.72, 0.06, C.dark, 'matte', 'x');
      P.box(x + 1.35, 0.25, FAN_Z, 0.9, 0.9, 0.8, C.dark); P.rod([x + 0.95, 1.0, FAN_Z], [x + 1.8, 1.0, FAN_Z], 0.36, '#5b6670', 'matte');
      P.box(x, 2.6, FAN_Z - 0.3, 0.9, 2.5, 0.9, C.cleanEx, 'matte');
    }
    // Header tank for the chemical shower: runs on gravity if the power fails.
    P.box(-4.8, 0, -2.2, 2.2, 0.8, 1.6, C.steelDark); P.cyl(-4.8, 0.8, -2.2, 0.75, 1.5, '#2fa7a0', 'matte', { seg: 24 }); P.ball(-4.8, 2.3, -2.2, 0.75, '#2fa7a0', 'matte', { sy: 0.35, seg: 24 });
    floor.filters.add(P.build(mats));
    const m = sign(textTexture(['SHOWER', 'RESERVE'], { size: 78, fg: '#ffffff' }), 1.1, 0.55); m.position.set(-4.8, 1.6, -1.42); floor.filters.add(m);
  }

  // A bag-in/bag-out filter housing: the round door is where a dirty filter is
  // drawn into a sealed bag.
  function hepaHousing(P, x, z, spare = false) {
    P.box(x, 0, z, 1.5, 0.35, 1.6, C.steelDark, 'steel');
    P.box(x, 0.35, z, 1.7, 1.95, 1.9, spare ? '#c6ced4' : '#e6ecef', spare ? 'matte' : 'steel');
    P.rod([x + 0.8, 1.3, z], [x + 0.95, 1.3, z], 0.62, spare ? '#8d979f' : C.white, 'matte', { seg: 24 });
    P.ring(x + 0.95, 1.3, z, 0.62, 0.04, C.dark, 'matte', 'x');
    P.box(x + 0.97, 1.25, z, 0.05, 0.1, 0.7, C.dark);
    P.box(x, 2.3, z, 1.2, 0.08, 1.3, spare ? '#8d979f' : '#b8c4cc', 'steel');
    P.cyl(x - 0.45, 2.36, z - 0.5, 0.11, 0.16, C.white, 'matte'); P.cyl(x - 0.1, 2.36, z - 0.5, 0.05, 0.22, C.red, 'matte', { seg: 8 });
    if (!spare) for (let k = 0; k < 9; k++) P.box(x - 0.6 + k * 0.15, 2.385, z + 0.15, 0.06, 0.02, 0.8, '#f3f7f9');
  }
  function damper(P, x, y, z) {
    P.box(x, y - 0.36, z, 0.86, 0.72, 0.16, C.steelDark, 'steel'); P.box(x + 0.6, y - 0.1, z, 0.34, 0.34, 0.26, C.yellow); P.box(x + 0.6, y + 0.24, z, 0.1, 0.06, 0.1, '#7dff9a', 'glow');
  }

  function buildRoof() {
    const P = new Parts();
    P.box(0, -0.3, 0, HX * 2 + 0.8, 0.35, HZ * 2 + 0.8, '#aeb5bb');
    P.box(-23.2, -0.3, 0, 4.4, 0.35, 8.4, '#aeb5bb');
    for (const [x, z, w, d] of [[0, 13.2, 42.8, 0.3], [0, -13.2, 42.8, 0.3], [21.2, 0, 0.3, 26.8], [-21.2, 0, 0.3, 26.8]]) P.box(x, 0, z, w, 0.8, d, '#c8cdd1');
    // Stacks: tall, so what little leaves is thrown high and diluted.
    for (const x of FAN_X) {
      P.box(x, 0, FAN_Z - 0.3, 1.7, 0.7, 1.7, C.concreteDark); P.cyl(x, 0.7, FAN_Z - 0.3, 0.55, 6.4, C.steel, 'steel', { seg: 24, top: 0.82 });
      P.ring(x, 2.6, FAN_Z - 0.3, 0.54, 0.05, C.steelDark, 'steel'); P.ring(x, 5.2, FAN_Z - 0.3, 0.49, 0.05, C.red, 'matte');
      for (const a of [0.6, 2.7, 4.8]) P.rod([x + Math.cos(a) * 0.5, 4.8, FAN_Z - 0.3 + Math.sin(a) * 0.5], [x + Math.cos(a) * 2.2, 0, FAN_Z - 0.3 + Math.sin(a) * 2.2], 0.02, C.steelDark, 'steel', { seg: 5 });
    }
    // Intake hood, well away from the exhaust.
    P.box(-13, 0, -7.5, 7.4, 2.2, 5.6, '#9fb4c2'); P.box(-13, 2.2, -7.5, 7.8, 0.2, 6, C.steelDark);
    for (let i = 0; i < 8; i++) P.box(-13, 0.3 + i * 0.22, -4.67, 6.8, 0.1, 0.05, '#dbe7ee');
    // Chillers.
    for (const x of [-10, -4, 2]) { P.box(x, 0.2, 7, 4.6, 1.9, 3, '#cdd3d8'); for (const dx of [-1.1, 1.1]) { P.cyl(x + dx, 2.1, 7, 0.95, 0.25, C.steelDark, 'steel', { seg: 24 }); P.cyl(x + dx, 2.36, 7, 0.8, 0.02, C.dark, 'matte', { seg: 24 }); } }
    P.box(13, 0.0, 6, 5, 2.6, 4, '#bfc6cb'); P.box(13, 2.6, 6, 5.4, 0.18, 4.4, C.steelDark);
    floor.roof.add(P.build(mats));
  }

  // The outside walls. Three bands, one per floor, hidden as the floors open.
  function buildShell() {
    const bands = [['support', 0, 5], ['lab', 5, 9], ['filters', 9, 14]].map(([id, y0, y1]) => {
      const P = new Parts();
      const h = y1 - y0 - 0.02, W = HX + 0.35, D = HZ + 0.35;
      const base = id === 'support' ? '#8c969d' : id === 'lab' ? '#dde2e5' : '#aab3ba';
      P.box(0, 0, D, W * 2, h, 0.3, base); P.box(0, 0, -D, W * 2, h, 0.3, base); P.box(W, 0, 0, 0.3, h, D * 2, base); P.box(-W, 0, 0, 0.3, h, D * 2, base);
      P.box(-23.4, 0, 0, 4.4, h, 8.6, '#7d8890'); P.box(-25.62, 0.4, 0, 0.04, h - 0.6, 1.2, '#8fd0f0', 'glow');
      if (id === 'support') {
        // Glazed lobby, blast-resistant plinth, dock door.
        P.box(-15, 0.4, D + 0.16, 10.5, 3.6, 0.04, '#274556'); for (let i = 0; i < 8; i++) P.box(-20 + i * 1.45, 0.4, D + 0.2, 0.09, 3.6, 0.08, C.dark);
        P.box(-15, 4.1, D + 1.1, 12, 0.2, 2.2, '#4b555e'); P.box(-15, 2.2, D + 0.2, 10, 0.05, 0.05, '#ffe7b0', 'glow');
        for (let i = 0; i < 9; i++) P.box(-2 + i * 2.6, 3.2, D + 0.16, 1.4, 0.7, 0.04, '#2b3f4b');
      } else if (id === 'lab') {
        for (let i = 0; i < 14; i++) P.box(-19.4 + i * 3, 0, D + 0.17, 0.12, h, 0.05, '#c2c9ce');
        for (let i = 0; i < 6; i++) P.box(-16.4 + i * 6, 1.3, D + 0.17, 2.6, 1.1, 0.04, i % 2 ? '#ffdf9a' : '#2b4657', i % 2 ? 'glow' : 'matte');
        P.box(0, 0, D + 0.18, W * 2, 0.16, 0.08, C.orange); P.box(W + 0.18, 0, 0, 0.08, 0.16, D * 2, C.orange); P.box(-W - 0.18, 0, 0, 0.08, 0.16, D * 2, C.orange);
      } else {
        for (let j = 0; j < 9; j++) { P.box(0, 0.7 + j * 0.42, D + 0.17, W * 2 - 2, 0.2, 0.06, '#8b959d'); P.box(W + 0.17, 0.7 + j * 0.42, 0, 0.06, 0.2, D * 2 - 2, '#8b959d'); }
      }
      const g = P.build(mats);
      g.position.y = y0;
      worlds.site.add(g);
      return { id, g, y0, k: 0 };
    });
    const s = {
      closed: false,
      update(dt) {
        let shut = true;
        for (const b of bands) {
          // Shown when the building is closed, or under the floor being viewed.
          const want = mode === 'outside' || lift[b.id].below ? 1 : 0;
          b.k += clamp(want - b.k, -dt * 2.2, dt * 1.6);
          b.g.visible = b.k > 0.01;
          // Bands drop into the ground as the building opens.
          b.g.position.y = b.y0 - (1 - ease(b.k)) * (b.y0 + 6);
          if (b.k < 0.98) shut = false;
        }
        s.closed = shut;
      },
    };
    return s;
  }

  /* ----- Risers: pipes between floors, stretched as the building opens ----- */
  function buildRisers() {
    const list = [];
    for (const a of AIR) {
      list.push({ a: ['lab', a.s[0], 2.85, a.s[1]], b: ['filters', a.s[0], 0, a.s[1]], r: 0.17, c: C.supply });
      list.push({ a: ['lab', a.e[0], 2.85, a.e[1]], b: ['filters', a.e[0], 0, a.e[1]], r: 0.19, c: C.dirty });
    }
    for (const x of FAN_X) list.push({ a: ['filters', x, 5.05, FAN_Z - 0.3], b: ['roof', x, 0, FAN_Z - 0.3], r: 0.42, c: C.cleanEx });
    list.push({ a: ['filters', -13, 2.6, -7.5], b: ['roof', -13, 0, -7.5], r: 0.9, c: C.supply });
    for (const d of DRAINS) list.push({ a: ['support', d.from[0], 3.3, d.from[1]], b: ['lab', d.from[0], -0.45, d.from[1]], r: 0.09, c: '#a9b23a' });
    list.push({ a: ['support', 8.2, 2.0, 8.4], b: ['lab', 8.2, -0.45, 8.4], r: 0.07, c: C.breath });
    list.push({ a: ['lab', -3.6, 2.5, 6.4], b: ['filters', -4.8, 0, -2.2], r: 0.06, c: '#2fa7a0' });
    const geo = new THREE.CylinderGeometry(1, 1, 1, 14, 1, true);
    const im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.2 }), list.length);
    const col = new THREE.Color(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    list.forEach((r, i) => im.setColorAt(i, col.set(r.c)));
    im.frustumCulled = false;
    im.castShadow = true;
    worlds.site.add(im);
    // Horizontal drain runs hang under the lab floor and live with the support floor.
    const P = new Parts();
    // Each starts at a flange, where the pipe comes down from the lab above.
    for (const d of DRAINS) {
      P.duct([[d.from[0], 3.3, d.from[1]], [d.from[0], 3.3, -2]], 0.13, '#a9b23a', 'steel');
      P.cyl(d.from[0], 3.3, d.from[1], 0.09, 0.4, '#a9b23a', 'steel'); P.cyl(d.from[0], 3.68, d.from[1], 0.19, 0.07, C.steelDark, 'steel');
    }
    P.duct([[8.2, 2.0, 6.2], [8.2, 2.0, 8.4]], 0.09, C.breath, 'steel');
    floor.support.add(P.build(mats));
    return {
      update() {
        list.forEach((r, i) => {
          const on = floor[r.a[0]].visible && floor[r.b[0]].visible && !lift[r.a[0]].gone && !lift[r.b[0]].gone;
          P3(r.a, V1); P3(r.b, V2);
          V3.subVectors(V2, V1);
          const L = V3.length();
          if (!on || L < 0.02) M.makeScale(0, 0, 0);
          else { Q.setFromUnitVectors(up, V3.normalize()); M.compose(V1.add(V2).multiplyScalar(0.5), Q, S.set(r.r, L, r.r)); }
          im.setMatrixAt(i, M);
        });
        im.instanceMatrix.needsUpdate = true;
      },
    };
  }

  /* ----- Doors ----- */
  function buildDoors() {
    const out = [];
    for (const d of DOORS) {
      const apr = d.kind === 'apr';
      const w = d.id.startsWith('d-lock') ? 1.6 : apr ? 1.02 : d.axis === 'x' ? 1.12 : 0.95;
      const g = new THREE.Group();
      g.position.set(d.x, 0, d.z);
      if (d.axis === 'z') g.rotation.y = Math.PI / 2;
      const fr = new Parts();
      const fc = apr ? C.steel : '#7d8890';
      for (const s of [-1, 1]) fr.box((s * (w + 0.06)) / 2, 0, 0, 0.09, 2.14, 0.4, fc, apr ? 'steel' : 'matte');
      fr.box(0, 2.08, 0, w + 0.16, 0.09, 0.4, fc, apr ? 'steel' : 'matte');
      g.add(fr.build(mats));
      const pv = new THREE.Group();
      pv.position.set(-w / 2, 0, 0);
      const dp = new Parts();
      dp.box(w / 2, 0.02, 0, w - 0.03, 2.05, apr ? 0.13 : 0.06, apr ? '#d5dde2' : '#b9c7d1', apr ? 'steel' : 'matte');
      dp.box(w / 2, 1.15, 0, w * 0.42, 0.6, apr ? 0.15 : 0.08, '#17303d');
      dp.box(w * 0.86, 1.0, 0, 0.06, 0.22, 0.24, C.dark, 'steel');
      if (apr) {
        for (const y of [0.03, 1.99]) dp.box(w / 2, y, 0, w - 0.04, 0.05, 0.17, C.orange);
        for (const x of [0.03, w - 0.05]) dp.box(x, 0.03, 0, 0.05, 2.0, 0.17, C.orange);
        const [, py] = [0, 1.15]; void py;
      }
      pv.add(dp.build(mats));
      g.add(pv);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), new THREE.MeshBasicMaterial({ color: '#28e07a', toneMapped: false }));
      lamp.position.set(0, 2.32, 0.18);
      const lamp2 = lamp.clone(); lamp2.material = lamp.material; lamp2.position.z = -0.18;
      if (d.lock) g.add(lamp, lamp2);
      floor.lab.add(g);
      out.push({ d, pv, lamp, dir: d.id === 'd-chemA1' || d.id === 'd-chemB1' ? -1 : 1 });
    }
    return {
      update(view) {
        const b = view.b;
        for (const o of out) {
          const l = b.linkOf[o.d.id];
          o.pv.rotation.y = -o.dir * ease(clamp(l.open, 0, 1)) * 1.65;
          if (o.d.lock) {
            const blocked = b.links.some((m) => m !== l && m.door.lock === o.d.lock && (m.want > 0 || m.open > 0.02));
            o.lamp.material.color.set(l.open > 0.02 || l.want ? '#ffc21c' : blocked ? '#ff3b30' : '#28e07a');
          }
        }
      },
    };
  }

  /* ----- Pressure tints: each room's floor coloured by its live pressure ----- */
  function buildTints() {
    const list = ROOMS.map((r) => {
      let geo;
      if (r.ring) {
        const s = new THREE.Shape([[-20.8, -12.8], [20.8, -12.8], [20.8, 12.8], [-20.8, 12.8]].map((p) => new THREE.Vector2(...p)));
        s.holes.push(new THREE.Path([[-18.1, -10.1], [18.1, -10.1], [18.1, 10.1], [-18.1, 10.1]].map((p) => new THREE.Vector2(...p))));
        geo = new THREE.ShapeGeometry(s);
        geo.rotateX(Math.PI / 2);
        geo.scale(1, -1, 1);
      } else {
        geo = new THREE.PlaneGeometry(r.x2 - r.x1 - 0.1, r.z2 - r.z1 - 0.1);
        geo.rotateX(-Math.PI / 2);
      }
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, toneMapped: false }));
      m.position.set(r.ring ? 0 : r.cx, 0.035, r.ring ? 0 : r.cz);
      m.renderOrder = 1;
      floor.lab.add(m);
      return { r, m };
    });
    let k = 0;
    return {
      update(dt, view) {
        k += clamp((view.pressure ? 1 : 0) - k, -dt * 2, dt * 2);
        for (const { r, m } of list) {
          const P = view.b.zoneOf[r.id].shown;
          const bad = P > 3;
          m.material.color.set(bad ? '#ff2d2d' : pressureColor(P));
          const pulse = bad ? 0.25 * (0.5 + 0.5 * Math.sin(time * 7)) : 0;
          // Even without the overlay, hot rooms carry a faint warm cast.
          m.material.opacity = Math.max(k * 0.78, r.hot ? 0.07 : 0, bad ? 0.45 : 0) + pulse;
          if (!bad && k < 0.05 && r.hot) m.material.color.set('#ff7b2e');
          m.visible = m.material.opacity > 0.01;
        }
      },
    };
  }

  /* ----- Flow particles ----- */
  function buildFlows() {
    const sys = [];
    // Points along each route: [floor, x, y, z, colour, spread].
    for (const a of AIR) {
      const r = ROOM[a.room], tx = TRAIN_X[a.train], [sx, sz] = a.s, [ex, ez] = a.e;
      const fan = a.train === 'd' || a.train === 'b' ? 1 : 0, fx = FAN_X[fan];
      const mid = [];
      const dirt = r.hot || a.room === 'cabLab' ? C.dirty : '#8fd3ff';
      mid.push(['lab', sx, 2.7, sz, C.supply, 0.12]);
      mid.push(['lab', lerp(r.x1, r.x2, 0.35), 1.6, lerp(r.z1, r.z2, 0.4), C.supply, 0.9]);
      mid.push(['lab', lerp(r.x1, r.x2, 0.6), 1.1, lerp(r.z1, r.z2, 0.65), dirt, 0.9]);
      mid.push(['lab', ex, 2.6, ez, dirt, 0.15]);
      const pts = [
        ['roof', -13, 6, 2, C.supply, 2.2], ['roof', -13, 1.4, -4, C.supply, 1.6], ['roof', -13, 0.2, -7.5, C.supply, 0.5],
        ['filters', -13, 1.5, -7.7, C.supply, 0.8], ['filters', -9.4, 2.0, -11.2, C.supply, 0.12], ['filters', -8.2, DUCT_Y, -11.2, C.supply, 0.12],
        ['filters', sx, DUCT_Y, -11.2, C.supply, 0.1], ['filters', sx, DUCT_Y - 0.4, sz, C.supply, 0.08],
        ...mid,
        ['filters', ex, 0.4, ez, dirt, 0.08], ['filters', ex, DUCT_Y, ez, dirt, 0.1], ['filters', tx, DUCT_Y, ez, dirt, 0.1], ['filters', tx, DUCT_Y, 10.2, dirt, 0.1],
        ['filters', tx, 1.3, 10.1, dirt, 0.1], ['filters', tx, 1.6, 7.9, dirt, 0.4], ['filters', tx, 1.6, 6.4, '#bfe8a0', 0.12], ['filters', tx, 1.6, 4.9, C.cleanEx, 0.4],
        ['filters', tx, 1.3, -1.8, C.cleanEx, 0.12], ['filters', fx, 1.3, -1.8, C.cleanEx, 0.18], ['filters', fx, 1.4, FAN_Z, C.cleanEx, 0.5], ['filters', fx, 4.4, FAN_Z - 0.3, C.cleanEx, 0.2],
        ['roof', fx, 1, FAN_Z - 0.3, C.cleanEx, 0.2], ['roof', fx, 7.2, FAN_Z - 0.3, C.cleanEx, 0.2], ['roof', fx + 2, 13, FAN_Z - 1, C.cleanEx, 1.6], ['roof', fx + 7, 19, FAN_Z - 2, C.cleanEx, 3.2],
      ];
      sys.push({ kind: 'air', pts, n: Math.round(a.n * (mobile ? 1.2 : 2.4)), room: a.room, speed: 5.2, size: 0.1, fade: true });
    }
    DRAINS.forEach((d, i) => {
      const tx = TANK_X[i % 3];
      sys.push({
        kind: 'waste', n: d.n, speed: 2.3, size: 0.075, pts: [
          ['lab', d.from[0], 0.05, d.from[1], C.waste, 0.1], ['support', d.from[0], 3.3, d.from[1], C.waste, 0.02], ['support', d.from[0], 3.3, -2, C.waste, 0.03], ['support', tx, 3.3, -2, C.waste, 0.03],
          ['support', tx, 3.3, TANK_Z, C.waste, 0.03], ['support', tx, 1.7, TANK_Z, '#ff8a3c', 0.6], ['support', tx, 1.2, -8.6, '#ff5a3c', 0.5], ['support', tx, 0.6, -10.6, C.cooked, 0.05], ['support', tx, 0.6, -11, C.cooked, 0.05],
          ['support', 10.6, 0.6, -11, C.cooked, 0.05], ['support', 10.6, 0.6, -13.4, C.cooked, 0.05], ['ground', 10.6, 0.1, -24, C.cooked, 0.1],
        ],
      });
    });
    for (const [x, z, y] of [[2.4, 4.3, 1.7], [9.2, 8.4, 1.7], [-2.6, -4.6, 1.7], [14, 7, 1.7], [-6.4, 5.4, 1.75]]) {
      sys.push({
        kind: 'breath', n: 16, speed: 4.4, size: 0.07, pts: [
          ['support', 3.2, 1.8, 6.2, '#bfeaff', 0.1], ['support', 8.2, 2.0, 6.2, '#bfeaff', 0.05], ['support', 8.2, 2.0, 8.4, '#bfeaff', 0.05], ['lab', 8.2, 0.1, 8.4, '#bfeaff', 0.03],
          ['lab', 8.2, 2.85, 8.4, '#bfeaff', 0.03], ['lab', x, 2.85, 8.4, '#bfeaff', 0.03], ['lab', x, 2.85, z, '#bfeaff', 0.03], ['lab', x, y, z, '#bfeaff', 0.04],
        ],
      });
    }
    const total = sys.reduce((n, s) => n + s.n, 0);
    const im = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ toneMapped: false }), total);
    im.frustumCulled = false;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    worlds.site.add(im);
    const rnd = mulberry(7);
    let i0 = 0;
    for (const s of sys) {
      s.cols = s.pts.map((p) => new THREE.Color(p[4]));
      s.w = s.pts.map(() => new THREE.Vector3());
      s.cum = new Float32Array(s.pts.length);
      s.i0 = i0; i0 += s.n;
      s.p = Array.from({ length: s.n }, (_, i) => ({ u: (i + rnd()) / s.n, j: [rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1], v: 0.85 + rnd() * 0.3 }));
      for (let i = 0; i < s.n; i++) im.setColorAt(s.i0 + i, s.cols[0]);
    }
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), col = new THREE.Color();
    return {
      update(dt, view) {
        const scale = clamp(camera.position.distanceTo(controls.target) / 34, 0.5, 2.3);
        let any = false;
        for (const s of sys) {
          const on = view.flows[s.kind];
          const f = s.kind === 'air' ? view.b.fexh : s.kind === 'waste' ? 1 : view.b.air.source === 'none' ? 0 : 1;
          if (on) {
            any = true;
            s.pts.forEach((p, i) => P3(p, s.w[i]));
            s.cum[0] = 0;
            for (let i = 1; i < s.w.length; i++) s.cum[i] = s.cum[i - 1] + s.w[i].distanceTo(s.w[i - 1]);
          }
          const L = s.cum[s.cum.length - 1] || 1;
          for (let i = 0; i < s.n; i++) {
            const q = s.p[i];
            if (!on) { M.makeScale(0, 0, 0); im.setMatrixAt(s.i0 + i, M); continue; }
            q.u += (s.speed * f * q.v * dt * (0.6 + scale * 0.5)) / L;
            if (q.u >= 1) q.u -= 1;
            const d = q.u * L;
            let k = 1;
            while (k < s.cum.length - 1 && s.cum[k] < d) k++;
            const t = clamp((d - s.cum[k - 1]) / Math.max(1e-6, s.cum[k] - s.cum[k - 1]), 0, 1);
            const a = s.pts[k - 1], b = s.pts[k];
            const sp = lerp(a[5], b[5], t);
            V1.lerpVectors(s.w[k - 1], s.w[k], t);
            V1.x += q.j[0] * sp; V1.y += q.j[1] * sp * 0.7; V1.z += q.j[2] * sp;
            // Hide what is on a floor that isn't on show.
            const vis = shownOn(a[0]) && shownOn(b[0]);
            let r = s.size * scale;
            if (s.fade && k >= s.cum.length - 1) r *= 1 - t;
            M.compose(V1, Q, vis ? S.set(r, r, r) : S.set(0, 0, 0));
            im.setMatrixAt(s.i0 + i, M);
            im.setColorAt(s.i0 + i, col.lerpColors(s.cols[k - 1], s.cols[k], t));
          }
        }
        im.visible = any;
        im.instanceMatrix.needsUpdate = true;
        im.instanceColor.needsUpdate = true;
      },
    };
  }
  function shownOn(f) {
    if (f === 'ground') return true;
    if (mode === 'outside') return f === 'roof';
    return floorShown(f);
  }

  /* ----- Arrows at the doors: which way the air is leaking ----- */
  function buildArrows() {
    const geo = new THREE.ConeGeometry(0.24, 0.62, 12);
    geo.rotateX(Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false });
    const list = DOORS.map((d) => {
      const g = new THREE.Group();
      for (let i = 0; i < 3; i++) g.add(new THREE.Mesh(geo, mat.clone()));
      g.position.set(d.x, 0.35, d.z);
      floor.lab.add(g);
      return { d, g };
    });
    return {
      update(view) {
        for (const { d, g } of list) {
          g.visible = view.pressure;
          if (!view.pressure) continue;
          const f = view.b.doorFlow(d.id);
          const s = Math.sign(f.dP) || 1;
          g.rotation.y = d.axis === 'z' ? (s * Math.PI) / 2 : s > 0 ? Math.PI : 0;
          if (d.id === 'd-lock2') g.rotation.y = (-s * Math.PI) / 2;
          const open = view.b.linkOf[d.id].open;
          const k = clamp(Math.abs(f.dP) / 8, 0, 1) * (d.kind === 'apr' && open < 0.02 ? 0.45 : 1);
          g.children.forEach((c, i) => {
            const u = (time * (0.8 + open * 1.2) + i / 3) % 1;
            c.position.z = lerp(-1.1, 1.1, u);
            c.scale.setScalar(k * (0.55 + open * 0.8) * Math.sin(Math.PI * u) + 0.001);
            c.material.color.set(view.b.zoneOf.lab.P > 2 ? '#ff3b30' : '#ffffff');
          });
        }
      },
    };
  }

  /* ----- Security rings: nested boundaries drawn as walls of light ----- */
  function buildRings() {
    const defs = [
      ['ground', 50, 34, 0, 0, 3.6, '#4aa3ff'], ['ground', 21.6, 13.6, 0, 0, 3.0, '#ffd21f'], ['lab', 18.2, 10.2, 0, 0, 3.0, '#ff7b2e'], ['lab', 3.5, 4, 14.5, 6, 2.8, '#ff3b57'],
    ];
    const list = defs.map(([f, hx, hz, cx, cz, h, c]) => {
      const pts = [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz], [-hx, -hz]];
      const pos = [], alpha = [], idx = [];
      pts.forEach(([x, z], i) => { pos.push(cx + x, 0, cz + z, cx + x, h, cz + z); alpha.push(1, 0); if (i) { const k = i * 2; idx.push(k - 2, k, k - 1, k - 1, k, k + 1); } });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      const col = new THREE.Color(c), cols = [];
      alpha.forEach((a) => cols.push(col.r, col.g, col.b, a));
      g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 4));
      g.setIndex(idx);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
      m.renderOrder = 6;
      floor[f].add(m);
      const line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts.slice(0, 4).map(([x, z]) => new THREE.Vector3(cx + x, 0.06, cz + z))), new THREE.LineBasicMaterial({ color: c, transparent: true, toneMapped: false }));
      floor[f].add(line);
      return { m, line };
    });
    let k = 0;
    return {
      update(dt, view) {
        k += clamp((view.security ? 1 : 0) - k, -dt * 2, dt * 2);
        list.forEach(({ m, line }, i) => {
          m.visible = line.visible = k > 0.01;
          m.material.opacity = k * (0.5 + 0.18 * Math.sin(time * 2 - i * 0.9));
          line.material.opacity = k;
        });
      },
    };
  }

  /* ----- Showers and smoke ----- */
  function buildSprays() {
    const make = (x, z, w, d, color, n, size) => {
      const pos = new Float32Array(n * 3), v = new Float32Array(n);
      for (let i = 0; i < n; i++) { pos[i * 3] = x + (Math.random() - 0.5) * w; pos[i * 3 + 1] = Math.random() * 2.4; pos[i * 3 + 2] = z + (Math.random() - 0.5) * d; v[i] = 3 + Math.random() * 2.5; }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const m = new THREE.Points(g, new THREE.PointsMaterial({ color, size, transparent: true, opacity: 0.75, depthWrite: false }));
      m.visible = false;
      floor.lab.add(m);
      return { m, pos, v, n, g };
    };
    const S1 = { chemA: make(-3.6, 8, 2.1, 3.0, '#8ff0e0', 420, 0.055), chemB: make(-3.6, 4, 2.1, 3.0, '#8ff0e0', 420, 0.055), shower: make(-12.3, 6, 1.1, 1.1, '#bfe6ff', 220, 0.045) };
    // The spill: a puff that drifts and thins as the air changes.
    const puffTex = (() => {
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const g = c.getContext('2d'); const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      r.addColorStop(0, 'rgba(255,150,70,0.9)'); r.addColorStop(0.5, 'rgba(255,120,50,0.35)'); r.addColorStop(1, 'rgba(255,110,40,0)');
      g.fillStyle = r; g.fillRect(0, 0, 64, 64);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
    })();
    const puffs = Array.from({ length: 26 }, (_, i) => {
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, transparent: true, depthWrite: false, opacity: 0, toneMapped: false }));
      m.visible = false; floor.lab.add(m);
      return { m, u: i / 26, s: (i * 0.618) % 1 };
    });
    return {
      update(dt, view) {
        for (const [k, s] of Object.entries(S1)) {
          s.m.visible = !!view.spray[k];
          if (!s.m.visible) continue;
          for (let i = 0; i < s.n; i++) { s.pos[i * 3 + 1] -= s.v[i] * dt; if (s.pos[i * 3 + 1] < 0.05) s.pos[i * 3 + 1] = 2.4; }
          s.g.attributes.position.needsUpdate = true;
        }
        const a = view.b.aerosol, vis = a > 0 ? clamp(1 + Math.log10(a) / 4, 0, 1) : 0;
        for (const p of puffs) {
          p.m.visible = vis > 0.01;
          if (!p.m.visible) continue;
          p.u = (p.u + dt * 0.09 * (0.3 + view.b.fexh)) % 1;
          const ang = p.s * 40 + time * 0.3, w = Math.sin(Math.PI * Math.min(1, p.u * 2)) * 1.6;
          p.m.position.set(lerp(3.4, 10.2, Math.pow(p.u, 1.4)) + Math.cos(ang) * w, 0.4 + p.u * 2.1 + Math.sin(ang * 1.3) * 0.3, lerp(5.0, 9.0, p.u) + Math.sin(ang) * w * 0.8);
          p.m.scale.setScalar(1.1 + p.u * 1.6);
          p.m.material.opacity = vis * 0.55 * Math.sin(Math.PI * clamp(p.u * 1.05, 0.02, 1));
        }
      },
    };
  }

  /* ----- People ----- */
  function buildPeople() {
    const crowd = [];
    const add = (kind, f, x, z, ry, pose, i, hose) => {
      const p = makePerson(kind, mats, i);
      p.group.position.set(x, 0, z);
      p.group.rotation.y = ry;
      floor[f].add(p.group);
      const o = { p, pose, f, home: [x, z, ry] };
      if (hose) { o.hose = makeHose(hose[3] || C.coil); floor[f].add(o.hose.mesh); o.hang = new THREE.Vector3(hose[0], hose[1], hose[2]); }
      crowd.push(o);
      return o;
    };
    const w1 = add('suit', 'lab', 6.4, 3.72, Math.PI, 'work', 1, [6.0, 2.82, 4.3]);
    const w2 = add('suit', 'lab', 2.6, 8.0, Math.PI, 'work', 2, [3.1, 2.82, 8.4, '#ff5a3c']);
    add('suit', 'lab', -2.0, -8.3, Math.PI, 'work', 3, [-2.6, 2.82, -4.6]);
    add('suit', 'lab', -6.7, 6.1, 0.12, 'stand', 0, [-7.1, 2.76, 5.2]);
    add('scrubs', 'lab', -10.3, -6.7, Math.PI, 'work', 0);
    add('scrubs', 'lab', -8.8, -1.7, Math.PI, 'work', 4);
    add('coat', 'lab', 6.4, 11.9, Math.PI, 'stand', 1);
    add('street', 'support', -6.2, 9.0, Math.PI, 'work', 2); add('street', 'support', -2.2, 9.0, Math.PI, 'work', 0);
    add('guard', 'support', -14, 5.4, 0, 'stand', 1); add('guard', 'ground', -23.4, 27.2, -1.2, 'stand', 3); add('guard', 'support', -10.2, 11.6, -Math.PI / 2, 'stand', 4);
    add('coat', 'support', 0.6, -1.4, Math.PI, 'stand', 2); add('coat', 'filters', 6.2, 9.6, 2.4, 'stand', 3);
    const rm = new Map(crowd.map((c) => [c.p, new THREE.Vector3()]));

    // You: changes clothes along the way, so one figure per outfit.
    const yg = new THREE.Group();
    yg.visible = false;
    worlds.site.add(yg);
    const outfits = {};
    for (const k of ['street', 'scrubs', 'towel', 'suit']) { outfits[k] = makePerson(k, mats, 1); outfits[k].group.visible = false; yg.add(outfits[k].group); }
    const halo = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.62, 40), new THREE.MeshBasicMaterial({ color: '#ffd21f', transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = 0.06;
    yg.add(halo);
    const yHose = makeHose();
    worlds.site.add(yHose.mesh);
    const buddy = add('suit', 'lab', 4, 5, 0, 'stand', 4);
    buddy.p.group.visible = false;
    const you = {
      f: 'ground', x: 0, z: 0, ry: 0, path: [], outfit: 'street', pose: 'stand', speed: 2.6, on: false, hose: null, lying: 0,
      pos(out) { return out.set(you.x, floor[you.f].position.y + 0.9, you.z); },
    };
    const api2 = {
      you, moving: false, w1, w2, buddy,
      update(dt, view) {
        for (const c of crowd) {
          if (c === buddy) continue;
          c.p.group.visible = c.leave ? false : true;
          if (c.f === 'ground' || floor[c.f].visible) c.p.update(dt, c.pose);
          if (c.hose) {
            c.hose.mesh.visible = c.p.group.visible;
            const v = rm.get(c.p);
            const g = c.p.group;
            v.set(0.24, 1.05, 0.22).applyAxisAngle(V3.set(0, 1, 0), g.rotation.y).add(g.position);
            if (!c.hung || c.hung.distanceToSquared(v) > 1e-5) { c.hose.set(c.hang, v); c.hung = v.clone(); }
          }
        }
        yg.visible = you.on;
        yHose.mesh.visible = false;
        api2.moving = false;
        if (!you.on) return;
        let pose = you.pose;
        if (you.path.length) {
          const [f, tx, tz] = you.path[0];
          if (f !== you.f) { you.f = f; you.x = tx; you.z = tz; you.path.shift(); }
          else {
            const dx = tx - you.x, dz = tz - you.z, d = Math.hypot(dx, dz), st = you.speed * dt;
            if (d <= st) { you.x = tx; you.z = tz; you.path.shift(); }
            else { you.x += (dx / d) * st; you.z += (dz / d) * st; turnTo(Math.atan2(dx, dz), dt); }
          }
          pose = you.lying ? 'stand' : 'walk';
          api2.moving = true;
        } else if (you.face !== undefined && you.face !== null) turnTo(you.face, dt);
        yg.position.set(you.x, floor[you.f].position.y, you.z);
        yg.rotation.y = you.ry;
        you.lyingNow = (you.lyingNow || 0) + ((you.lying ? 1 : 0) - (you.lyingNow || 0)) * Math.min(1, dt * 4);
        for (const [k, o] of Object.entries(outfits)) {
          o.group.visible = k === you.outfit && shownOn(you.f);
          if (o.group.visible) { o.update(dt, pose, you.speed / 2.6); o.group.rotation.x = -you.lyingNow * Math.PI / 2; o.group.position.y = you.lyingNow * 0.3; }
        }
        halo.visible = shownOn(you.f);
        halo.scale.setScalar(1 + 0.12 * Math.sin(time * 4));
        if (you.hose && you.outfit === 'suit' && floor.lab.visible && you.f === 'lab') {
          V1.set(0.24, 1.05, 0.22).applyAxisAngle(V3.set(0, 1, 0), you.ry).add(yg.position);
          V2.set(you.hose[0], floor.lab.position.y + 2.82, you.hose[1]);
          yHose.set(V2, V1);
          yHose.mesh.visible = true;
        }
      },
    };
    function turnTo(a, dt) {
      let d = ((a - you.ry + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (d < -Math.PI) d += Math.PI * 2;
      you.ry += d * Math.min(1, dt * 9);
    }
    return api2;
  }

  function buildFanWheels() {
    const list = FAN_X.map((x) => {
      const P = new Parts();
      for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; P.boxAt(0, Math.cos(a) * 0.4, Math.sin(a) * 0.4, 0.06, 0.62, 0.16, '#e4ebef', 'steel', a + 0.35, 0, 0); }
      P.ball(0, 0, 0, 0.17, C.dark, 'matte');
      const g = P.build(mats, { cast: false });
      g.position.set(x + 0.58, 1.55, FAN_Z);
      floor.filters.add(g);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), new THREE.MeshBasicMaterial({ color: '#28e07a', toneMapped: false }));
      lamp.position.set(x + 1.35, 1.55, FAN_Z + 0.2);
      floor.filters.add(lamp);
      return { g, lamp };
    });
    return {
      update(dt, view) {
        list.forEach((o, i) => {
          const f = view.b.fan[i];
          o.g.rotation.x += f.speed * dt * 14;
          o.lamp.material.color.set(!f.ok || !f.on ? '#ff3b30' : f.speed > 0.2 ? '#28e07a' : '#ffc21c');
        });
      },
    };
  }

  /* ----- A box of light round whatever is selected ----- */
  function buildSelection() {
    const mat = new THREE.LineBasicMaterial({ color: '#2563eb', transparent: true, opacity: 0.95, toneMapped: false });
    const m = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), mat);
    m.visible = false;
    worlds.site.add(m);
    return {
      mat,
      update() {
        const t = selected && THINGS[selected];
        m.visible = !!t && shownOn(t.box[0]);
        if (!m.visible) return;
        t.pick.updateWorldMatrix(true, false);
        const p = t.pick.geometry.parameters, k = 1 + 0.012 * Math.sin(time * 3);
        m.position.setFromMatrixPosition(t.pick.matrixWorld);
        m.scale.set(p.width * k, p.height * k, p.depth * k);
      },
    };
  }

  resize();
  applyTheme();
  setFloors('all', true);
  focus('overview', { instant: true });

  return {
    renderer, camera, controls, VIEWS, THINGS,
    frame, focus, focusExtra, showWorld,
    people, get world() { return world; }, get mode() { return mode; }, get viewId() { return viewId; },
    setFloors(m) { showWorld('site'); setFloors(m); },
    setSelected(id) { selected = id && (THINGS[id] || labels[id]) ? id : null; },
    setOffset(x, y) { offset.tx = x; offset.ty = y; },
    setAccent(c) { selection.mat.color.set(c); },
    setDark(d) { dark = d; applyTheme(); },
    autoRotate(on) { controls.autoRotate = on; },
    get rotating() { return controls.autoRotate; },
    follow(on, view) {
      follow = on;
      // Aim at where the floor will settle, not where it is mid-slide.
      if (on && view) {
        const a = people.you.pos(new THREE.Vector3()), o = new THREE.Vector3(...view);
        a.y = BASE[people.you.f] + LIFT[people.you.f] * openTo + 0.9;
        if (camera.aspect < 0.8) o.multiplyScalar(1.3);
        flyTo(a, a.clone().add(o), false, 1.2);
      }
    },
    lookAt(f, t, off, dur = 1.4) {
      const y = BASE[f] + (openTo ? LIFT[f] : 0);
      const T = new THREE.Vector3(t[0], y + t[1], t[2]);
      const o = new THREE.Vector3(...off);
      if (camera.aspect < 0.8) o.multiplyScalar(1.35);
      flyTo(T, T.clone().add(o), false, dur);
    },
  };
}

/* ----------------------------------------------------------------------------
 * Shared bits
 * ------------------------------------------------------------------------- */

// Light to dark violet-blue with depth of vacuum; the widgets use it too.
const PRESSURE_STOPS = [[0, [214, 232, 246]], [-25, [158, 197, 236]], [-60, [96, 146, 219]], [-100, [72, 92, 190]], [-140, [66, 46, 140]], [-260, [40, 18, 84]]];
function pressureRGB(P) {
  const s = PRESSURE_STOPS;
  if (P >= 0) return s[0][1];
  for (let i = 1; i < s.length; i++) if (P >= s[i][0]) { const t = (P - s[i - 1][0]) / (s[i][0] - s[i - 1][0]); return s[i][1].map((v, k) => Math.round(lerp(s[i - 1][1][k], v, t))); }
  return s[s.length - 1][1];
}
const pressureColor = (P) => { const [r, g, b] = pressureRGB(P); return `rgb(${r}, ${g}, ${b})`; };

function mulberry(a) {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

B4.scene = { createScene, VIEWS, THINGS, pressureColor };
})(window.BSL4 = window.BSL4 || {}, window.THREE);
