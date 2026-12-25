/*
 * Choreography for the BSL-4 explainer: the walk through the lab and the
 * failure drills. Only what moves and what breaks is here. The words are in
 * the page: step n of a sequence is caption n of the <ol class="b4-steps"> in
 * the topic that shares its id, so the two lists must stay the same length
 * (main.js warns if they don't). Becomes BSL4.story. No DOM and no three.js.
 *
 * Positions are [x, z] in metres on a floor of the building (see sim.js).
 */
(function (root) {
'use strict';

const N = Math.PI, E = Math.PI / 2, S = 0;        // which way to face (+z is south)

/* ----------------------------------------------------------------------------
 * The walk in and out. Each step is complete in itself, so it can be entered
 * from either side or jumped to.
 *   floors   how the building is shown      f, from   where you start
 *   path     where you walk                 outfit    what you have on
 *   cam      camera offset from you         show      overlays to switch on
 *   then     what changes when you arrive: outfit, pose, face, hose, spray
 * ------------------------------------------------------------------------- */

const JOURNEY = [
  { floors: 'outside', f: 'ground', from: [-27.5, 42], path: [[-27.5, 31.4]], outfit: 'street', cam: [-10, 7, 13], show: ['security'], then: { face: E } },
  { floors: 'support', f: 'support', from: [-20.4, 9], path: [[-17.2, 8.7], [-14.6, 7.5]], outfit: 'street', cam: [-3, 6.5, 9], show: ['security'], then: { face: N } },
  { floors: 'lab', f: 'lab', from: [-22, 0], path: [[-19.7, 0], [-19.7, 7.2]], outfit: 'street', cam: [-2.6, 9.5, 5.5], show: ['pressure'], then: { face: E } },
  { floors: 'lab', f: 'lab', from: [-19.6, 6], path: [[-16.95, 6], [-16.95, 7.6], [-15.4, 7.6]], outfit: 'street', cam: [-1, 7, 7], then: { outfit: 'scrubs', face: S } },
  { floors: 'lab', f: 'lab', from: [-14.4, 6], path: [[-12.3, 6], [-10.2, 6], [-10.2, 8.4], [-8.9, 8.6]], outfit: 'scrubs', cam: [0.5, 7.4, 6], then: { pose: 'work', face: S } },
  { floors: 'lab', f: 'lab', from: [-8.9, 8.4], path: [[-8.4, 5.9]], outfit: 'scrubs', cam: [0.6, 2.6, 5.6], then: { outfit: 'suit', pose: 'stand', face: S, hose: [-8.6, 5.2] } },
  { floors: 'lab', f: 'lab', from: [-8.4, 5.9], path: [[-7.6, 8], [-3.6, 8], [-0.9, 8]], outfit: 'suit', cam: [1, 6.5, 8], show: ['pressure'], then: { face: E } },
  { floors: 'lab', f: 'lab', from: [-0.9, 8], path: [[-0.3, 7.9]], outfit: 'suit', cam: [1.8, 2.8, 6], show: ['breath'], then: { pose: 'stand', face: S, hose: [0, 8.4] } },
  { floors: 'lab', f: 'lab', from: [-0.3, 7.9], path: [[-0.3, 4.3], [4, 4.25], [4, 3.72]], outfit: 'suit', cam: [-2.6, 3.4, 5.2], show: ['air'], then: { pose: 'work', face: N, hose: [3.5, 4.3] } },
  { floors: 'lab', f: 'lab', from: [4, 3.72], path: [[4, 4.3], [-0.3, 4.3], [-0.3, 8], [-1.0, 8]], outfit: 'suit', cam: [2, 6, 8], then: { pose: 'work', face: -E } },
  { floors: 'lab', f: 'lab', from: [-1.0, 8], path: [[-3.6, 8]], outfit: 'suit', cam: [1.4, 3.6, 6], show: ['waste'], then: { pose: 'arms', face: S, hose: [-3.6, 8.9], spray: 'chemA' } },
  { floors: 'lab', f: 'lab', from: [-3.6, 8], path: [[-7.6, 8], [-8.4, 5.9]], outfit: 'suit', cam: [0.6, 4.2, 6.5], then: { outfit: 'scrubs', pose: 'stand', face: S } },
  { floors: 'lab', f: 'lab', from: [-8.4, 5.9], path: [[-10.3, 6], [-12.3, 6]], outfit: 'scrubs', cam: [0.8, 4, 6.4], then: { outfit: 'towel', pose: 'arms', face: S, spray: 'shower' } },
  { floors: 'lab', f: 'lab', from: [-12.3, 6], path: [[-14.6, 6], [-15.4, 7.5]], outfit: 'towel', cam: [-1.2, 5.6, 7.5], then: { outfit: 'street', pose: 'stand', face: S } },
];

/* ----------------------------------------------------------------------------
 * Drills. Each beat runs, holds the camera on `view` and moves on after `dur`
 * seconds. A is main.js's set of actions; A.b is the live building.
 * ------------------------------------------------------------------------- */

const SCENARIOS = [
  { id: 'normal', name: 'Normal day', view: 'overview', beats: [] },
  { id: 'sc-fan', name: 'One exhaust fan fails', beats: [
    { view: 'fans', show: ['air'], dur: 9 },
    { view: 'fans', show: ['air'], dur: 10, run(A) { A.b.fan[0].ok = false; } },
    { view: 'pressure', show: ['pressure'], dur: 10 },
    { view: 'fans', show: ['air'], dur: 9, run(A) { A.b.fan[0].ok = true; } },
  ] },
  { id: 'sc-power', name: 'The power goes out', beats: [
    { view: 'electrical', dur: 7, run(A) { A.b.utility = false; } },
    { view: 'fans', show: ['air'], dur: 7 },
    { view: 'power', dur: 9 },
    { view: 'pressure', show: ['pressure'], dur: 12 },
    { view: 'overview', dur: 8, run(A) { A.b.utility = true; } },
  ] },
  { id: 'sc-exhaust', name: 'All exhaust fails', beats: [
    { view: 'fans', show: ['air'], dur: 8, run(A) { A.b.fan[0].ok = false; A.b.fan[1].ok = false; } },
    { view: 'pressure', show: ['pressure'], dur: 14 },
    { view: 'pressure', show: ['pressure'], dur: 14, run(A) { A.b.reset(); A.b.interlock = false; A.b.fan[0].ok = false; A.b.fan[1].ok = false; } },
    { view: 'pressure', show: ['pressure'], dur: 10, run(A) { A.b.reset(); } },
  ] },
  { id: 'sc-tear', name: 'A hole in the suit', beats: [
    { view: 'bsc', show: ['breath'], dur: 9, run(A) { A.you({ f: 'lab', at: [4, 3.72], outfit: 'suit', pose: 'work', face: N, hose: [3.5, 4.3] }); } },
    { view: 'bsc', show: ['breath'], dur: 11, run(A) { A.you({ f: 'lab', at: [4, 3.9], outfit: 'suit', pose: 'stand', face: E, hose: [3.5, 4.3] }); } },
    { view: 'hot', dur: 12, run(A) { A.you({ f: 'lab', at: [4, 3.9], outfit: 'suit', path: [[4, 4.3], [-0.3, 4.3], [-0.3, 8], [-3.6, 8]] }); } },
    { view: 'chem', show: ['waste'], dur: 12, run(A) { A.you({ f: 'lab', at: [-3.6, 8], outfit: 'suit', pose: 'arms', face: S, hose: [-3.6, 8.9] }); A.spray('chemA'); } },
    { view: 'change', dur: 10, run(A) { A.you({ f: 'lab', at: [-15.4, 7.5], outfit: 'street', pose: 'stand', face: S }); } },
  ] },
  { id: 'sc-air', name: 'Breathing air is lost', beats: [
    { view: 'breathing', show: ['breath'], dur: 9, run(A) { A.b.air.compressors = [false, false]; } },
    { view: 'breathing', show: ['breath'], dur: 10, run(A) { A.b.air.receiver = Math.min(A.b.air.receiver, 0.3); } },
    { view: 'lab', show: ['breath'], dur: 14, run(A) {
      A.walk('w1', [[6.4, 4.3], [-0.3, 4.3], [-0.3, 4], [-3.6, 4]], { pose: 'arms', face: S, spray: 'chemB' });
      A.walk('w2', [[2.6, 8.3], [-0.6, 8], [-3.6, 8]], { pose: 'arms', face: S, spray: 'chemA' });
    } },
    { view: 'breathing', show: ['breath'], dur: 9, run(A) { A.b.air.compressors = [true, true]; } },
  ] },
  { id: 'sc-spill', name: 'A spill in the lab', beats: [
    { view: 'hot', show: ['air'], dur: 9, run(A) { A.b.aerosol = 1; A.b.timeScale = 1; } },
    { view: 'hot', show: ['air'], dur: 13, run(A) { A.b.aerosol = 1; A.b.timeScale = 120; } },
    { view: 'filters', show: ['air'], dur: 10 },
    { view: 'hot', dur: 10, run(A) { A.b.timeScale = 1; A.b.aerosol = 0; } },
  ] },
  { id: 'sc-collapse', name: 'A colleague collapses', beats: [
    { view: 'hot', dur: 9, run(A) { A.you({ f: 'lab', at: [5.2, 4.9], outfit: 'suit', lying: true, face: -E, hose: [6.2, 4.6] }); } },
    { view: 'hot', dur: 11, run(A) {
      A.walk('w1', [[6.4, 4.4], [6.3, 5.0]], { pose: 'work', face: -E });
      A.walk('w2', [[2.6, 8.3], [-0.3, 8], [-0.3, 4.5], [3.9, 4.8]], { pose: 'work', face: E });
    } },
    { view: 'lab', show: ['pressure'], dur: 14, run(A) {
      A.you({ f: 'lab', at: [5.2, 4.9], outfit: 'suit', lying: true, face: E, path: [[-0.3, 4.6], [-0.3, 8], [-3.4, 8]], speed: 1.3 });
      A.walk('w1', [[-0.3, 4.5], [-0.3, 8], [-1.0, 7.6]], { pose: 'stand', face: -E });
      A.walk('w2', [[-0.3, 4.3], [-0.3, 8], [-4.1, 8.6]], { pose: 'work', face: E });
    } },
    { view: 'chem', show: ['waste'], dur: 12, run(A) { A.you({ f: 'lab', at: [-3.4, 8], outfit: 'suit', lying: true, face: E }); A.spray('chemA'); } },
  ] },
];

const api = { JOURNEY, SCENARIOS, SCENARIO: Object.fromEntries(SCENARIOS.map((s) => [s.id, s])) };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else (root.BSL4 = root.BSL4 || {}).story = api;
})(typeof window !== 'undefined' ? window : globalThis);
