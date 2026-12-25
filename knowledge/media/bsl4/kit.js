/*
 * Building blocks for the BSL-4 explainer's 3D scenes: a geometry batcher,
 * the shared materials, lab furniture, and people. Becomes BSL4.kit. Needs the
 * global THREE from js/vendor/three.
 *
 * Everything is made from primitives, in metres, and merged by material, so a
 * whole floor of the building draws in about four calls.
 */
(function (B4, THREE) {
'use strict';
const { mergeGeometries } = THREE.BufferGeometryUtils;

const _c = new THREE.Color();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3(1, 1, 1);

/* ----------------------------------------------------------------------------
 * Palette. The scene has its own naturalistic colours; the panels around it
 * follow the site's tokens.
 * ------------------------------------------------------------------------- */

const C = {
  slab: '#c9ced3', slabEdge: '#8d959d', floorClean: '#d9dfe3', floorHot: '#cfd8dc',
  wall: '#eef1f3', wallHot: '#e3eaee', capHot: '#ff5a1f', cap: '#5c6873', capExt: '#39434d',
  steel: '#c3cbd1', steelDark: '#8b959d', dark: '#2a3138', black: '#15191d', white: '#f7f9fa',
  bench: '#3d4750', cabinet: '#dfe5e9', yellow: '#f6c21c', orange: '#ff7a1a', red: '#d8322a',
  green: '#28a865', blue: '#2f78d6', teal: '#1f9fa8', suit: '#2f74d0', suitWhite: '#eef2f5', boot: '#f2c230',
  skin: ['#8d5a3b', '#c68a5f', '#e6b58d', '#5e3a26', '#d9a27a'], hair: ['#1d1713', '#3b2618', '#6d4a2b', '#101010'],
  concrete: '#b9bcbd', concreteDark: '#8f9496', grass: '#7f9a6a', asphalt: '#4d5359', glow: '#eaf6ff',
  supply: '#5fb4ff', dirty: '#ff7b2e', cleanEx: '#43d39e', waste: '#c9d63a', cooked: '#58b7d8', breath: '#d9f3ff',
  coil: '#ffd21f',
};

/* ----------------------------------------------------------------------------
 * Geometry batcher
 * ------------------------------------------------------------------------- */

const CACHE = {};
const unitBox = () => (CACHE.box = CACHE.box || new THREE.BoxGeometry(1, 1, 1).toNonIndexed());
function unitCyl(r2, seg, open) {
  const k = 'c' + r2.toFixed(3) + '|' + seg + '|' + (open ? 1 : 0);
  return (CACHE[k] = CACHE[k] || new THREE.CylinderGeometry(r2, 1, 1, seg, 1, !!open).toNonIndexed());
}
const unitSphere = (seg) => (CACHE['s' + seg] = CACHE['s' + seg] || new THREE.SphereGeometry(1, seg, Math.max(6, seg >> 1)).toNonIndexed());

class Parts {
  constructor() { this.b = {}; }

  put(geo, color, mat = 'matte', matrix = null) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (matrix) g.applyMatrix4(matrix);
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    _c.set(color);
    for (let i = 0; i < n; i++) _c.toArray(col, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    (this.b[mat] = this.b[mat] || []).push(g);
    return this;
  }

  // Centre x, z; y is the underside.
  box(x, y, z, w, h, d, color, mat, ry = 0) {
    _m.compose(_v.set(x, y + h / 2, z), _q.setFromEuler(_e.set(0, ry, 0)), _s.set(w, h, d));
    return this.put(unitBox(), color, mat, _m);
  }
  // A box with a tilt, centred on the point.
  boxAt(x, y, z, w, h, d, color, mat, rx = 0, ry = 0, rz = 0) {
    _m.compose(_v.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(w, h, d));
    return this.put(unitBox(), color, mat, _m);
  }
  // Upright cylinder standing on y.
  cyl(x, y, z, r, h, color, mat, { top = 1, seg = 18 } = {}) {
    _m.compose(_v.set(x, y + h / 2, z), _q.identity(), _s.set(r, h, r));
    return this.put(unitCyl(top, seg), color, mat, _m);
  }
  // A pipe or tank between two points.
  rod(a, b, r, color, mat, { seg = 12, top = 1 } = {}) {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const L = d.length();
    _q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    _m.compose(_v.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), _q, _s.set(r, L, r));
    return this.put(unitCyl(top, seg), color, mat, _m);
  }
  ball(x, y, z, r, color, mat, { sy = 1, sx = 1, sz = 1, seg = 16 } = {}) {
    _m.compose(_v.set(x, y, z), _q.identity(), _s.set(r * sx, r * sy, r * sz));
    return this.put(unitSphere(seg), color, mat, _m);
  }
  // A horizontal tank with domed ends, along x or z.
  tank(x, y, z, r, L, axis, color, mat) {
    const ax = axis === 'x';
    this.rod([x - (ax ? L / 2 : 0), y, z - (ax ? 0 : L / 2)], [x + (ax ? L / 2 : 0), y, z + (ax ? 0 : L / 2)], r, color, mat, { seg: 28 });
    for (const s of [-1, 1]) this.ball(x + (ax ? (s * L) / 2 : 0), y, z + (ax ? 0 : (s * L) / 2), r, color, mat, ax ? { sx: 0.45, seg: 24 } : { sz: 0.45, seg: 24 });
    return this;
  }
  ring(x, y, z, r, t, color, mat, axis = 'y') {
    const g = new THREE.TorusGeometry(r, t, 8, 28);
    if (axis === 'y') g.rotateX(Math.PI / 2);
    if (axis === 'x') g.rotateY(Math.PI / 2);
    g.translate(x, y, z);
    return this.put(g, color, mat);
  }
  tube(points, r, color, mat, seg = 40, radial = 6) {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
    return this.put(new THREE.TubeGeometry(curve, seg, r, radial, false), color, mat);
  }
  // A square duct following axis-aligned runs, with mitred-looking corners.
  duct(points, w, color, mat, h = w) {
    for (let i = 0; i < points.length - 1; i++) {
      const [ax, ay, az] = points[i], [bx, by, bz] = points[i + 1];
      const dx = Math.abs(bx - ax), dy = Math.abs(by - ay), dz = Math.abs(bz - az);
      this.boxAt((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, dx + w, (dy > 0.01 ? dy : 0) + h, dz + w, color, mat);
    }
    return this;
  }
  // A coiled air hose hanging straight down.
  coil(x, yTop, z, drop, color = C.coil, { r = 0.11, turns = 11, t = 0.022 } = {}) {
    const pts = [];
    const n = turns * 8;
    for (let i = 0; i <= n; i++) {
      const u = i / n, a = u * turns * Math.PI * 2;
      const k = Math.min(1, u * 12, (1 - u) * 12);
      pts.push(new THREE.Vector3(x + Math.cos(a) * r * k, yTop - drop * u, z + Math.sin(a) * r * k));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    return this.put(new THREE.TubeGeometry(curve, n, t, 5, false), color, 'matte');
  }

  build(mats, { cast = true } = {}) {
    const g = new THREE.Group();
    for (const [k, list] of Object.entries(this.b)) {
      const mesh = new THREE.Mesh(mergeGeometries(list), mats[k]);
      mesh.castShadow = cast && k !== 'glass' && k !== 'glow';
      mesh.receiveShadow = k !== 'glow' && k !== 'glass';
      if (k === 'glass') mesh.renderOrder = 5;
      mesh.name = k;
      g.add(mesh);
      list.forEach((x) => x.dispose());
    }
    this.b = {};
    return g;
  }
}

function makeMaterials() {
  return {
    matte: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.02 }),
    steel: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.78 }),
    glass: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
  };
}

// A soft studio around the scene, for reflections on steel and visors.
function makeEnvironment(renderer) {
  const s = new THREE.Scene();
  s.background = new THREE.Color('#7f8b96');
  const add = (x, y, z, w, h, d, c, i) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i) }));
    m.position.set(x, y, z);
    s.add(m);
  };
  add(0, 14, 0, 16, 0.4, 16, '#ffffff', 5);
  add(-14, 4, 4, 0.4, 9, 12, '#bcd9ff', 2.4);
  add(14, 3, -6, 0.4, 7, 9, '#ffd9b8', 1.6);
  add(0, -8, 0, 40, 0.4, 40, '#4a4f55', 1);
  const gen = new THREE.PMREMGenerator(renderer);
  const rt = gen.fromScene(s, 0.04);
  gen.dispose();
  return rt.texture;
}

/* ----------------------------------------------------------------------------
 * Text on surfaces
 * ------------------------------------------------------------------------- */

function textTexture(lines, { w = 512, h = 256, bg = null, fg = '#111', size = 90, weight = 'bold', align = 'center' } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); }
  g.fillStyle = fg;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.font = `${weight} ${size}px Arial, sans-serif`;
  lines.forEach((t, i) => g.fillText(t, align === 'center' ? w / 2 : 24, h / 2 + (i - (lines.length - 1) / 2) * size * 1.15));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// The biohazard trefoil, constructed from circles the way the 1966 original
// was: three open horns around a ring.
function biohazardTexture({ size = 256, bg = '#ff7a1a', fg = '#111', word = null } = {}) {
  const H = word ? Math.round(size * 1.34) : size;
  const c = document.createElement('canvas');
  c.width = size; c.height = H;
  const g = c.getContext('2d');
  if (bg) { g.fillStyle = bg; g.fillRect(0, 0, size, H); }
  drawBiohazard(g, size / 2, size * 0.53, size * 0.36, fg, bg || '#fff');
  if (word) {
    g.fillStyle = fg;
    g.font = `bold ${Math.round(size * 0.15)}px Arial, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    word.split('\n').forEach((t, i) => g.fillText(t, size / 2, size * 1.03 + i * size * 0.17));
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function drawBiohazard(g, cx, cy, R, fg, bg) {
  const at = (r, i) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / 3; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; };
  const disc = (x, y, r, col) => { g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
  for (let i = 0; i < 3; i++) disc(...at(R * 0.5, i), R * 0.53, fg);
  for (let i = 0; i < 3; i++) disc(...at(R * 0.66, i), R * 0.4, bg);
  // Open the mouths of the horns.
  for (let i = 0; i < 3; i++) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / 3;
    g.save(); g.translate(cx, cy); g.rotate(a); g.fillStyle = bg;
    g.fillRect(R * 0.85, -R * 0.12, R * 0.4, R * 0.24); g.restore();
  }
  disc(cx, cy, R * 0.13, bg);
  g.strokeStyle = fg; g.lineWidth = R * 0.11;
  g.beginPath(); g.arc(cx, cy, R * 0.46, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = bg; g.lineWidth = R * 0.045;
  for (let i = 0; i < 3; i++) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / 3;
    g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * R * 0.28, cy + Math.sin(a) * R * 0.28); g.stroke();
  }
}

function sign(tex, w, h) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, transparent: true }));
  return m;
}

/* ----------------------------------------------------------------------------
 * Lab furniture. Each takes a Parts, a floor point, and a facing in quarter
 * turns (0 faces +z, toward the viewer; 1 faces +x; 2 faces -z; 3 faces -x).
 * ------------------------------------------------------------------------- */

function local(P, x, y, z, turn) {
  const a = (turn * Math.PI) / 2;
  const cs = Math.round(Math.cos(a)), sn = Math.round(Math.sin(a));
  const tx = (lx, lz) => [x + lx * cs + lz * sn, z - lx * sn + lz * cs];
  const swap = turn % 2 === 1;
  return {
    box(lx, ly, lz, w, h, d, c, m) { const [px, pz] = tx(lx, lz); P.box(px, y + ly, pz, swap ? d : w, h, swap ? w : d, c, m); },
    cyl(lx, ly, lz, r, h, c, m, o) { const [px, pz] = tx(lx, lz); P.cyl(px, y + ly, pz, r, h, c, m, o); },
    ball(lx, ly, lz, r, c, m, o) { const [px, pz] = tx(lx, lz); P.ball(px, y + ly, pz, r, c, m, o); },
    rod(a1, b1, r, c, m, o) { const [ax, az] = tx(a1[0], a1[2]), [bx, bz] = tx(b1[0], b1[2]); P.rod([ax, y + a1[1], az], [bx, y + b1[1], bz], r, c, m, o); },
    tilt(lx, ly, lz, w, h, d, c, m, rx) { const [px, pz] = tx(lx, lz); P.boxAt(px, y + ly, pz, w, h, d, c, m, 0, 0, 0); void rx; },
    tx,
  };
}

const F = {
  bench(P, x, y, z, turn, w = 2, d = 0.75, { shelf = false, stuff = true, color = C.cabinet } = {}) {
    const L = local(P, x, y, z, turn);
    L.box(0, 0.1, 0, w, 0.74, d - 0.06, color, 'matte');
    L.box(0, 0.84, 0, w + 0.04, 0.06, d, C.bench, 'matte');
    for (let i = 1; i < Math.round(w / 0.6); i++) L.box(-w / 2 + (i * w) / Math.round(w / 0.6), 0.14, (d - 0.05) / 2, 0.015, 0.66, 0.01, C.steelDark, 'matte');
    if (shelf) { L.box(0, 1.45, -d / 2 + 0.15, w, 0.04, 0.3, C.steel, 'steel'); for (const s of [-1, 1]) L.box((s * (w - 0.06)) / 2, 0.9, -d / 2 + 0.05, 0.04, 0.58, 0.04, C.steel, 'steel'); }
    if (stuff) {
      const pal = [C.blue, C.teal, C.white, C.orange, C.green];
      for (let i = 0; i < Math.floor(w / 0.42); i++) {
        const u = -w / 2 + 0.25 + i * 0.42;
        const k = (i * 7 + Math.round(x * 3 + z)) % 5;
        if (k === 0) L.cyl(u, 0.9, 0.02, 0.05, 0.2, '#d9eef7', 'matte', { top: 0.5 });
        else if (k === 1) L.box(u, 0.9, 0, 0.2, 0.09, 0.13, pal[(i + 1) % 5], 'matte');
        else if (k === 2) { L.box(u, 0.9, -0.1, 0.26, 0.2, 0.24, C.white, 'matte'); L.box(u, 0.98, 0.03, 0.14, 0.06, 0.01, C.dark, 'matte'); }
        else if (k === 3) for (let j = 0; j < 3; j++) L.cyl(u - 0.07 + j * 0.07, 0.9, 0.05, 0.025, 0.13, pal[j], 'matte', { seg: 8 });
        else L.box(u, 0.9, 0.05, 0.16, 0.03, 0.12, '#f7d9d0', 'matte');
      }
    }
  },

  // Class II biosafety cabinet: open front, air curtain, HEPA-filtered exhaust.
  bsc2(P, x, y, z, turn, { w = 1.5, duct = true, ductTo = 2.85 } = {}) {
    const L = local(P, x, y, z, turn);
    L.box(0, 0, -0.05, w - 0.1, 0.72, 0.6, C.steelDark, 'matte');
    L.box(0, 0.72, 0, w, 0.08, 0.82, C.steel, 'steel');
    L.box(0, 0.8, -0.36, w, 0.78, 0.08, C.white, 'matte');
    for (const s of [-1, 1]) L.box((s * (w - 0.06)) / 2, 0.8, -0.05, 0.06, 0.78, 0.7, C.white, 'matte');
    L.box(0, 1.58, -0.03, w, 0.5, 0.76, C.white, 'matte');
    L.box(0, 1.66, 0.355, w * 0.5, 0.12, 0.02, C.dark, 'matte');
    L.box(w * 0.36, 1.7, 0.36, 0.1, 0.05, 0.02, '#7dff9a', 'glow');
    L.box(0, 1.54, 0.02, w - 0.16, 0.03, 0.08, C.glow, 'glow');
    L.box(0, 1.08, 0.31, w - 0.12, 0.5, 0.02, '#a9dcf5', 'glass');
    // Work inside.
    L.box(-0.35, 0.8, 0, 0.18, 0.12, 0.12, C.orange, 'matte');
    for (let j = 0; j < 4; j++) L.cyl(0.05 + j * 0.06, 0.8, -0.1, 0.022, 0.12, '#f08a7a', 'matte', { seg: 8 });
    L.box(0.4, 0.8, 0.02, 0.24, 0.025, 0.16, '#f3c9bd', 'matte');
    if (duct) L.cyl(0, 2.08, -0.1, 0.13, ductTo - 2.08, C.steel, 'steel', { seg: 14 });
  },

  // Class III cabinet: a sealed glove box. n units side by side.
  bsc3(P, x, y, z, turn, n = 3) {
    const L = local(P, x, y, z, turn);
    const w = 1.5;
    for (let i = 0; i < n; i++) {
      const u = (i - (n - 1) / 2) * w;
      for (const s of [-1, 1]) for (const t of [-1, 1]) L.box(u + s * 0.66, 0, t * 0.3, 0.06, 0.85, 0.06, C.steelDark, 'steel');
      L.box(u, 0.85, 0, w - 0.03, 0.1, 0.8, C.steel, 'steel');
      L.box(u, 0.95, -0.36, w - 0.03, 0.85, 0.08, C.steel, 'steel');
      L.box(u, 1.8, -0.06, w - 0.03, 0.12, 0.68, C.steel, 'steel');
      L.box(u, 0.95, 0.36, w - 0.03, 0.42, 0.06, C.steel, 'steel');
      L.box(u, 1.37, 0.3, w - 0.12, 0.44, 0.03, '#a9dcf5', 'glass');
      L.box(u, 1.74, 0, w - 0.3, 0.03, 0.06, C.glow, 'glow');
      for (const s of [-1, 1]) {
        const [px, pz] = L.tx(u + s * 0.3, 0.4);
        P.ring(px, y + 1.16, pz, 0.13, 0.03, C.dark, 'matte', turn % 2 ? 'x' : 'z');
        L.ball(u + s * 0.3, 1.14, 0.33, 0.11, C.boot, 'matte', { sy: 0.9 });
      }
      L.cyl(u + 0.4, 1.92, -0.1, 0.16, 0.32, C.steel, 'steel');
      L.box(u - 0.35, 0.95, -0.05, 0.16, 0.12, 0.12, C.orange, 'matte');
      if (i < n - 1) L.box(u + w / 2, 1.0, -0.05, 0.06, 0.7, 0.6, C.steelDark, 'steel');
    }
  },

  freezer(P, x, y, z, turn, { h = 1.95, color = C.white } = {}) {
    const L = local(P, x, y, z, turn);
    L.box(0, 0.08, 0, 0.92, h, 0.86, color, 'matte');
    L.box(0, 0.5, 0.44, 0.86, h - 0.55, 0.03, '#eef3f6', 'matte');
    L.box(0.36, 1.1, 0.48, 0.05, 0.34, 0.05, C.steelDark, 'steel');
    L.box(-0.1, h - 0.02, 0.46, 0.34, 0.1, 0.02, C.dark, 'matte');
    L.box(-0.1, h + 0.005, 0.475, 0.16, 0.045, 0.01, '#6fe3ff', 'glow');
    L.box(0.3, 1.52, 0.47, 0.12, 0.1, 0.03, C.red, 'matte');
  },

  incubator(P, x, y, z, turn) {
    const L = local(P, x, y, z, turn);
    for (const k of [0, 1]) {
      L.box(0, 0.08 + k * 0.98, 0, 0.72, 0.94, 0.7, C.cabinet, 'matte');
      L.box(0, 0.2 + k * 0.98, 0.36, 0.56, 0.6, 0.02, '#ffcf9e', 'glass');
      L.box(0.16, 0.86 + k * 0.98, 0.36, 0.24, 0.08, 0.02, C.dark, 'matte');
      L.box(0.16, 0.88 + k * 0.98, 0.372, 0.1, 0.035, 0.01, '#ffb347', 'glow');
    }
  },

  // Pass-through autoclave; the box runs through a wall along its depth.
  autoclave(P, x, y, z, turn, { depth = 1.6 } = {}) {
    const L = local(P, x, y, z, turn);
    L.box(0, 0, 0, 1.5, 2.2, depth, C.steel, 'steel');
    for (const s of [-1, 1]) {
      L.box(-0.12, 0.5, s * (depth / 2 + 0.03), 0.95, 1.2, 0.08, C.steelDark, 'steel');
      const [px, pz] = L.tx(-0.12, s * (depth / 2 + 0.09));
      P.ring(px, y + 1.1, pz, 0.24, 0.03, C.dark, 'steel', turn % 2 ? 'x' : 'z');
      L.box(0.58, 1.0, s * (depth / 2 + 0.01), 0.22, 0.5, 0.03, C.dark, 'matte');
      L.box(0.58, 1.3, s * (depth / 2 + 0.03), 0.14, 0.1, 0.02, s > 0 ? '#ff5a4a' : '#7dff9a', 'glow');
    }
  },

  dunk(P, x, y, z, turn, { depth = 1.4 } = {}) {
    const L = local(P, x, y, z, turn);
    L.box(0, 0, 0, 1.0, 0.9, depth, C.steel, 'steel');
    for (const s of [-1, 1]) L.box(0, 0.9, s * (depth / 4 + 0.04), 0.86, 0.02, depth / 2 - 0.16, '#5fd6c0', 'glow');
    L.box(0, 0.9, 0, 1.0, 0.5, 0.06, C.steel, 'steel');
  },

  cageRack(P, x, y, z, turn, { w = 1.7 } = {}) {
    const L = local(P, x, y, z, turn);
    for (const s of [-1, 1]) L.box((s * w) / 2, 0, 0, 0.05, 1.95, 0.6, C.steelDark, 'steel');
    for (let r = 0; r < 5; r++) {
      L.box(0, 0.22 + r * 0.36, 0, w, 0.025, 0.6, C.steel, 'steel');
      for (let i = 0; i < 6; i++) L.box(-w / 2 + (i + 0.5) * (w / 6), 0.25 + r * 0.36, 0, w / 6 - 0.05, 0.2, 0.5, '#d8ecf4', 'glass');
      for (let i = 0; i < 6; i++) L.box(-w / 2 + (i + 0.5) * (w / 6), 0.25 + r * 0.36, 0, w / 6 - 0.07, 0.05, 0.44, '#d9c49a', 'matte');
    }
    L.box(0, 1.98, 0, w, 0.18, 0.5, C.white, 'matte');
    L.cyl(0, 2.16, 0, 0.09, 0.7, C.steel, 'steel');
  },

  table(P, x, y, z, turn) {
    const L = local(P, x, y, z, turn);
    L.box(0, 0.82, 0, 2.0, 0.08, 0.8, C.steel, 'steel');
    L.cyl(0, 0, 0, 0.14, 0.82, C.steelDark, 'steel');
    L.box(0, 0, 0, 0.9, 0.06, 0.5, C.steelDark, 'steel');
    L.cyl(0, 2.35, 0, 0.42, 0.08, C.white, 'matte');
    L.cyl(0, 2.33, 0, 0.34, 0.03, C.glow, 'glow');
    L.cyl(0, 2.43, 0, 0.04, 0.5, C.steel, 'steel');
  },

  microscope(P, x, y, z, turn) {
    const L = local(P, x, y, z, turn);
    L.box(0, 0, 0, 0.2, 0.04, 0.26, C.dark, 'matte');
    L.box(0, 0.04, -0.09, 0.09, 0.3, 0.07, C.white, 'matte');
    L.box(0, 0.3, 0.02, 0.09, 0.07, 0.24, C.white, 'matte');
    L.box(0, 0.12, 0.04, 0.16, 0.02, 0.16, C.dark, 'matte');
    L.box(0.32, 0, 0, 0.3, 0.24, 0.03, C.dark, 'matte');
    L.box(0.32, 0.02, 0.018, 0.26, 0.19, 0.005, '#79e0b0', 'glow');
  },

  centrifuge(P, x, y, z, turn) {
    const L = local(P, x, y, z, turn);
    L.box(0, 0, 0, 0.8, 0.86, 0.8, C.cabinet, 'matte');
    L.cyl(0, 0.86, 0, 0.32, 0.05, C.steelDark, 'steel');
    L.box(0.2, 0.7, 0.41, 0.26, 0.1, 0.02, C.dark, 'matte');
  },

  lockers(P, x, y, z, turn, n = 5) {
    const L = local(P, x, y, z, turn);
    for (let i = 0; i < n; i++) {
      L.box((i - (n - 1) / 2) * 0.42, 0, 0, 0.4, 1.85, 0.45, ['#8fb3c9', '#7ea6be'][i % 2], 'matte');
      L.box((i - (n - 1) / 2) * 0.42 + 0.12, 1.0, 0.235, 0.03, 0.12, 0.02, C.steelDark, 'steel');
    }
  },

  desk(P, x, y, z, turn, screens = 2) {
    const L = local(P, x, y, z, turn);
    L.box(0, 0.72, 0, 1.7, 0.05, 0.8, '#b08d62', 'matte');
    for (const s of [-1, 1]) L.box(s * 0.78, 0, 0, 0.06, 0.72, 0.7, C.dark, 'matte');
    for (let i = 0; i < screens; i++) {
      const u = (i - (screens - 1) / 2) * 0.62;
      L.box(u, 0.86, -0.18, 0.56, 0.34, 0.03, C.black, 'matte');
      L.box(u, 0.88, -0.16, 0.52, 0.3, 0.008, ['#4aa3ff', '#46d39a', '#ffb347'][(i + Math.round(Math.abs(x))) % 3], 'glow');
      L.cyl(u, 0.77, -0.18, 0.03, 0.1, C.dark, 'matte');
    }
  },

  dewar(P, x, y, z) {
    P.cyl(x, y, z, 0.32, 0.95, C.steel, 'steel');
    P.ball(x, y + 0.95, z, 0.32, C.steel, 'steel', { sy: 0.35 });
    P.cyl(x, y + 1.02, z, 0.13, 0.12, C.dark, 'matte');
  },

  tree(P, x, z, s = 1, y = 0) {
    P.cyl(x, y, z, 0.16 * s, 1.4 * s, '#6d5442', 'matte', { seg: 7, top: 0.7 });
    P.ball(x, y + 2.6 * s, z, 1.35 * s, '#5b7d4e', 'matte', { sy: 1.15, seg: 9 });
    P.ball(x + 0.55 * s, y + 2.1 * s, z + 0.4 * s, 0.85 * s, '#6a8d59', 'matte', { seg: 8 });
  },
};

/* ----------------------------------------------------------------------------
 * People. kind: street, scrubs, coat, papr, guard, suit
 * ------------------------------------------------------------------------- */

const OUTFIT = {
  street: { top: '#4a6a8a', legs: '#39414b', shoe: '#23272b' },
  scrubs: { top: '#5fb0a6', legs: '#5fb0a6', shoe: '#e8ecee' },
  coat: { top: '#f4f6f7', legs: '#4b5661', shoe: '#2b2f33', gloves: '#6db6e8', coat: true, glasses: true },
  papr: { top: '#e9f0f4', legs: '#e9f0f4', shoe: '#9fd0e8', gloves: '#6db6e8', hood: true, gown: true },
  guard: { top: '#27364a', legs: '#1e252d', shoe: '#14181c', cap: true },
  towel: { top: null, legs: '#e9eef1', shoe: null },
  suit: { top: C.suit, legs: C.suit, shoe: C.boot, gloves: '#f0f3f5', suit: true },
};

function personParts(kind, i) {
  const o = OUTFIT[kind];
  const skin = C.skin[i % C.skin.length], hair = C.hair[i % C.hair.length];
  const body = new Parts(), arm = new Parts(), leg = new Parts();
  if (o.suit) {
    // A one-piece suit: ballooned by its own air, with a big clear hood.
    body.ball(0, 1.12, 0, 0.33, o.top, 'matte', { sy: 1.15, sz: 0.86, seg: 18 });
    body.ball(0, 0.86, 0, 0.3, o.top, 'matte', { sy: 0.8, sz: 0.9, seg: 16 });
    body.ball(0, 1.42, -0.03, 0.27, o.top, 'matte', { sy: 0.7, seg: 16 });
    body.ball(0, 1.65, 0.02, 0.115, skin, 'matte', { sy: 1.2, seg: 16 });
    body.ball(0, 1.71, -0.01, 0.122, hair, 'matte', { sy: 0.85, seg: 14 });
    for (const s of [-1, 1]) body.ball(s * 0.042, 1.655, 0.125, 0.013, '#22262b', 'matte', { sz: 0.6, seg: 8 });
    // Blue behind the head, clear in front of it.
    body.ball(0, 1.62, -0.1, 0.24, o.top, 'matte', { sz: 0.58, sy: 1.12, seg: 20 });
    body.ball(0, 1.635, 0.035, 0.232, '#cfeeff', 'glass', { sy: 1.1, seg: 18 });
    body.box(0, 1.34, 0.29, 0.1, 0.035, 0.03, C.dark, 'matte');
    body.cyl(0.24, 1.0, 0.2, 0.035, 0.09, C.dark, 'matte');
    // Exhaust valves on the back and the diagonal zip.
    for (let k = 0; k < 3; k++) body.ball(-0.13, 1.2 - k * 0.12, -0.275, 0.03, '#123a78', 'matte', { sz: 0.4 });
    body.boxAt(0.03, 1.12, 0.292, 0.026, 0.52, 0.02, '#16365f', 'matte', 0, 0, 0.5);
    arm.ball(0, -0.1, 0, 0.115, o.top, 'matte', { sy: 1.6 });
    arm.ball(0, -0.34, 0, 0.1, o.top, 'matte', { sy: 1.5 });
    arm.cyl(0, -0.5, 0, 0.085, 0.05, C.dark, 'matte');
    arm.ball(0, -0.56, 0.01, 0.075, o.gloves, 'matte', { sy: 1.25 });
    leg.ball(0, -0.18, 0, 0.15, o.legs, 'matte', { sy: 1.6 });
    leg.ball(0, -0.5, 0, 0.13, o.legs, 'matte', { sy: 1.5 });
    leg.box(0, -0.8, 0.05, 0.2, 0.18, 0.34, o.shoe, 'matte');
  } else {
    const top = o.top || skin;
    body.box(0, 0.92, 0, 0.36, 0.5, 0.21, top, 'matte');
    body.ball(0, 1.42, 0, 0.19, top, 'matte', { sy: 0.45, sz: 0.62 });
    if (o.coat || o.gown) body.cyl(0, 0.5, 0, 0.27, 0.5, top, 'matte', { top: 0.8, seg: 14 });
    if (kind === 'towel') body.cyl(0, 0.55, 0, 0.22, 0.5, o.legs, 'matte', { top: 0.95, seg: 14 });
    body.cyl(0, 1.44, 0, 0.055, 0.1, skin, 'matte');
    body.ball(0, 1.62, 0, 0.115, skin, 'matte', { sy: 1.2, seg: 14 });
    body.ball(0, 1.675, -0.02, 0.122, hair, 'matte', { sy: 0.85, seg: 12 });
    if (o.glasses) body.box(0, 1.62, 0.1, 0.17, 0.045, 0.04, '#bfe6ff', 'matte');
    if (o.cap) { body.cyl(0, 1.7, 0, 0.13, 0.07, '#1a2533', 'matte'); body.box(0, 1.7, 0.12, 0.16, 0.02, 0.12, '#1a2533', 'matte'); }
    if (o.hood) {
      body.ball(0, 1.63, -0.02, 0.2, C.white, 'matte', { sy: 1.1, sz: 0.85 });
      body.ball(0, 1.63, 0.05, 0.19, '#cfeeff', 'glass', { sy: 1.0 });
      body.box(0, 0.98, -0.18, 0.2, 0.2, 0.1, C.dark, 'matte');
      body.tube([[0.03, 1.15, -0.22], [0.02, 1.35, -0.28], [0, 1.6, -0.2]], 0.025, C.dark, 'matte', 12);
    }
    arm.rod([0, 0.02, 0], [0, -0.3, 0], 0.055, top, 'matte');
    arm.rod([0, -0.28, 0], [0, -0.52, 0], 0.045, o.coat || o.gown || kind === 'guard' || kind === 'street' ? top : skin, 'matte');
    arm.ball(0, -0.57, 0, 0.055, o.gloves || skin, 'matte');
    const lg = kind === 'towel' ? skin : o.legs;
    leg.rod([0, 0, 0], [0, -0.42, 0], 0.085, lg, 'matte');
    leg.rod([0, -0.4, 0], [0, -0.82, 0], 0.068, lg, 'matte');
    leg.box(0, -0.9, 0.045, 0.12, 0.09, 0.27, o.shoe || skin, 'matte');
  }
  return { body, arm, leg, suit: !!o.suit };
}

const PEOPLE_CACHE = {};
function makePerson(kind, mats, i = 0) {
  const key = kind + '|' + (i % 5);
  if (!PEOPLE_CACHE[key]) {
    const p = personParts(kind, i);
    PEOPLE_CACHE[key] = { suit: p.suit, body: p.body.build(mats), arm: p.arm.build(mats), leg: p.leg.build(mats) };
  }
  const t = PEOPLE_CACHE[key];
  const g = new THREE.Group();
  const body = t.body.clone();
  g.add(body);
  const w = t.suit ? 0.33 : 0.23, hip = t.suit ? 0.15 : 0.1;
  const mk = (src, x, y) => { const pv = new THREE.Group(); pv.position.set(x, y, 0); pv.add(src.clone()); g.add(pv); return pv; };
  const armL = mk(t.arm, w, 1.4), armR = mk(t.arm, -w, 1.4);
  const legL = mk(t.leg, hip, 0.9), legR = mk(t.leg, -hip, 0.9);
  armL.rotation.z = t.suit ? 0.3 : 0.1;
  armR.rotation.z = t.suit ? -0.3 : -0.1;
  let phase = i * 1.7;
  const person = {
    group: g, kind, suit: t.suit,
    // pose: walk, stand, work (arms forward), arms (raised, in a shower), lie
    update(dt, pose, speed = 1) {
      phase += dt * (pose === 'walk' ? 7.5 * speed : 1.4);
      const s = Math.sin(phase);
      let aL = 0, aR = 0, l = 0, out = t.suit ? 0.3 : 0.1;
      if (pose === 'walk') { l = s * 0.55; aL = -s * 0.5; aR = s * 0.5; }
      else if (pose === 'work') { aL = -1.15 + s * 0.09; aR = -1.15 + Math.sin(phase * 1.3 + 1) * 0.11; out = 0.05; }
      else if (pose === 'arms') { aL = -0.3; aR = -0.3; out = 2.2 + s * 0.12; }
      else { aL = s * 0.03; aR = -s * 0.03; }
      const k = Math.min(1, dt * 10);
      armL.rotation.x += (aL - armL.rotation.x) * k;
      armR.rotation.x += (aR - armR.rotation.x) * k;
      armL.rotation.z += (out - armL.rotation.z) * k;
      armR.rotation.z += (-out - armR.rotation.z) * k;
      legL.rotation.x += (l - legL.rotation.x) * k;
      legR.rotation.x += (-l - legR.rotation.x) * k;
      body.position.y = pose === 'walk' ? Math.abs(Math.cos(phase)) * 0.035 : 0;
      if (t.suit) { const b = 1 + Math.sin(phase * 0.8) * 0.006; body.scale.set(b, 1, b); }
    },
  };
  person.update(1, 'stand');
  return person;
}

/* ----------------------------------------------------------------------------
 * A coiled hose that follows someone about
 * ------------------------------------------------------------------------- */

function makeHose(color = C.coil) {
  const TURNS = 13, N = TURNS * 9, RAD = 5;
  const pos = new Float32Array((N + 1) * RAD * 3), nor = new Float32Array((N + 1) * RAD * 3);
  const idx = [];
  for (let i = 0; i < N; i++) for (let j = 0; j < RAD; j++) {
    const a = i * RAD + j, b = i * RAD + ((j + 1) % RAD);
    idx.push(a, a + RAD, b, b, a + RAD, b + RAD);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setIndex(idx);
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.55 }));
  mesh.frustumCulled = false;
  const T = new THREE.Vector3(), U = new THREE.Vector3(), Vv = new THREE.Vector3(), p = new THREE.Vector3(), q = new THREE.Vector3();
  const at = (u, a, b, out) => {
    const sag = -Math.sin(Math.PI * u) * 0.12;
    const ang = u * TURNS * Math.PI * 2;
    const r = 0.1 * Math.min(1, u * 14, (1 - u) * 14);
    out.lerpVectors(a, b, u);
    out.x += Math.cos(ang) * r;
    out.z += Math.sin(ang) * r;
    out.y += sag;
    return out;
  };
  return {
    mesh,
    set(a, b) {
      for (let i = 0; i <= N; i++) {
        const u = i / N;
        at(u, a, b, p);
        at(Math.min(1, u + 0.004), a, b, q);
        T.subVectors(q, p);
        if (T.lengthSq() < 1e-10) T.set(0, -1, 0);
        T.normalize();
        U.set(0, 1, 0).cross(T);
        if (U.lengthSq() < 1e-6) U.set(1, 0, 0);
        U.normalize();
        Vv.crossVectors(T, U);
        for (let j = 0; j < RAD; j++) {
          const an = (j / RAD) * Math.PI * 2, c = Math.cos(an), s = Math.sin(an), k = (i * RAD + j) * 3;
          const nx = U.x * c + Vv.x * s, ny = U.y * c + Vv.y * s, nz = U.z * c + Vv.z * s;
          nor[k] = nx; nor[k + 1] = ny; nor[k + 2] = nz;
          pos[k] = p.x + nx * 0.021; pos[k + 1] = p.y + ny * 0.021; pos[k + 2] = p.z + nz * 0.021;
        }
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.normal.needsUpdate = true;
    },
  };
}

B4.kit = { C, Parts, makeMaterials, makeEnvironment, textTexture, biohazardTexture, drawBiohazard, sign, F, makePerson, makeHose, unitSphere };
})(window.BSL4 = window.BSL4 || {}, window.THREE);
