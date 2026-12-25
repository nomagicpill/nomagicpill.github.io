/*
 * The model behind the BSL-4 explainer: a floor plan, a multizone airflow
 * network that solves for every room's pressure, and the building systems that
 * keep it running (exhaust and supply fans, isolation dampers, power, breathing
 * air, effluent tanks). Also the small physics the figures use: HEPA filter
 * penetration, heat kill, air-change clearance and suit leaks. Becomes
 * BSL4.sim. No DOM and no three.js, so it can be required from node.
 *
 * The building is invented. It follows the published rules (BMBL 6th ed. and
 * the others in the Sources topic) but copies no real facility. Pressures are
 * pascals relative to outdoors, flows are cubic metres per second.
 *
 * The airflow model: each room gains air from its supply duct and through the
 * gaps around doors, and loses it to its exhaust duct. Leakage follows the
 * usual power law, Q = C * dP^n. Each step solves
 *     V / (gamma * p0) * dP/dt = sum of flows in
 * implicitly, room by room, so it stays stable however tight the rooms are.
 * A controller on each exhaust damper trims the flow to hold the room's
 * setpoint, as a real one does.
 */
(function (root) {
'use strict';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;

/* ----------------------------------------------------------------------------
 * Floor plan of the containment level (metres; x east, z south, toward you)
 * ------------------------------------------------------------------------- */

const ROOM_H = 3;

// P: pressure setpoint (Pa). ach: air changes per hour. hot: infectious
// material may be loose here, so it is treated as contaminated.
const ROOMS = [
  { id: 'corridor', name: 'Buffer corridor', x1: -21, z1: -13, x2: 21, z2: 13, P: -12, ach: 8, ring: true },
  { id: 'change', name: 'Clean change room', x1: -18, z1: 2, x2: -13.6, z2: 10, P: -25, ach: 10 },
  { id: 'shower', name: 'Personal shower', x1: -13.6, z1: 2, x2: -11, z2: 10, P: -37, ach: 12 },
  { id: 'suit', name: 'Suit room', x1: -11, z1: 2, x2: -5, z2: 10, P: -50, ach: 12 },
  { id: 'chemA', name: 'Chemical shower', x1: -5, z1: 6, x2: -2.2, z2: 10, P: -75, ach: 20, hot: true },
  { id: 'chemB', name: 'Second chemical shower', x1: -5, z1: 2, x2: -2.2, z2: 6, P: -75, ach: 20, hot: true },
  { id: 'lab', name: 'Suit laboratory', x1: -2.2, z1: 2, x2: 11, z2: 10, P: -100, ach: 15, hot: true },
  { id: 'store', name: 'Pathogen storage', x1: 11, z1: 2, x2: 18, z2: 10, P: -112, ach: 12, hot: true },
  { id: 'animal', name: 'Animal room (ABSL-4)', x1: -5, z1: -10, x2: 5, z2: 2, P: -125, ach: 18, hot: true },
  { id: 'proc', name: 'Procedure room', x1: 5, z1: -10, x2: 12, z2: 2, P: -125, ach: 18, hot: true },
  { id: 'waste', name: 'Waste room', x1: 12, z1: -10, x2: 18, z2: -4, P: -137, ach: 12, hot: true },
  { id: 'airlock', name: 'Fumigation airlock', x1: 12, z1: -4, x2: 18, z2: 2, P: -62, ach: 10, hot: true },
  { id: 'cabEntry', name: 'Cabinet lab change and shower', x1: -18, z1: -10, x2: -14, z2: 2, P: -30, ach: 10 },
  { id: 'cabLab', name: 'Cabinet laboratory', x1: -14, z1: -10, x2: -5, z2: 2, P: -60, ach: 12 },
];
const ROOM = Object.fromEntries(ROOMS.map((r) => [r.id, r]));
for (const r of ROOMS) {
  r.area = r.ring ? 42 * 26 - 36 * 20 : (r.x2 - r.x1) * (r.z2 - r.z1);
  r.V = r.area * ROOM_H;
  r.cx = (r.x1 + r.x2) / 2;
  r.cz = (r.z1 + r.z2) / 2;
}

// kind: std (a normal lab door with gaps) or apr (air-pressure-resistant: an
// inflated or compressed gasket all round). lock: doors that share an
// interlock, where only one may be open at a time. axis: the wall's direction.
const DOORS = [
  { id: 'd-change', a: 'corridor', b: 'change', x: -18, z: 6, axis: 'z', kind: 'std', lock: 'L1' },
  { id: 'd-shower1', a: 'change', b: 'shower', x: -13.6, z: 6, axis: 'z', kind: 'std', lock: 'L1' },
  { id: 'd-shower2', a: 'shower', b: 'suit', x: -11, z: 6, axis: 'z', kind: 'std', lock: 'L1' },
  { id: 'd-chemA1', a: 'suit', b: 'chemA', x: -5, z: 8, axis: 'z', kind: 'apr', lock: 'A' },
  { id: 'd-chemA2', a: 'chemA', b: 'lab', x: -2.2, z: 8, axis: 'z', kind: 'apr', lock: 'A' },
  { id: 'd-chemB1', a: 'suit', b: 'chemB', x: -5, z: 4, axis: 'z', kind: 'apr', lock: 'B' },
  { id: 'd-chemB2', a: 'chemB', b: 'lab', x: -2.2, z: 4, axis: 'z', kind: 'apr', lock: 'B' },
  { id: 'd-store', a: 'lab', b: 'store', x: 11, z: 5, axis: 'z', kind: 'std' },
  { id: 'd-animal', a: 'lab', b: 'animal', x: 1.5, z: 2, axis: 'x', kind: 'std' },
  { id: 'd-proc', a: 'lab', b: 'proc', x: 8, z: 2, axis: 'x', kind: 'std' },
  { id: 'd-anproc', a: 'animal', b: 'proc', x: 5, z: -4, axis: 'z', kind: 'std' },
  { id: 'd-waste', a: 'proc', b: 'waste', x: 12, z: -7, axis: 'z', kind: 'std' },
  { id: 'd-lock1', a: 'proc', b: 'airlock', x: 12, z: -1, axis: 'z', kind: 'apr', lock: 'F' },
  { id: 'd-lock2', a: 'airlock', b: 'corridor', x: 18, z: -1, axis: 'z', kind: 'apr', lock: 'F' },
  { id: 'd-cab1', a: 'corridor', b: 'cabEntry', x: -18, z: -4, axis: 'z', kind: 'std', lock: 'C' },
  { id: 'd-cab2', a: 'cabEntry', b: 'cabLab', x: -14, z: -4, axis: 'z', kind: 'std', lock: 'C' },
];
const DOOR = Object.fromEntries(DOORS.map((d) => [d.id, d]));

/* ----------------------------------------------------------------------------
 * Airflow network
 * ------------------------------------------------------------------------- */

const GAMMA_P0 = 1.4 * 101325;
const LEAK_N = 0.6;
const LEAK_C = { std: 0.008, apr: 0.00006, shell: 0.03, wall: 0.0001 };
const DOORWAY_C = 1.35;          // a 1.9 m2 doorway as an orifice, per Pa^0.5

// Signed power-law flow, linear near zero so its slope stays finite.
function leak(C, dP, n) {
  const m = Math.abs(dP);
  if (m < 0.2) return C * Math.pow(0.2, n) * (dP / 0.2);
  return Math.sign(dP) * C * Math.pow(m, n);
}
function leakSlope(C, dP, n) {
  const m = Math.max(0.2, Math.abs(dP));
  return m <= 0.2 ? C * Math.pow(0.2, n) / 0.2 : C * n * Math.pow(m, n - 1);
}

class Building {
  constructor() {
    this.links = DOORS.map((d) => ({ door: d, a: d.a, b: d.b, C: LEAK_C[d.kind], open: 0, want: 0 }));
    this.linkOf = Object.fromEntries(this.links.map((l) => [l.door.id, l]));
    this.zones = ROOMS.map((r) => ({
      r, id: r.id, P: r.P, shown: r.P, Qe0: 0, Qs0: 0, damper: 1, links: [],
      shellC: r.id === 'corridor' ? LEAK_C.shell : 0,
      // Sealed walls leak a trace to the corridor around them.
      wallC: r.id === 'corridor' ? 0 : LEAK_C.wall,
    }));
    this.zoneOf = Object.fromEntries(this.zones.map((z) => [z.id, z]));
    for (const l of this.links) {
      this.zoneOf[l.a].links.push({ l, other: this.zoneOf[l.b] });
      this.zoneOf[l.b].links.push({ l, other: this.zoneOf[l.a] });
    }
    // Size every fan duty from the design pressures: exhaust gives the air
    // changes; supply makes up whatever does not come in around the doors.
    for (const z of this.zones) {
      z.Qe0 = (z.r.ach * z.r.V) / 3600;
      const inleak = this.leakInto(z, z.P);
      z.Qs0 = z.Qe0 - inleak;
      if (z.Qs0 < 0.02) { z.Qs0 = 0.02; z.Qe0 = inleak + 0.02; }
    }
    this.reset();
  }

  reset() {
    this.t = 0;
    for (const z of this.zones) { z.P = z.r.P; z.shown = z.r.P; z.damper = 1; }
    for (const l of this.links) { l.open = 0; l.want = 0; }
    this.fan = [{ on: true, ok: true, speed: 0.5 }, { on: true, ok: true, speed: 0.5 }];
    this.supply = { on: true, speed: 1, damper: 1 };
    this.exhaustDamper = 1;                // the gas-tight isolation dampers
    this.interlock = true;                 // supply shuts if exhaust is lost
    this.utility = true;
    this.gen = { ok: true, running: false, t: 0 };
    this.ups = 1;                          // battery charge, 0..1
    this.power = 'utility';
    this.air = { compressors: [true, true], receiver: 1, bank: 1, source: 'compressor' };
    this.suits = 3;
    this.aerosol = 0;                      // airborne material left after a spill, 0..1
    this.fexh = 1;
    this.fsup = 1;
    this.alarm = null;
  }

  // Net leakage into zone z if it sat at pressure P.
  leakInto(z, P) {
    let q = 0;
    for (const { l, other } of z.links) {
      const dP = other.P - P;
      q += leak(l.C, dP, LEAK_N);
      if (l.open > 0) q += leak(DOORWAY_C * l.open, dP, 0.5);
    }
    if (z.shellC) q += leak(z.shellC, 0 - P, LEAK_N);
    if (z.wallC) q += leak(z.wallC, this.zoneOf.corridor.P - P, LEAK_N);
    return q;
  }
  leakSlope(z, P) {
    let s = 0;
    for (const { l, other } of z.links) {
      const dP = other.P - P;
      s += leakSlope(l.C, dP, LEAK_N);
      if (l.open > 0) s += leakSlope(DOORWAY_C * l.open, dP, 0.5);
    }
    if (z.shellC) s += leakSlope(z.shellC, -P, LEAK_N);
    if (z.wallC) s += leakSlope(z.wallC, this.zoneOf.corridor.P - P, LEAK_N);
    return s;
  }

  // Fans have a finite head: one pushing against back pressure, or pulling on
  // a deeper vacuum, moves less air.
  Qs(z, P) {
    return z.Qs0 * this.fsup * Math.sqrt(Math.max(0, 1 - clamp((P - z.r.P) / 420, -0.5, 1)));
  }
  Qe(z, P) {
    return z.Qe0 * z.damper * this.fexh * Math.sqrt(Math.max(0, 1 + clamp((P - z.r.P) / 420, -1, 0.5)));
  }

  /* Ask for a door. Interlocked doors refuse while a partner is open. */
  request(id, open) {
    const l = this.linkOf[id];
    if (!l) return false;
    if (open && l.door.lock) {
      const busy = this.links.some((m) => m !== l && m.door.lock === l.door.lock && (m.want > 0 || m.open > 0.02));
      if (busy) return false;
    }
    l.want = open ? 1 : 0;
    return true;
  }
  closeAll() { for (const l of this.links) l.want = 0; }

  step(dt) {
    let left = Math.min(dt, 5);
    while (left > 1e-6) { const h = Math.min(0.05, left); this.substep(h); left -= h; }
  }

  substep(dt) {
    this.t += dt;
    // Doors swing.
    for (const l of this.links) l.open += clamp(l.want - l.open, -dt / 1.1, dt / 1.1);

    // Power: utility, else batteries bridge to the generator.
    if (this.utility) {
      this.power = 'utility';
      this.gen.running = false;
      this.gen.t = 0;
      this.ups = Math.min(1, this.ups + dt / 600);
    } else {
      this.gen.t += dt;
      this.gen.running = this.gen.ok && this.gen.t > 8;
      if (this.gen.running) this.power = 'generator';
      else {
        this.power = this.ups > 0 ? 'ups' : 'none';
        this.ups = Math.max(0, this.ups - dt / 900);
      }
    }
    // Batteries carry the controls and alarms, not the big fan motors.
    const motors = this.power === 'utility' || this.power === 'generator';

    // Two exhaust fans, each sized to carry the whole building, normally
    // sharing the work. If one stops the other speeds up.
    const live = this.fan.filter((f) => f.on && f.ok && motors).length;
    for (const f of this.fan) {
      const target = f.on && f.ok && motors ? (live === 2 ? 0.5 : 1) : 0;
      f.speed += (target - f.speed) * Math.min(1, dt / (target > f.speed ? 2.2 : 3.0));
    }
    const pull = clamp(this.fan[0].speed + this.fan[1].speed, 0, 1);

    // Losing exhaust shuts the supply (the interlock); losing it altogether
    // shuts the gas-tight dampers and leaves the lab sealed.
    const exhaustLost = pull < 0.55;
    const dead = live === 0 && pull < 0.2;
    this.exhaustDamper += clamp((dead && this.interlock ? 0 : 1) - this.exhaustDamper, -dt / 2, dt / 4);
    // On the way back exhaust comes first: supply reopens slowly, and only
    // while the lab is still safely negative.
    const mayOpen = pull > 0.9 && this.zoneOf.lab.P < -60;
    this.supply.damper += clamp((exhaustLost && this.interlock ? 0 : !this.interlock || mayOpen ? 1 : this.supply.damper) - this.supply.damper, -dt / 1.2, dt / 9);
    const sTarget = this.supply.on && motors ? 1 : this.supply.on && !this.interlock && this.power !== 'none' ? 1 : 0;
    this.supply.speed += (sTarget - this.supply.speed) * Math.min(1, dt / 4);
    this.fexh = pull * this.exhaustDamper;
    this.fsup = this.supply.speed * this.supply.damper;

    // Exhaust dampers trim each room back to its setpoint. Control holds
    // still while a door is open, or it would wind up chasing the shared
    // pressure and lurch when the door shut.
    for (const z of this.zones) {
      if (z.links.some(({ l }) => l.open > 0.02)) { z.damper += (1 - z.damper) * Math.min(1, dt); continue; }
      const err = z.P - z.r.P;                         // positive: not negative enough
      const rate = Math.min(0.9, 0.06 + 0.15 * z.r.V / 100);
      z.damper = clamp(z.damper + clamp(err * 0.012, -rate, err > 15 ? 0.9 : rate) * dt, 0.02, 1.4);
    }

    // Pressures: implicit Euler, Gauss-Seidel over rooms, Newton within each.
    for (const z of this.zones) z.P0 = z.P;
    for (let sweep = 0; sweep < 10; sweep++) {
      let worst = 0;
      for (const z of this.zones) {
        const k = z.r.V / (GAMMA_P0 * dt);
        let P = z.P;
        for (let i = 0; i < 6; i++) {
          const f = k * (P - z.P0) - this.Qs(z, P) + this.Qe(z, P) - this.leakInto(z, P);
          const s = k + this.leakSlope(z, P) + 1e-6 + (this.Qe(z, P + 0.5) - this.Qe(z, P - 0.5)) - (this.Qs(z, P + 0.5) - this.Qs(z, P - 0.5));
          const d = clamp(f / s, -60, 60);
          P -= d;
          if (Math.abs(d) < 0.005) break;
        }
        worst = Math.max(worst, Math.abs(P - z.P));
        z.P = P;
      }
      if (worst < 0.01) break;
    }
    for (const z of this.zones) z.shown += (z.P - z.shown) * Math.min(1, dt / 0.35);

    // Breathing air: two compressors feed a receiver; a bottle bank waits.
    const A = this.air;
    const comp = motors && (A.compressors[0] || A.compressors[1]);
    if (comp) { A.source = 'compressor'; A.receiver = Math.min(1, A.receiver + dt / 60); }
    else if (A.receiver > 0.25) { A.source = 'receiver'; A.receiver = Math.max(0.25, A.receiver - dt / 80); }
    else if (A.bank > 0) { A.source = 'bank'; A.bank = Math.max(0, A.bank - dt / 3600); }
    else A.source = 'none';

    // Anything airborne after a spill leaves with the exhaust.
    if (this.aerosol > 0) {
      const z = this.zoneOf.lab;
      this.aerosol *= Math.exp(-(this.Qe(z, z.P) / z.r.V) * dt * (this.timeScale || 1));
      if (this.aerosol < 1e-7) this.aerosol = 0;
    }
  }

  P(id) { return this.zoneOf[id].P; }
  ach(id) { const z = this.zoneOf[id]; return (this.Qe(z, z.P) * 3600) / z.r.V; }
  totalExhaust() { let q = 0; for (const z of this.zones) q += this.Qe(z, z.P); return q; }

  // Air speed through an open doorway or door gap, m/s, positive from a to b.
  doorFlow(id) {
    const l = this.linkOf[id];
    const dP = this.zoneOf[l.a].P - this.zoneOf[l.b].P;
    const q = leak(l.C, dP, LEAK_N) + (l.open > 0 ? leak(DOORWAY_C * l.open, dP, 0.5) : 0);
    return { q, dP };
  }

  // Is air still moving the right way: from clean toward contaminated?
  status() {
    const lab = this.P('lab'), out = 0;
    const inward = this.P('chemA') > lab - 3 && lab < out - 5;
    if (lab > 2) return { level: 5, text: 'Lab pressure is positive' };
    if (this.fexh < 0.05 && this.exhaustDamper < 0.1) return { level: 3, text: 'Sealed: dampers shut' };
    if (this.air.source === 'none') return { level: 5, text: 'No breathing air' };
    if (this.fexh < 0.5) return { level: 4, text: 'Exhaust airflow lost' };
    if (this.air.source !== 'compressor') return { level: 3, text: 'Breathing air on reserve' };
    if (!inward || Math.abs(lab - ROOM.lab.P) > 30) return { level: 2, text: 'Pressure alarm' };
    if (this.power !== 'utility') return { level: 1, text: 'On ' + (this.power === 'ups' ? 'batteries' : 'generator') };
    if (!this.fan.every((f) => f.on && f.ok) || !this.air.compressors.every(Boolean)) return { level: 1, text: 'Running on a spare' };
    return { level: 0, text: 'Normal' };
  }
}

/* ----------------------------------------------------------------------------
 * HEPA filters: classical single-fibre theory
 * ------------------------------------------------------------------------- */

// Fraction of particles of diameter d (micrometres) that get through one
// filter. Diffusion catches the small ones and interception the large ones;
// in between is the most penetrating size. Fibre diameter and packing are
// typical of glass HEPA paper, and the paper's thickness is set so that a 0.3
// micrometre particle gets through at exactly the 0.03% a HEPA filter allows.
const HEPA = { df: 0.65e-6, alpha: 0.07, v: 0.025, mu: 1.81e-5, lambda: 0.066e-6, T: 296, kB: 1.380649e-23 };
function singleFibre(dUm) {
  const { df, alpha, v, mu, lambda, T, kB } = HEPA;
  const d = dUm * 1e-6;
  const kn = (2 * lambda) / d;
  const cc = 1 + kn * (1.257 + 0.4 * Math.exp(-1.1 / kn));
  const D = (kB * T * cc) / (3 * Math.PI * mu * d);
  const Ku = -0.5 * Math.log(alpha) - 0.75 + alpha - 0.25 * alpha * alpha;
  const Pe = ((v / (1 - alpha)) * df) / D;
  const R = d / df;
  const eD = 1.6 * Math.pow((1 - alpha) / Ku, 1 / 3) * Math.pow(Pe, -2 / 3);
  const eR = (0.6 * (1 - alpha) / Ku) * (R * R) / (1 + R);
  return { eD: Math.min(1, eD), eR: Math.min(1, eR), e: Math.min(1, eD + eR) };
}
const HEPA_K = -Math.log(3e-4) / singleFibre(0.3).e;
function penetration(dUm, filters = 1) {
  return Math.exp(-HEPA_K * singleFibre(dUm).e * filters);
}
// What each mechanism alone would let through (for drawing the two curves).
function penetrationBy(dUm) {
  const s = singleFibre(dUm);
  return { diffusion: Math.exp(-HEPA_K * s.eD), interception: Math.exp(-HEPA_K * s.eR) };
}
function mostPenetrating() {
  let best = 0, at = 0;
  for (let i = 0; i <= 400; i++) {
    const d = Math.pow(10, -2 + (2.5 * i) / 400);
    const p = penetration(d);
    if (p > best) { best = p; at = d; }
  }
  return { d: at, p: best };
}

/* ----------------------------------------------------------------------------
 * Heat, clearance, suits
 * ------------------------------------------------------------------------- */

// Log10 reduction of heat-resistant spores (Geobacillus stearothermophilus,
// the test organism for steam) after `min` minutes at T degrees C.
const SPORE = { D121: 1.5, z: 10 };
function logKill(T, min, s = SPORE) { return (min / s.D121) * Math.pow(10, (T - 121.1) / s.z); }

// Minutes for the air changes to remove `frac` of what is airborne, assuming
// perfect mixing.
function clearanceMinutes(ach, frac) { return (-Math.log(1 - frac) / ach) * 60; }

// A pressurised suit with a hole in it. Supply (L/min) and pressure (Pa): how
// fast air leaves, and the largest hole the supply can keep up with.
function suitLeak(supplyLpm, pa, holeMm) {
  const rho = 1.2, Cd = 0.62;
  const v = Math.sqrt((2 * pa) / rho);
  const area = Math.PI * Math.pow(holeMm / 2000, 2);
  const need = Cd * area * v * 60000;                       // L/min the hole passes at pa
  const maxArea = supplyLpm / 60000 / (Cd * v);
  const maxMm = 2000 * Math.sqrt(maxArea / Math.PI);
  // Past that size the pressure falls until the flows balance.
  const hold = need <= supplyLpm ? pa : 0.5 * rho * Math.pow(supplyLpm / 60000 / (Cd * area), 2);
  return { v: Math.sqrt((2 * hold) / rho), need: Math.min(need, supplyLpm), maxMm, hold };
}

const api = {
  clamp, lerp, ROOMS, ROOM, ROOM_H, DOORS, DOOR, Building,
  HEPA, penetration, penetrationBy, mostPenetrating, singleFibre,
  SPORE, logKill, clearanceMinutes, suitLeak,
};
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else (root.BSL4 = root.BSL4 || {}).sim = api;
})(typeof window !== 'undefined' ? window : globalThis);
