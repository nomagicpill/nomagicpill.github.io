/*
 * The BSL-4 explainer's two side worlds, built the first time a topic needs
 * them (scene.js calls build):
 *   levels   four small labs in a row, BSL-1 to BSL-4, each on a taller plinth
 *   virions  the viruses at one scale, beside a HEPA filter fibre and the 0.3
 *            micrometre test particle. One unit is 20 nanometres. Sizes are the
 *            ICTV figures quoted in the page's Sources topic; shapes are
 *            simplified and colours are invented (viruses have none).
 * Becomes BSL4.dioramas.
 */
(function (B4, THREE) {
'use strict';
const { C, F, makePerson, makeHose, sign, biohazardTexture, textTexture } = B4.kit;

const LEVEL_X = { bsl1: -20.4, bsl2: -7.0, bsl3: 6.8, bsl4: 21.2 };
const PLINTH = { bsl1: 0.5, bsl2: 1.0, bsl3: 1.6, bsl4: 3.1 };
const LEVEL_NAME = {
  bsl1: ['BSL-1', 'Good habits'], bsl2: ['BSL-2', 'Contain the splash'], bsl3: ['BSL-3', 'Contain the air'], bsl4: ['BSL-4', 'Contain everything'],
};

const NM = 1 / 20;
const VIRUS = {
  'v-ebola': { name: 'Ebola virus', sub: '97 × 805 nm', at: [-34, 5, 0], r: 15, topic: 'filoviruses' },
  'v-marburg': { name: 'Marburg virus', sub: '80 × 665 nm', at: [-11, 14, -7], r: 12, topic: 'filoviruses' },
  'v-nipah': { name: 'Nipah virus', sub: '~150 nm, varies widely', at: [-9, -5.5, 6], r: 6, topic: 'henipaviruses' },
  'v-lassa': { name: 'Lassa virus', sub: '~120 nm (40–200)', at: [3.5, -4.5, 8], r: 5, topic: 'arenaviruses' },
  'v-cchf': { name: 'CCHF virus', sub: '~100 nm', at: [13.5, -5, 7], r: 4.5, topic: 'tickborne' },
  'v-tbe': { name: 'Tick-borne flavivirus', sub: '50 nm', at: [21, -5, 8], r: 3, topic: 'tickborne' },
  'v-variola': { name: 'Smallpox virus', sub: '200 × 200 × 250 nm', at: [30, 2, 2], r: 9, topic: 'smallpox' },
  'v-test': { name: 'HEPA test particle', sub: '300 nm (0.3 µm)', at: [14, 13, -4], r: 9, topic: 'hepa' },
  'v-fibre': { name: 'One HEPA filter fiber', sub: 'about 650 nm thick here', at: [2, 2, -46], r: 20, topic: 'hepa' },
};

function build({ worlds, mats, labels, addLabel, onPick, pickables, P: Parts }) {
  const anchors = {};
  const spin = [];
  const folk = [];
  const hoses = [];
  const drips = [];

  buildLevels();
  buildVirions();

  function pick(world, id, x, y, z, w, h, d) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial());
    m.material.visible = false;
    m.position.set(x, y, z);
    m.userData = { id, vol: w * h * d, world };
    worlds[world].add(m);
    pickables.push(m);
  }

  /* ----------------------------------------------------------------------
   * BSL-1 to BSL-4
   * ------------------------------------------------------------------- */
  function buildLevels() {
    const g = worlds.levels;
    const floorMat = new THREE.MeshStandardMaterial({ color: '#8f9aa2', roughness: 0.9 });
    const disc = new THREE.Mesh(new THREE.CircleGeometry(120, 64), floorMat);
    disc.rotation.x = -Math.PI / 2;
    disc.receiveShadow = true;
    g.add(disc);

    const W = 11, D = 7.4, H = 3;
    const base = (P, id, trim) => {
      const y = PLINTH[id], x = LEVEL_X[id];
      if (id !== 'bsl4') { P.box(x, 0, 0, W + 0.5, y - 0.12, D + 0.5, '#59646d'); }
      else {
        // The BSL-4 plinth is open: the effluent plant lives in the basement.
        P.box(x, 0, 0, W + 0.5, 0.12, D + 0.5, '#59646d'); P.box(x, 0, -D / 2 - 0.1, W + 0.5, y - 0.12, 0.3, '#59646d');
        for (const s of [-1, 1]) P.box(x + s * (W / 2 + 0.1), 0, 0, 0.3, y - 0.12, D + 0.5, '#59646d');
        P.box(x, y - 0.3, 0, W + 0.5, 0.2, D + 0.5, '#7b868e');
      }
      P.box(x, y - 0.12, 0, W + 0.56, 0.12, D + 0.56, trim);
      P.box(x, y, 0, W, 0.012, D, id === 'bsl1' ? '#d9d3c4' : '#d6dee2');
      return [x, y];
    };
    const wallY = (P, x, y, trim, o = {}) => {
      const col = o.col || C.wall;
      // Back, and a left wall with a doorway; the front and right stay open.
      P.box(x, y, -D / 2, W, H, 0.18, col);
      P.box(x, y + H, -D / 2, W + 0.04, 0.06, 0.22, trim, 'glow');
      P.box(x - W / 2, y, -1.9, 0.18, H, D - 3.8, col); P.box(x - W / 2, y, 2.95, 0.18, H, 1.5, col); P.box(x - W / 2, y + 2.15, 1.05, 0.18, H - 2.15, 2.3, col);
      P.box(x - W / 2, y + H, 0, 0.22, 0.06, D, trim, 'glow');
      P.box(x - W / 2, y, 2.05, 0.2, 2.15, 0.3, col); P.box(x - W / 2, y, 0.05, 0.2, 2.15, 0.3, col);
      P.box(x + W / 2, y, 0, 0.1, 0.5, D, col); P.box(x + W / 2, y + 0.5, 0, 0.05, H - 0.5, D, '#b7def0', 'glass'); P.box(x + W / 2, y + H, 0, 0.14, 0.06, D, trim, 'glow');
    };
    const door = (P, x, y, z, color, { thick = 0.06, open = 0.5, apr = false } = {}) => {
      const w = 1.5, a = open;
      P.boxAt(x + Math.sin(a) * w * 0.5, y + 1.05, z + 0.75 - Math.cos(a) * w * 0.5, thick, 2.06, w, color, apr ? 'steel' : 'matte', 0, -a, 0);
      P.boxAt(x + Math.sin(a) * w * 0.5, y + 1.5, z + 0.75 - Math.cos(a) * w * 0.5, thick + 0.02, 0.5, 0.55, '#17303d', 'matte', 0, -a, 0);
    };
    const sink = (P, x, y, z, free) => {
      P.box(x, y, z, 0.7, 0.8, 0.5, C.cabinet); P.box(x, y + 0.8, z, 0.74, 0.07, 0.54, C.steel, 'steel');
      P.rod([x, y + 0.87, z - 0.18], [x, y + 1.12, z - 0.18], 0.02, C.steel, 'steel'); P.rod([x, y + 1.12, z - 0.18], [x, y + 1.1, z + 0.02], 0.02, C.steel, 'steel');
      if (free) P.box(x, y + 0.95, z - 0.22, 0.1, 0.06, 0.03, '#4aa3ff', 'glow');
    };
    const put = (kind, x, y, z, ry, pose, i) => { const p = makePerson(kind, mats, i); p.group.position.set(x, y, z); p.group.rotation.y = ry; g.add(p.group); folk.push({ p, pose }); return p; };
    const plate = (tex, x, y, z, w, h, ry = 0) => { const m = sign(tex, w, h); m.position.set(x, y, z); m.rotation.y = ry; g.add(m); };
    const bigName = (id, x) => plate(textTexture([LEVEL_NAME[id][0]], { size: 150, fg: '#ffffff', w: 640, h: 180 }), x - 4.2, PLINTH[id] / 2 - 0.04, D / 2 + 0.3, id === 'bsl1' ? 1.25 : 2.4, id === 'bsl1' ? 0.35 : 0.675);

    // 1: an ordinary teaching lab.
    {
      const P = new Parts();
      const [x, y] = base(P, 'bsl1', '#7fb069');
      wallY(P, x, y, '#7fb069');
      door(P, x - W / 2, y, 1.05, '#a9764a');
      F.bench(P, x + 0.4, y, -3.1, 0, 5.4, 0.8, { shelf: true }); F.bench(P, x + 1.2, y, 0.6, 0, 4, 0.9);
      F.microscope(P, x + 0.6, y + 0.9, 0.55, 0); sink(P, x - 4.4, y, -3.2);
      P.box(x + 3.2, y + 1.3, -D / 2 + 0.1, 1.8, 1.2, 0.05, '#9fd4f2'); P.box(x + 3.65, y + 1.3, -D / 2 + 0.16, 0.85, 1.2, 0.04, '#e6f5fd', 'matte');
      for (let i = 0; i < 5; i++) P.cyl(x + 4.5, y + 0.0 + i * 0.001, 1.8, 0.2, 0.42, '#6d5442', 'matte'); P.ball(x + 4.5, y + 0.9, 1.8, 0.45, '#5b7d4e', 'matte');
      P.cyl(x + 2.2, y + 0.9, 0.6, 0.13, 0.26, '#d9eef7', 'matte', { top: 0.35 }); P.cyl(x + 2.2, y + 0.9, 0.6, 0.12, 0.09, '#f2d27a', 'matte', { top: 0.85 });
      g.add(P.build(mats));
      put('coat', x + 1.2, y, 1.45, Math.PI, 'work', 0); put('street', x - 2.6, y, -1.0, 2.2, 'stand', 2);
      bigName('bsl1', x);
      pick('levels', 'bsl1', x, y + 1.5, 0, W, 3.4, D);
      anchors.bsl1 = [x, y + 4.1, -2];
    }
    // 2: add the cabinet, the sign, the autoclave, the eyewash.
    {
      const P = new Parts();
      const [x, y] = base(P, 'bsl2', '#f2c230');
      wallY(P, x, y, '#f2c230');
      door(P, x - W / 2, y, 1.05, '#8fa5b3', { open: 0.35 });
      F.bsc2(P, x + 2.6, y, -3.2, 0, { w: 1.9, duct: false }); F.bench(P, x - 1.2, y, -3.1, 0, 4, 0.8, { shelf: true }); F.bench(P, x + 1.4, y, 1.0, 0, 3.2, 0.9);
      sink(P, x - 4.5, y, -3.2); F.incubator(P, x + 4.6, y, -3.1, 0);
      P.box(x + 4.6, y, 0.8, 1, 1.5, 1, C.steel, 'steel'); P.ring(x + 4.6, y + 0.9, 1.31, 0.3, 0.04, C.dark, 'steel', 'z'); P.box(x + 4.6, y + 1.35, 1.31, 0.5, 0.1, 0.02, '#7dff9a', 'glow');
      P.cyl(x - 4.5, y + 1.3, -3.52, 0.12, 0.1, '#28a865', 'matte'); P.box(x - 3.2, y, 2.6, 0.4, 0.7, 0.4, C.red); P.box(x - 3.2, y + 0.7, 2.6, 0.44, 0.06, 0.44, C.dark);
      g.add(P.build(mats));
      put('coat', x + 2.6, y, -2.1, Math.PI, 'work', 1); put('coat', x - 0.6, y, 1.9, Math.PI, 'work', 3);
      plate(biohazardTexture({ word: 'BSL-2' }), x - W / 2 - 0.11, y + 1.55, 2.95, 0.62, 0.83, -Math.PI / 2); plate(biohazardTexture({ word: 'BSL-2' }), x - 3.4, y + 1.9, -D / 2 + 0.11, 0.62, 0.83);
      bigName('bsl2', x);
      pick('levels', 'bsl2', x, y + 1.5, 0, W, 3.4, D);
      anchors.bsl2 = [x, y + 4.1, -2];
    }
    // 3: add the anteroom, sealed surfaces and inward, ducted air.
    {
      const P = new Parts();
      const [x, y] = base(P, 'bsl3', '#f0892b');
      wallY(P, x, y, '#f0892b', { col: '#e6ecef' });
      door(P, x - W / 2, y, 1.05, '#8fa5b3', { open: 0 });
      // Anteroom: a second self-closing door.
      P.box(x - W / 2 + 2.6, y, -1.9, 0.14, H, D - 3.8, '#e6ecef'); P.box(x - W / 2 + 2.6, y, 2.95, 0.14, 0.9, 1.5, '#e6ecef'); P.box(x - W / 2 + 2.6, y + 0.9, 2.95, 0.05, H - 0.9, 1.5, '#b7def0', 'glass'); P.box(x - W / 2 + 2.6, y + 2.15, 1.05, 0.14, H - 2.15, 2.3, '#e6ecef'); P.box(x - W / 2 + 2.6, y + H, 0, 0.18, 0.06, D, '#f0892b', 'glow');
      door(P, x - W / 2 + 2.6, y, 1.05, '#8fa5b3', { open: 0 });
      F.bsc2(P, x + 0.6, y, -3.2, 0, { w: 1.8, ductTo: 3.5 }); F.bsc2(P, x + 3.0, y, -3.2, 0, { w: 1.8, ductTo: 3.5 }); F.bench(P, x + 2.2, y, 0.9, 0, 3.4, 0.9);
      F.incubator(P, x + 4.9, y, -3.1, 0); sink(P, x - 2.1, y, -3.2, true); F.lockers(P, x - 4.4, y, -3.3, 0, 3);
      P.box(x + 4.8, y, 1.4, 1, 1.9, 1.1, C.steel, 'steel'); P.ring(x + 4.8, y + 1.0, 1.97, 0.3, 0.04, C.dark, 'steel', 'z');
      // Ducted exhaust, straight outdoors.
      P.duct([[x + 0.6, y + 3.5, -3.3], [x + 4.4, y + 3.5, -3.3], [x + 4.4, y + 5.6, -3.3]], 0.42, C.dirty, 'matte'); P.box(x + 4.4, y + 4.2, -3.3, 0.9, 0.9, 0.9, C.white, 'steel');
      P.box(x - 1.4, y + 3.35, -3.0, 0.5, 0.08, 0.5, C.supply, 'glow');
      g.add(P.build(mats));
      put('papr', x + 0.6, y, -2.1, Math.PI, 'work', 1); put('papr', x + 2.6, y, 1.8, Math.PI, 'work', 2); put('scrubs', x - 4.2, y, 0.2, 0.6, 'stand', 4);
      plate(biohazardTexture({ word: 'BSL-3' }), x - W / 2 - 0.11, y + 1.55, 2.95, 0.62, 0.83, -Math.PI / 2); plate(biohazardTexture({ word: 'BSL-3' }), x + 1.8, y + 2.45, -D / 2 + 0.11, 0.5, 0.67);
      bigName('bsl3', x);
      pick('levels', 'bsl3', x, y + 1.5, 0, W, 3.4, D);
      anchors.bsl3 = [x - 1, y + 4.1, -2];
      drips.push({ kind: 'air', x: x - W / 2 - 0.9, y: y + 1.0, z: 1.05, len: 4.4, n: 4 });
    }
    // 4: a sealed box, everything filtered, cooked or washed on the way out.
    {
      const P = new Parts();
      const [x, y] = base(P, 'bsl4', '#ff5a1f');
      wallY(P, x, y, '#ff5a1f', { col: '#dfe8ec' });
      door(P, x - W / 2, y, 1.05, '#d5dde2', { open: 0, thick: 0.16, apr: true });
      const cx = x - W / 2 + 2.4;
      P.box(cx, y, -1.9, 0.2, H, D - 3.8, '#dfe8ec'); P.box(cx, y, 2.95, 0.2, 0.5, 1.5, '#dfe8ec'); P.box(cx, y + 0.5, 2.95, 0.06, H - 0.5, 1.5, '#b7def0', 'glass'); P.box(cx, y + 2.15, 1.05, 0.2, H - 2.15, 2.3, '#dfe8ec'); P.box(cx, y + H, 0, 0.24, 0.06, D, '#ff5a1f', 'glow');
      door(P, cx, y, 1.05, '#d5dde2', { open: 0, thick: 0.16, apr: true });
      // Shower rig.
      P.box(x - W / 2 + 1.2, y + 0.012, 1.05, 2.0, 0.05, 2.4, C.steelDark, 'steel'); P.ring(x - W / 2 + 1.2, y + 2.5, 1.05, 0.7, 0.04, C.steel, 'steel');
      for (const dx of [0.35, 2.05]) for (let k = 0; k < 5; k++) P.ball(x - W / 2 + dx, y + 0.5 + k * 0.42, 0.0, 0.05, C.teal);
      F.bsc2(P, x + 0.2, y, -3.2, 0, { w: 1.8, ductTo: 3.5 }); F.bsc2(P, x + 2.5, y, -3.2, 0, { w: 1.8, ductTo: 3.5 }); F.freezer(P, x + 4.5, y, -3.1, 0); F.bench(P, x + 1.4, y, 0.9, 0, 3.0, 0.9);
      F.autoclave(P, x + W / 2, y, 1.2, 1, { depth: 1.8 });
      P.rod([x - 2.8, y + 2.85, -0.9], [x + 5.2, y + 2.85, -0.9], 0.045, C.breath, 'steel'); for (const dx of [-1.9, 1.4, 4.4]) P.coil(x + dx, y + 2.82, -0.9, 1.15);
      // Exhaust through two HEPA filters in series; supply through one.
      P.duct([[x + 0.2, y + 3.5, -3.3], [x + 3.2, y + 3.5, -3.3], [x + 3.2, y + 4.4, -3.3]], 0.42, C.dirty, 'matte'); P.box(x + 3.2, y + 4.4, -3.3, 1, 0.9, 1, C.white, 'steel'); P.box(x + 3.2, y + 5.3, -3.3, 0.42, 0.35, 0.42, '#ffc08a'); P.box(x + 3.2, y + 5.65, -3.3, 1, 0.9, 1, C.white, 'steel'); P.box(x + 3.2, y + 6.55, -3.3, 0.42, 1.1, 0.42, C.cleanEx);
      P.box(x - 2, y + 3.05, -3.3, 0.42, 1.2, 0.42, C.supply); P.box(x - 2, y + 4.25, -3.3, 1, 0.9, 1, C.white, 'steel'); P.box(x - 2, y + 5.15, -3.3, 0.42, 1.0, 0.42, C.supply);
      // The effluent tank below.
      P.tank(x + 1.4, 1.35, 0.6, 0.85, 4.6, 'x', '#b9c6cf', 'steel'); for (const dx of [-0.4, 3.2]) P.box(x + dx, 0.12, 0.6, 0.4, 0.6, 1.3, C.steelDark);
      P.rod([x - W / 2 + 1.2, y - 0.3, 1.05], [x - W / 2 + 1.2, 2.3, 1.05], 0.08, '#a9b23a', 'steel'); P.duct([[x - W / 2 + 1.2, 2.35, 1.05], [x + 1.4, 2.35, 1.05], [x + 1.4, 2.2, 1.05]], 0.14, '#a9b23a', 'steel');
      P.box(x - 3.2, 0.12, 0.4, 1.1, 1.5, 0.9, '#3c7fb8'); P.box(x - 3.2, 1.0, 0.86, 0.5, 0.2, 0.02, '#7dff9a', 'glow');
      g.add(P.build(mats));
      const a = put('suit', x + 0.2, y, -1.95, Math.PI, 'work', 1); const b = put('suit', x + 2.2, y, 1.95, Math.PI, 'work', 2);
      [[a, x - 1.9 + 1.2], [b, x + 1.4]].forEach(([p, hx], i) => { const h = makeHose(i ? '#ff5a3c' : C.coil); g.add(h.mesh); const v = new THREE.Vector3(0.24, 1.05, 0.22).applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI).add(p.group.position); h.set(new THREE.Vector3(hx, y + 2.82, -0.9), v); hoses.push(h); });
      plate(biohazardTexture({ word: 'BSL-4' }), x - W / 2 - 0.11, y + 1.55, 2.95, 0.62, 0.83, -Math.PI / 2); plate(biohazardTexture({ word: 'BSL-4' }), x + 1.35, y + 2.45, -D / 2 + 0.11, 0.5, 0.67);
      plate(textTexture(['BSL-4'], { size: 150, fg: '#ffffff', w: 640, h: 180 }), x - 3.4, 2.35, D / 2 + 0.3, 2.2, 0.62);
      pick('levels', 'bsl4', x, y + 1.0, 0, W, 5.4, D);
      anchors.bsl4 = [x - 1.2, y + 4.1, -2];
      drips.push({ kind: 'air', x: x - W / 2 - 0.9, y: y + 1.0, z: 1.05, len: 4.0, n: 4 });
    }
    const arrowGeo = new THREE.ConeGeometry(0.16, 0.45, 10); arrowGeo.rotateZ(-Math.PI / 2);
    for (const d of drips) d.m = Array.from({ length: d.n }, () => { const m = new THREE.Mesh(arrowGeo, new THREE.MeshBasicMaterial({ color: '#7cc4ff', toneMapped: false })); m.position.set(d.x, d.y, d.z); g.add(m); return m; });
    for (const [id, [name, sub]] of Object.entries(LEVEL_NAME)) addLabel(id, name, sub, () => onPick && onPick(id));
  }

  /* ----------------------------------------------------------------------
   * Viruses to scale
   * ------------------------------------------------------------------- */
  function buildVirions() {
    const g = worlds.virions;
    const mat = (color, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.55, metalness: 0.0 }, o));
    const add = (id, obj, speed = 0.12) => {
      const v = VIRUS[id];
      const h = new THREE.Group();
      h.position.set(...v.at);
      h.add(obj);
      g.add(h);
      spin.push({ h, obj, speed, y0: v.at[1], ph: spin.length * 1.3, id });
      pick('virions', id, v.at[0], v.at[1], v.at[2], v.r * 1.7, v.r * (id === 'v-ebola' || id === 'v-marburg' ? 1.7 : 1.5), v.r * 1.2);
      return h;
    };
    // Instanced surface spikes: a stalk and a knob.
    const spikes = (pts, { len, knob, color, stalk }) => {
      const grp = new THREE.Group();
      const kg = new THREE.SphereGeometry(knob, 8, 6), sg = new THREE.CylinderGeometry(knob * 0.35, knob * 0.35, len, 5);
      const k = new THREE.InstancedMesh(kg, mat(color), pts.length), s = new THREE.InstancedMesh(sg, mat(stalk || color), pts.length);
      const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
      pts.forEach(([p, n], i) => {
        Q.setFromUnitVectors(up, n);
        k.setMatrixAt(i, M.compose(p.clone().addScaledVector(n, len), Q, one));
        s.setMatrixAt(i, M.compose(p.clone().addScaledVector(n, len / 2), Q, one));
      });
      grp.add(k, s);
      return grp;
    };
    const fib = (n, r, wob = null) => Array.from({ length: n }, (_, i) => {
      const y = 1 - (2 * (i + 0.5)) / n, a = i * 2.39996, q = Math.sqrt(1 - y * y);
      const d = new THREE.Vector3(Math.cos(a) * q, y, Math.sin(a) * q);
      return [d.clone().multiplyScalar(r * (wob ? wob(d) : 1)), d];
    });
    const lumpy = (r, wob, seg = 40) => {
      const s = new THREE.SphereGeometry(r, seg, seg >> 1), p = s.attributes.position, d = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) { d.fromBufferAttribute(p, i).normalize(); p.setXYZ(i, d.x * r * wob(d), d.y * r * wob(d), d.z * r * wob(d)); }
      s.computeVertexNormals();
      return s;
    };
    const filament = (pts, dia, col, knobCol) => {
      const R = (dia * NM) / 2 - 0.45;
      const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
      const grp = new THREE.Group();
      const L = curve.getLength();
      grp.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 160, R, 20, false), mat(col, { transparent: true, opacity: 0.72 })));
      for (const u of [0, 1]) { const c = new THREE.Mesh(new THREE.SphereGeometry(R, 20, 14), mat(col, { transparent: true, opacity: 0.72 })); c.position.copy(curve.getPointAt(u)); grp.add(c); }
      // The coiled nucleocapsid carrying the RNA.
      const fr = curve.computeFrenetFrames(400, false), coil = [];
      for (let i = 0; i <= 400; i++) { const u = i / 400, a = u * L * 3.2, p = curve.getPointAt(u); coil.push(p.addScaledVector(fr.normals[i], Math.cos(a) * R * 0.52).addScaledVector(fr.binormals[i], Math.sin(a) * R * 0.52)); }
      grp.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coil), 1400, 0.16, 5, false), mat('#ffe2b8')));
      const list = [], rings = Math.floor(L / 0.95);
      for (let i = 0; i < rings; i++) { const u = (i + 0.5) / rings, k = Math.round(u * 400), p = curve.getPointAt(u); for (let j = 0; j < 11; j++) { const a = (j / 11) * Math.PI * 2 + i * 0.4; const n = fr.normals[k].clone().multiplyScalar(Math.cos(a)).addScaledVector(fr.binormals[k], Math.sin(a)); list.push([p.clone().addScaledVector(n, R), n]); } }
      grp.add(spikes(list, { len: 0.42, knob: 0.22, color: knobCol }));
      return grp;
    };

    add('v-ebola', filament([[-13, -11, 0], [-10, -5, 1], [-7, 1, 0], [-3, 7, -1], [2, 10.5, 0], [7, 8.5, 1], [7.5, 3.5, 1.5], [3.5, 2.5, 1]], 97, '#e4572e', '#ffd1a1'), 0.1);
    add('v-marburg', filament([[-10, -2, 0], [-5, 1.5, 1], [0, 2, 0], [5, 0.4, -1], [10, 2.6, 0], [13.5, 6.5, 1], [13, 10, 1]], 80, '#c2378a', '#ffc4e4'), -0.09);

    const n1 = (d) => 1 + 0.1 * Math.sin(d.x * 3 + 1) * Math.cos(d.y * 2.6) + 0.05 * Math.sin(d.z * 5);
    const nip = new THREE.Group(), rn = (150 * NM) / 2 - 0.6;
    nip.add(new THREE.Mesh(lumpy(rn, n1), mat('#7b5bd6', { transparent: true, opacity: 0.68 })), spikes(fib(260, rn, n1), { len: 0.5, knob: 0.2, color: '#d9ccff' }));
    const knot = []; for (let i = 0; i <= 260; i++) { const a = i / 260 * Math.PI * 14; knot.push(new THREE.Vector3(Math.cos(a) * rn * 0.6 * Math.cos(a * 0.21), Math.sin(a * 0.37) * rn * 0.62, Math.sin(a) * rn * 0.6)); }
    nip.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(knot), 700, 0.2, 6, false), mat('#ffe2b8')));
    add('v-nipah', nip, 0.16);

    const las = new THREE.Group(), rl = (120 * NM) / 2 - 0.45, n2 = (d) => 1 + 0.05 * Math.sin(d.x * 4 + d.z * 3);
    las.add(new THREE.Mesh(lumpy(rl, n2), mat('#e0a100')), spikes(fib(190, rl, n2), { len: 0.4, knob: 0.24, color: '#fff0b8' }));
    add('v-lassa', las, -0.14);

    const cc = new THREE.Group(), rc = (100 * NM) / 2 - 0.4;
    cc.add(new THREE.Mesh(new THREE.SphereGeometry(rc, 36, 24), mat('#12908f')), spikes(fib(170, rc), { len: 0.36, knob: 0.17, color: '#b5f2e6' }));
    add('v-cchf', cc, 0.15);

    // Flaviviruses are smooth: a tight coat of 180 flat envelope proteins.
    const fl = new THREE.Group(), rf = (50 * NM) / 2;
    fl.add(new THREE.Mesh(new THREE.IcosahedronGeometry(rf * 0.97, 3), mat('#4f9d3a', { flatShading: true })));
    const tiles = fib(180, rf * 0.96), tm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.17, 0.09, 0.3), mat('#bfe69a'), 180), MM = new THREE.Matrix4(), QQ = new THREE.Quaternion();
    tiles.forEach(([p, n], i) => { QQ.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n); tm.setMatrixAt(i, MM.compose(p, QQ, new THREE.Vector3(1, 1, 1))); });
    fl.add(tm);
    add('v-tbe', fl, 0.2);

    // Poxviruses are bricks, big enough to have been seen in a light microscope.
    const box = new THREE.BoxGeometry(200 * NM, 200 * NM, 250 * NM, 22, 22, 28), bp = box.attributes.position, hv = new THREE.Vector3(100 * NM, 100 * NM, 125 * NM), v = new THREE.Vector3(), core = new THREE.Vector3(), rr = 3.2;
    for (let i = 0; i < bp.count; i++) {
      v.fromBufferAttribute(bp, i);
      core.set(Math.max(-hv.x + rr, Math.min(hv.x - rr, v.x)), Math.max(-hv.y + rr, Math.min(hv.y - rr, v.y)), Math.max(-hv.z + rr, Math.min(hv.z - rr, v.z)));
      const d = v.clone().sub(core).normalize();
      const ridge = 0.16 * Math.sin(v.x * 2.4 + v.y * 1.7) * Math.cos(v.z * 2.1 - v.y * 1.1);
      v.copy(core).addScaledVector(d, rr + ridge);
      bp.setXYZ(i, v.x, v.y, v.z);
    }
    box.computeVertexNormals();
    const pox = new THREE.Group();
    pox.add(new THREE.Mesh(box, mat('#a8622f')));
    const strands = fib(150, 1).map(([, n]) => { const p = new THREE.Vector3(n.x * hv.x, n.y * hv.y, n.z * hv.z).multiplyScalar(0.99); const m = Math.max(Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)); p.multiplyScalar(Math.min(1.08, 0.86 / m * 0.98)); return [p, n]; });
    pox.add(spikes(strands, { len: 0.12, knob: 0.3, color: '#e7b98c' }));
    pox.rotation.set(0.35, 0.6, 0.1);
    add('v-variola', pox, 0.1);

    // The test particle and the fibres.
    const test = new THREE.Mesh(new THREE.SphereGeometry((300 * NM) / 2, 48, 32), new THREE.MeshStandardMaterial({ color: '#9fd0ff', transparent: true, opacity: 0.2, roughness: 0.15, depthWrite: false }));
    const wire = new THREE.LineSegments(new THREE.WireframeGeometry(new THREE.IcosahedronGeometry((300 * NM) / 2, 3)), new THREE.LineBasicMaterial({ color: '#9fd0ff', transparent: true, opacity: 0.18 }));
    const tg = new THREE.Group(); tg.add(test, wire);
    add('v-test', tg, 0.05);
    const fm = new THREE.MeshStandardMaterial({ color: '#8fa9bd', transparent: true, opacity: 0.42, roughness: 0.2, metalness: 0.1 });
    const fibre = (a, b, dia) => { const d = new THREE.Vector3().subVectors(b, a), m = new THREE.Mesh(new THREE.CylinderGeometry((dia * NM) / 2, (dia * NM) / 2, d.length(), 40, 1, true), fm); m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); g.add(m); };
    fibre(new THREE.Vector3(-210, -16, -46), new THREE.Vector3(210, 20, -46), 650);
    fibre(new THREE.Vector3(-120, 90, -110), new THREE.Vector3(110, -110, -100), 520);
    fibre(new THREE.Vector3(60, 130, -130), new THREE.Vector3(150, -130, -110), 800);
    pick('virions', 'v-fibre', 0, 2, -46, 160, 30, 10);

    for (const [id, t] of Object.entries(VIRUS)) { addLabel(id, t.name, t.sub, () => onPick && onPick(id)); anchors[id] = [t.at[0], t.at[1] - t.r * (id === 'v-ebola' || id === 'v-marburg' ? 0.9 : 0.78), t.at[2]]; }
    anchors['v-fibre'] = [-34, -13, -34];
    anchors['v-test'] = [14, 23.6, -4];
    anchors['v-marburg'] = [-6, 26, -7];
  }

  const VIEWS = {
    levels: {
      all: { target: [0.4, 2.0, 0], pos: [1, 20, 58] },
      bsl1: { target: [LEVEL_X.bsl1, 1.7, 0], pos: [LEVEL_X.bsl1 + 3.4, 6.6, 13] },
      bsl2: { target: [LEVEL_X.bsl2, 2.2, 0], pos: [LEVEL_X.bsl2 + 3.2, 7.2, 13] },
      bsl3: { target: [LEVEL_X.bsl3, 2.9, 0], pos: [LEVEL_X.bsl3 + 2.6, 8.4, 14] },
      bsl4: { target: [LEVEL_X.bsl4, 3.9, 0], pos: [LEVEL_X.bsl4 + 1.6, 9.6, 17.5] },
    },
    virions: { all: { target: [-1, 4, 0], pos: [0, 10, 88] } },
  };
  for (const [id, v] of Object.entries(VIRUS)) VIEWS.virions[id.slice(2)] = { target: v.at, pos: [v.at[0] + v.r * 0.4, v.at[1] + v.r * 0.35, v.at[2] + v.r * 3.6] };
  VIEWS.virions.hepa = { target: [6, 4, -10], pos: [14, 14, 82] };
  VIEWS.virions.filo = { target: [-23, 8, -2], pos: [-20, 12, 66] };
  VIEWS.virions.ticks = { target: [17, -4.5, 7.5], pos: [18, -2, 34] };

  let sel = null;
  return {
    view(w, key, aspect) {
      const v = VIEWS[w][key] || VIEWS[w].all;
      const k = aspect < 0.8 ? (key === 'all' ? 1.9 : 1.4) : key === 'all' ? Math.max(1, 1.55 / aspect) : aspect < 1.25 ? 1.2 : 1;
      return { target: v.target, pos: v.pos.map((p, i) => v.target[i] + (p - v.target[i]) * k) };
    },
    select(w, key) { sel = w === 'virions' ? 'v-' + key : key; },
    rank: (id) => (id === sel ? -1 : 1),
    labelOn: (id, world) => (world === 'levels' ? id in LEVEL_NAME : world === 'virions' ? id in VIRUS : false),
    anchor(id, out) { return out.set(...anchors[id]); },
    topicOf: (id) => (VIRUS[id] ? VIRUS[id].topic : id),
    update(dt, time, world) {
      if (world === 'levels') {
        for (const f of folk) f.p.update(dt, f.pose);
        for (const d of drips) d.m.forEach((m, i) => { const u = (time * 0.45 + i / d.n) % 1; m.position.x = d.x + u * d.len; m.scale.setScalar(Math.sin(Math.PI * u) * 1.1 + 0.001); });
      } else for (const s of spin) { s.obj.rotation.y += s.speed * dt; s.h.position.y = s.y0 + Math.sin(time * 0.5 + s.ph) * 0.5; }
    },
  };
}

B4.dioramas = { build, VIRUS };
})(window.BSL4 = window.BSL4 || {}, window.THREE);
