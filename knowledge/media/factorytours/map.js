/* Factory tours: the map.

   A small pan-and-zoom world map drawn on one <canvas> from basemap.js.
   No tiles, no library, no network. It knows nothing about tours beyond
   "points": the page (app.js) hands it a list and listens for clicks.

     var map = FactoryTours.createMap(element, {
       groups:  { vehicles: { color: '--ft-c-vehicles', glyph: 'M...' }, ... },
       onSelect: function (id) {},        // a marker was clicked
       onMove:   function () {}           // the view changed (pan, zoom, resize)
     });
     map.setPoints([{ id, lon, lat, name, sub, group, shape, hollow }]);
     map.select(id);  map.flyTo(lon, lat, zoom);  map.fit(points);
     map.bounds();    map.setPin(lon, lat) / map.setPin(null);  map.refresh();

   Projection is Web Mercator with the world one unit wide, so a zoom of z
   means the world is 256 * 2^z CSS pixels across, as on any web map. */
(function (root) {
  'use strict';
  var FT = root.FactoryTours = root.FactoryTours || {};

  var PI = Math.PI;
  var LAT_N = 84, LAT_S = -58;      // the map stops short of the poles
  var MAX_Z = 11;
  var CLUSTER_PX = 25;              // markers closer than this merge
  var LABEL_FONT = '11px Arial, Helvetica, sans-serif';   // the site's typeface

  function lonX(lon) { return (lon + 180) / 360; }
  function latY(lat) {
    var s = Math.sin(lat * PI / 180);
    return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * PI);
  }
  function xLon(x) { return x * 360 - 180; }
  function yLat(y) { return 360 / PI * Math.atan(Math.exp((0.5 - y) * 2 * PI)) - 90; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  /* "Encoded polyline" text -> flat [x0, y0, x1, y1, ...] in world units. */
  function decode(str, q) {
    var out = [], x = 0, y = 0, i = 0, n = str.length, b, shift, res, k;
    while (i < n) {
      for (k = 0; k < 2; k++) {
        res = 0; shift = 0;
        do {
          b = str.charCodeAt(i++) - 63;
          res |= (b & 31) << shift;
          shift += 5;
        } while (b >= 32);
        res = (res & 1) ? ~(res >> 1) : (res >> 1);
        if (k) y += res; else x += res;
      }
      out.push(lonX(x / q), latY(y / q));
    }
    return out;
  }

  /* Lines sorted into a coarse grid, so a zoomed-in view only draws the
     cells it can see. */
  function Grid(n) { this.n = n; this.cells = {}; this.list = []; }
  Grid.prototype.add = function (pts, close) {
    var x0 = 1, y0 = 1, x1 = 0, y1 = 0, i;
    for (i = 0; i < pts.length; i += 2) {
      if (pts[i] < x0) x0 = pts[i];
      if (pts[i] > x1) x1 = pts[i];
      if (pts[i + 1] < y0) y0 = pts[i + 1];
      if (pts[i + 1] > y1) y1 = pts[i + 1];
    }
    var key = Math.floor((x0 + x1) / 2 * this.n) + ',' + Math.floor((y0 + y1) / 2 * this.n);
    var c = this.cells[key];
    if (!c) {
      c = this.cells[key] = { path: new Path2D(), x0: x0, y0: y0, x1: x1, y1: y1 };
      this.list.push(c);
    }
    c.x0 = Math.min(c.x0, x0); c.y0 = Math.min(c.y0, y0);
    c.x1 = Math.max(c.x1, x1); c.y1 = Math.max(c.y1, y1);
    c.path.moveTo(pts[0], pts[1]);
    for (i = 2; i < pts.length; i += 2) c.path.lineTo(pts[i], pts[i + 1]);
    if (close) c.path.closePath();
  };
  Grid.prototype.each = function (vb, fn) {
    for (var i = 0; i < this.list.length; i++) {
      var c = this.list[i];
      if (c.x1 >= vb.x0 && c.x0 <= vb.x1 && c.y1 >= vb.y0 && c.y0 <= vb.y1) fn(c.path);
    }
  };

  var base = null;   // decoded once, shared by every map on the page

  function buildBase() {
    var bm = FT.basemap;
    var arcs = bm.arcs.split(' ').map(function (s) { return decode(s, bm.q); });
    var borders = new Grid(12), coast = new Grid(16);
    arcs.forEach(function (a, i) { (i < bm.borders ? borders : coast).add(a, false); });

    var countries = bm.countries.map(function (c) {
      var path = new Path2D(), x0 = 1, y0 = 1, x1 = 0, y1 = 0;
      c[5].forEach(function (ring) {
        var first = true;
        ring.forEach(function (ref) {
          var rev = ref < 0, a = arcs[rev ? ~ref : ref], n = a.length / 2, k, j, x, y;
          for (k = 0; k < n; k++) {
            j = (rev ? n - 1 - k : k) * 2;
            x = a[j]; y = a[j + 1];
            if (first) { path.moveTo(x, y); first = false; }
            else if (k > 0) path.lineTo(x, y);
            if (x < x0) x0 = x; if (x > x1) x1 = x;
            if (y < y0) y0 = y; if (y > y1) y1 = y;
          }
        });
        path.closePath();
      });
      return {
        name: c[0], code: c[1],
        lx: c[2] == null ? null : lonX(c[2]), ly: c[3] == null ? null : latY(c[3]), lz: c[4],
        path: path, x0: x0, y0: y0, x1: x1, y1: y1
      };
    });

    function lines(str, n) {
      var g = new Grid(n);
      if (str) str.split(' ').forEach(function (s) { g.add(decode(s, bm.q), false); });
      return g;
    }
    var lakes = new Grid(8);
    if (bm.lakes) bm.lakes.split(' ').forEach(function (s) { lakes.add(decode(s, bm.q), true); });

    var cities = bm.cities.map(function (c) {
      return { name: c[0], code: c[1], lon: c[2], lat: c[3], x: lonX(c[2]), y: latY(c[3]), rank: c[4], cap: c[5] };
    });

    return {
      countries: countries, borders: borders, coast: coast, lakes: lakes,
      states1: lines(bm.states[0], 10), states2: lines(bm.states[1], 12), cities: cities
    };
  }

  // The zoom at which a city of each Natural Earth rank earns a label.
  var CITY_ZOOM = [3.4, 3.4, 4.2, 5, 5.7, 6.3, 6.3, 7.3, 8.2];

  FT.geo = { lonX: lonX, latY: latY, xLon: xLon, yLat: yLat };
  FT.cities = function () { if (!base) base = buildBase(); return base.cities; };

  FT.createMap = function (el, opts) {
    opts = opts || {};
    if (!base) base = buildBase();

    var canvas = document.createElement('canvas');
    canvas.className = 'ft-canvas';
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'application');
    canvas.setAttribute('aria-label', 'Map of factory tours. Drag to pan, scroll or pinch to zoom, arrow keys and plus or minus from the keyboard. The list of tours beside the map holds the same information.');
    el.appendChild(canvas);
    var tip = document.createElement('div');
    tip.className = 'ft-tip';
    tip.hidden = true;
    el.appendChild(tip);

    var ctx = canvas.getContext('2d');
    var dpr = 1, width = 0, height = 0;
    var yN = latY(LAT_N), yS = latY(LAT_S);
    var view = { x: lonX(8), y: latY(28), z: 2 };
    var minZ = 1;
    var points = [], byId = {};
    var selected = null, hover = null, pin = null;
    var clusters = [], clusterKey = '';
    var items = [];                 // what is on screen right now, for hit-testing
    var raf = 0, anim = null, wheelTarget = null;
    var col = {}, groupCol = {}, glyphs = {};
    var started = false;

    Object.keys(opts.groups || {}).forEach(function (k) {
      if (opts.groups[k].glyph) glyphs[k] = new Path2D(opts.groups[k].glyph);
    });

    function readColors() {
      var cs = getComputedStyle(el);
      function v(name, fallback) { return (cs.getPropertyValue(name) || '').trim() || fallback; }
      col = {
        water: v('--ft-water', '#dfe6ea'), land: v('--ft-land', '#f8f8f6'),
        line: v('--ft-line', '#b9b9b3'), line2: v('--ft-line-2', '#dcdcd6'),
        coast: v('--ft-coast', '#c5ccd0'), label: v('--ft-label', '#6b6b66'),
        label2: v('--ft-label-2', '#8a8a84'), ink: v('--text', '#000'),
        bg: v('--bg', '#fff'), muted: v('--ft-muted', '#8a8a84'), link: v('--link', '#2563eb'),
        onMark: v('--ft-on-mark', '#fff'), onYellow: v('--ft-on-yellow', '#0b0b0b')
      };
      groupCol = {};
      Object.keys(opts.groups || {}).forEach(function (k) {
        groupCol[k] = v(opts.groups[k].color, '#777');
      });
    }

    function worldPx() { return 256 * Math.pow(2, view.z); }

    function constrain() {
      // Zoomed all the way out, the whole world fits across the map. On a tall,
      // narrow map that leaves open water above and below, which is better than
      // hiding a continent off the side.
      minZ = Math.log(width / 256) / Math.LN2;
      view.z = clamp(view.z, minZ, MAX_Z);
      var W = worldPx(), hx = width / 2 / W, hy = height / 2 / W;
      view.x = hx >= 0.5 ? 0.5 : clamp(view.x, hx, 1 - hx);
      view.y = hy * 2 >= (yS - yN) ? (yN + yS) / 2 : clamp(view.y, yN + hy, yS - hy);
    }

    function resize() {
      var r = el.getBoundingClientRect();
      if (!r.width || !r.height) return;
      width = r.width; height = r.height;
      dpr = Math.min(root.devicePixelRatio || 1, 2.5);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = width + 'px';
      canvas.style.height = height + 'px';
      if (!started) { started = true; view.z = 0; }
      constrain();
      moved();
    }

    function request() { if (!raf) raf = requestAnimationFrame(frame); }
    function moved() { request(); if (opts.onMove) opts.onMove(); }

    /* ------------------------------------------------------------ clusters */

    function recluster() {
      // Clusters are worked out in world units at a zoom snapped to half
      // steps, so they hold still while a zoom is in flight.
      var zs = Math.round(view.z * 2) / 2;
      var key = zs + '|' + (selected || '') + '|' + points.length + '|' + pointsStamp;
      if (key === clusterKey) return;
      clusterKey = key;
      var tight = zs >= MAX_Z - 0.5;
      var R = (tight ? 12 : CLUSTER_PX) / (256 * Math.pow(2, zs));
      var grid = {}, out = [];
      points.forEach(function (p) {
        if (p.id === selected) return;
        var gx = Math.floor(p.x / R), gy = Math.floor(p.y / R), best = null, bd = R * R, i, j, c, d;
        for (i = -1; i <= 1; i++) for (j = -1; j <= 1; j++) {
          var cell = grid[(gx + i) + ',' + (gy + j)];
          if (!cell) continue;
          for (var k = 0; k < cell.length; k++) {
            c = cell[k];
            d = (c.x0 - p.x) * (c.x0 - p.x) + (c.y0 - p.y) * (c.y0 - p.y);
            if (d < bd) { bd = d; best = c; }
          }
        }
        if (best) { best.members.push(p); return; }
        c = { x0: p.x, y0: p.y, members: [p] };
        (grid[gx + ',' + gy] = grid[gx + ',' + gy] || []).push(c);
        out.push(c);
      });
      function centre(c) {
        var sx = 0, sy = 0;
        c.members.forEach(function (m) { sx += m.x; sy += m.y; });
        c.x = sx / c.members.length; c.y = sy / c.members.length;
      }
      out.forEach(centre);
      // A busy cluster is drawn larger than the distance that formed it, so
      // neighbours can end up on top of each other. Fold those together until
      // no two discs overlap.
      if (!tight) {
        var px = 1 / (256 * Math.pow(2, zs)), again = true, guard = 0, a, b;
        while (again && guard++ < 16) {
          again = false;
          for (a = 0; a < out.length; a++) for (b = a + 1; b < out.length; b++) {
            var A = out[a], B = out[b];
            var need = (discR(A.members.length) + discR(B.members.length) - 2) * px;
            var dx = A.x - B.x, dy = A.y - B.y;
            if (dx * dx + dy * dy < need * need) {
              A.members = A.members.concat(B.members);
              centre(A);
              out.splice(b, 1); b--;
              again = true;
            }
          }
        }
      }
      out.forEach(function (c) { c.spread = tight && c.members.length > 1; });
      clusters = out;
    }
    function discR(n) { return n === 1 ? 9 : 11 + Math.min(9, Math.sqrt(n) * 1.7); }
    var pointsStamp = 0;

    /* -------------------------------------------------------------- drawing */

    function frame() {
      raf = 0;
      if (!width) return;
      stepAnimations();
      draw();
      if (anim || wheelTarget) request();
    }

    function draw() {
      var W = worldPx();
      var ox = width / 2 - view.x * W, oy = height / 2 - view.y * W;
      var vb = { x0: -ox / W, y0: -oy / W, x1: (width - ox) / W, y1: (height - oy) / W };
      var z = view.z, i;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = col.water;
      ctx.fillRect(0, 0, width, height);

      ctx.setTransform(dpr * W, 0, 0, dpr * W, dpr * ox, dpr * oy);
      ctx.lineJoin = 'round';
      ctx.fillStyle = col.land;
      for (i = 0; i < base.countries.length; i++) {
        var c = base.countries[i];
        if (c.x1 >= vb.x0 && c.x0 <= vb.x1 && c.y1 >= vb.y0 && c.y0 <= vb.y1) ctx.fill(c.path, 'evenodd');
      }
      ctx.strokeStyle = col.coast;
      ctx.lineWidth = 0.9 / W;
      base.coast.each(vb, function (p) { ctx.stroke(p); });
      ctx.fillStyle = col.water;
      base.lakes.each(vb, function (p) { ctx.fill(p); ctx.stroke(p); });
      if (z >= 3) {
        ctx.strokeStyle = col.line2;
        ctx.lineWidth = 0.8 / W;
        base.states1.each(vb, function (p) { ctx.stroke(p); });
        if (z >= 4.6) base.states2.each(vb, function (p) { ctx.stroke(p); });
      }
      ctx.strokeStyle = col.line;
      ctx.lineWidth = 1 / W;
      base.borders.each(vb, function (p) { ctx.stroke(p); });

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      layout(W, ox, oy);
      drawLabels(W, ox, oy, vb);
      drawMarkers();
    }

    /* Decide what marker goes where, in screen pixels. */
    function layout(W, ox, oy) {
      recluster();
      items = [];
      var pad = 40;
      clusters.forEach(function (c) {
        var x = c.x * W + ox, y = c.y * W + oy;
        if (x < -pad || y < -pad || x > width + pad || y > height + pad) return;
        var n = c.members.length;
        if (n === 1) {
          items.push({ x: x, y: y, r: 9, p: c.members[0] });
        } else if (c.spread) {
          // Tours that share a spot at full zoom fan out in a ring.
          var ring = n <= 6 ? 17 : 17 + (n - 6) * 2.5;
          c.members.forEach(function (m, k) {
            var a = -PI / 2 + k * 2 * PI / n;
            items.push({ x: x + Math.cos(a) * ring, y: y + Math.sin(a) * ring, r: 9, p: m, cx: x, cy: y });
          });
        } else {
          items.push({ x: x, y: y, r: discR(n), members: c.members });
        }
      });
      if (selected && byId[selected]) {
        var s = byId[selected];
        items.push({ x: s.x * W + ox, y: s.y * W + oy, r: 11, p: s, sel: true });
      }
    }

    function shapePath(shape, x, y, r) {
      ctx.beginPath();
      if (shape === 'square') {
        var s = r * 0.88, k = 3;
        ctx.moveTo(x - s + k, y - s);
        ctx.arcTo(x + s, y - s, x + s, y + s, k);
        ctx.arcTo(x + s, y + s, x - s, y + s, k);
        ctx.arcTo(x - s, y + s, x - s, y - s, k);
        ctx.arcTo(x - s, y - s, x + s, y - s, k);
        ctx.closePath();
      } else if (shape === 'diamond') {
        var d = r * 1.18;
        ctx.moveTo(x, y - d); ctx.lineTo(x + d, y); ctx.lineTo(x, y + d); ctx.lineTo(x - d, y);
        ctx.closePath();
      } else {
        ctx.arc(x, y, r, 0, 2 * PI);
      }
    }

    function drawMarker(it) {
      var p = it.p, x = it.x, y = it.y, r = it.r + (hover === it.key ? 1.5 : 0);
      var fill = groupCol[p.group] || col.muted;
      if (it.cx != null) {
        ctx.strokeStyle = col.muted; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(it.cx, it.cy); ctx.lineTo(x, y); ctx.stroke();
      }
      if (it.sel) {
        shapePath(p.shape, x, y, r + 5.5);
        ctx.fillStyle = col.ink; ctx.fill();
      }
      shapePath(p.shape, x, y, r + 2);
      ctx.fillStyle = col.land; ctx.fill();
      shapePath(p.shape, x, y, r);
      if (p.hollow) {
        ctx.fillStyle = col.land; ctx.fill();
        ctx.strokeStyle = col.muted; ctx.lineWidth = 1.8;
        ctx.setLineDash([3, 2.2]); ctx.stroke(); ctx.setLineDash([]);
      } else {
        ctx.fillStyle = fill; ctx.fill();
      }
      var g = glyphs[p.group];
      if (g) {
        var s = (p.shape === 'diamond' ? 0.62 : 0.7) * r / 9;
        ctx.save();
        ctx.translate(x - 8 * s, y - 8 * s);
        ctx.scale(s, s);
        ctx.fillStyle = p.hollow ? col.muted : (p.group === 'drink' ? col.onYellow : col.onMark);
        ctx.fill(g, 'evenodd');
        ctx.restore();
      }
    }

    function drawMarkers() {
      var i, it;
      for (i = 0; i < items.length; i++) {
        it = items[i];
        it.key = it.p ? it.p.id : 'c' + i;
        if (it.members) {
          ctx.beginPath(); ctx.arc(it.x, it.y, it.r + 2, 0, 2 * PI);
          ctx.fillStyle = col.land; ctx.fill();
          ctx.beginPath(); ctx.arc(it.x, it.y, it.r + (hover === it.key ? 1.5 : 0), 0, 2 * PI);
          ctx.fillStyle = col.ink; ctx.fill();
          ctx.fillStyle = col.bg;
          ctx.font = '600 12px system-ui, -apple-system, "Segoe UI", Arial, sans-serif';
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(String(it.members.length), it.x, it.y + 0.5);
        } else {
          drawMarker(it);
        }
      }
      if (pin) {
        var W = worldPx(), px = pin.x * W + width / 2 - view.x * W, py = pin.y * W + height / 2 - view.y * W;
        ctx.beginPath(); ctx.arc(px, py, 7, 0, 2 * PI);
        ctx.fillStyle = col.land; ctx.fill();
        ctx.strokeStyle = col.link; ctx.lineWidth = 2.5; ctx.stroke();
        ctx.beginPath(); ctx.arc(px, py, 2.5, 0, 2 * PI);
        ctx.fillStyle = col.link; ctx.fill();
      }
    }

    function drawLabels(W, ox, oy, vb) {
      var z = view.z, boxes = [], i;
      items.forEach(function (it) { boxes.push([it.x - it.r - 3, it.y - it.r - 3, it.x + it.r + 3, it.y + it.r + 3]); });
      function free(b) {
        if (b[0] < 2 || b[1] < 2 || b[2] > width - 2 || b[3] > height - 2) return false;
        for (var k = 0; k < boxes.length; k++) {
          var o = boxes[k];
          if (b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]) return false;
        }
        return true;
      }
      function text(str, x, y, align, fill, weight) {
        ctx.textAlign = align;
        ctx.lineWidth = 3; ctx.strokeStyle = col.land; ctx.lineJoin = 'round';
        ctx.strokeText(str, x, y);
        ctx.fillStyle = fill;
        ctx.fillText(str, x, y);
      }
      ctx.textBaseline = 'middle';

      // Names of tours, once markers have room around them.
      if (z >= 7.2) {
        ctx.font = '600 ' + LABEL_FONT;
        items.forEach(function (it) {
          if (!it.p) return;
          var w = ctx.measureText(it.p.name).width, gap = it.r + 5;
          var right = [it.x + gap, it.y - 8, it.x + gap + w, it.y + 8];
          var left = [it.x - gap - w, it.y - 8, it.x - gap, it.y + 8];
          if (free(right)) { text(it.p.name, it.x + gap, it.y, 'left', col.ink); boxes.push(right); }
          else if (free(left)) { text(it.p.name, it.x - gap, it.y, 'right', col.ink); boxes.push(left); }
        });
      }

      // Countries.
      ctx.font = '600 ' + LABEL_FONT;
      if ('letterSpacing' in ctx) ctx.letterSpacing = '0.6px';
      for (i = 0; i < base.countries.length; i++) {
        var c = base.countries[i];
        if (c.lx == null || z < c.lz + 0.2 || z > c.lz + 5.2) continue;
        if (c.lx < vb.x0 || c.lx > vb.x1 || c.ly < vb.y0 || c.ly > vb.y1) continue;
        var name = c.name.toUpperCase(), x = c.lx * W + ox, y = c.ly * W + oy;
        var w = ctx.measureText(name).width;
        var b = [x - w / 2 - 3, y - 8, x + w / 2 + 3, y + 8];
        if (!free(b)) continue;
        text(name, x, y, 'center', col.label2);
        boxes.push(b);
      }
      if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';

      // Cities, biggest first (the list is sorted by rank).
      ctx.font = LABEL_FONT;
      for (i = 0; i < base.cities.length; i++) {
        var t = base.cities[i];
        if (CITY_ZOOM[t.rank] > z) break;
        if (t.x < vb.x0 || t.x > vb.x1 || t.y < vb.y0 || t.y > vb.y1) continue;
        var cx = t.x * W + ox, cy = t.y * W + oy, tw = ctx.measureText(t.name).width;
        var dot = [cx - 4, cy - 4, cx + 4, cy + 4];
        if (!free(dot)) continue;
        var r1 = [cx + 6, cy - 7, cx + 8 + tw, cy + 7], l1 = [cx - 8 - tw, cy - 7, cx - 6, cy + 7];
        var side = free(r1) ? 1 : free(l1) ? -1 : 0;
        if (!side) continue;
        ctx.beginPath(); ctx.arc(cx, cy, t.cap ? 2.4 : 1.9, 0, 2 * PI);
        ctx.fillStyle = col.label; ctx.fill();
        if (t.cap) { ctx.strokeStyle = col.land; ctx.lineWidth = 1; ctx.stroke(); }
        text(t.name, cx + side * 7, cy, side > 0 ? 'left' : 'right', col.label);
        boxes.push(dot, side > 0 ? r1 : l1);
      }
    }

    /* ----------------------------------------------------------- animation */

    function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

    function stepAnimations() {
      var now = performance.now();
      if (anim) {
        var t = clamp((now - anim.t0) / anim.ms, 0, 1), e = ease(t);
        view.x = anim.x0 + (anim.x1 - anim.x0) * e;
        view.y = anim.y0 + (anim.y1 - anim.y0) * e;
        view.z = anim.z0 + (anim.z1 - anim.z0) * e - anim.dip * Math.sin(PI * e);
        if (t >= 1) anim = null;
        constrain();
        if (opts.onMove && !anim) opts.onMove();
      } else if (wheelTarget) {
        var dz = wheelTarget.z - view.z;
        if (Math.abs(dz) < 0.004) { zoomAbout(wheelTarget.z, wheelTarget.px, wheelTarget.py); wheelTarget = null; }
        else zoomAbout(view.z + dz * 0.28, wheelTarget.px, wheelTarget.py);
        if (opts.onMove) opts.onMove();
      }
    }

    function zoomAbout(z, px, py) {
      z = clamp(z, minZ, MAX_Z);
      var W0 = worldPx();
      var wx = view.x + (px - width / 2) / W0, wy = view.y + (py - height / 2) / W0;
      view.z = z;
      var W1 = worldPx();
      view.x = wx - (px - width / 2) / W1;
      view.y = wy - (py - height / 2) / W1;
      constrain();
    }

    function animateTo(x, y, z, ms) {
      z = clamp(z, minZ, MAX_Z);
      wheelTarget = null;
      var W = 256 * Math.pow(2, Math.min(view.z, z));
      var dist = Math.sqrt(Math.pow((x - view.x) * W, 2) + Math.pow((y - view.y) * W, 2));
      var reduce = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduce || (dist < 2 && Math.abs(z - view.z) < 0.01)) {
        view.x = x; view.y = y; view.z = z; constrain(); moved();
        return;
      }
      // A long hop pulls back first so you can see where you are going.
      var dip = clamp(Math.log(1 + dist / 900) / Math.LN2 * 0.9, 0, 2.2);
      dip = Math.min(dip, Math.max(0, Math.min(view.z, z) - minZ));
      anim = {
        x0: view.x, y0: view.y, z0: view.z, x1: x, y1: y, z1: z, dip: dip,
        t0: performance.now(), ms: ms || clamp(350 + dist * 0.35, 350, 1100)
      };
      request();
    }

    /* ------------------------------------------------------------- pointers */

    function hit(px, py) {
      for (var i = items.length - 1; i >= 0; i--) {
        var it = items[i], dx = px - it.x, dy = py - it.y, r = it.r + 4;
        if (dx * dx + dy * dy <= r * r) return it;
      }
      return null;
    }

    function showTip(it) {
      if (!it) { tip.hidden = true; return; }
      tip.textContent = '';
      var b = document.createElement('b'), s = document.createElement('span');
      if (it.members) {
        b.textContent = it.members.length + ' tours';
        s.textContent = 'Click to zoom in';
      } else {
        b.textContent = it.p.name;
        s.textContent = it.p.sub || '';
      }
      tip.appendChild(b); tip.appendChild(s);
      tip.hidden = false;
      var tw = tip.offsetWidth, th = tip.offsetHeight;
      var x = clamp(it.x - tw / 2, 6, width - tw - 6);
      var y = it.y - it.r - th - 8;
      if (y < 6) y = it.y + it.r + 8;
      tip.style.left = x + 'px';
      tip.style.top = y + 'px';
    }

    var ptrs = {}, drag = null, pinch = null;

    function pos(e) {
      var r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }

    canvas.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      canvas.setPointerCapture(e.pointerId);
      var p = pos(e);
      ptrs[e.pointerId] = p;
      var ids = Object.keys(ptrs);
      anim = null; wheelTarget = null;
      if (ids.length === 1) {
        drag = { x: p.x, y: p.y, sx: p.x, sy: p.y, moved: false, t: performance.now() };
      } else if (ids.length === 2) {
        var a = ptrs[ids[0]], b = ptrs[ids[1]];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, z: view.z, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
        drag = null;
      }
      showTip(null);
    });

    canvas.addEventListener('pointermove', function (e) {
      var p = pos(e);
      if (ptrs[e.pointerId]) {
        ptrs[e.pointerId] = p;
        var ids = Object.keys(ptrs);
        if (pinch && ids.length >= 2) {
          var a = ptrs[ids[0]], b = ptrs[ids[1]];
          var d = Math.hypot(a.x - b.x, a.y - b.y) || 1, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
          var W = worldPx();
          view.x -= (mx - pinch.mx) / W; view.y -= (my - pinch.my) / W;
          pinch.mx = mx; pinch.my = my;
          zoomAbout(pinch.z + Math.log(d / pinch.d) / Math.LN2, mx, my);
          moved();
        } else if (drag) {
          if (!drag.moved && Math.hypot(p.x - drag.sx, p.y - drag.sy) > 4) drag.moved = true;
          if (drag.moved) {
            var W2 = worldPx();
            view.x -= (p.x - drag.x) / W2; view.y -= (p.y - drag.y) / W2;
            constrain();
            canvas.style.cursor = 'grabbing';
            moved();
          }
          drag.x = p.x; drag.y = p.y;
        }
        return;
      }
      if (e.pointerType !== 'mouse') return;
      var it = hit(p.x, p.y), key = it ? it.key : null;
      canvas.style.cursor = it ? 'pointer' : '';
      if (key !== hover) { hover = key; request(); }
      showTip(it);
    });

    function release(e) {
      var had = ptrs[e.pointerId];
      delete ptrs[e.pointerId];
      if (!had) return;
      var left = Object.keys(ptrs).length;
      if (pinch && left < 2) {
        pinch = null;
        if (left === 1) {
          var q = ptrs[Object.keys(ptrs)[0]];
          drag = { x: q.x, y: q.y, sx: q.x, sy: q.y, moved: true, t: 0 };
        }
        return;
      }
      if (drag && left === 0) {
        var wasClick = !drag.moved && e.type === 'pointerup';
        drag = null;
        canvas.style.cursor = '';
        if (wasClick) click(pos(e));
      }
    }
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('pointerleave', function () {
      if (hover) { hover = null; request(); }
      showTip(null);
    });

    function click(p) {
      var it = hit(p.x, p.y);
      if (!it) return;
      if (it.members) { api.fit(it.members, { maxZoom: MAX_Z, pad: 90 }); return; }
      if (opts.onSelect) opts.onSelect(it.p.id);
    }

    canvas.addEventListener('dblclick', function (e) {
      var p = pos(e);
      if (hit(p.x, p.y)) return;
      wheelTarget = { z: clamp(view.z + 1, minZ, MAX_Z), px: p.x, py: p.y };
      request();
    });

    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      var p = pos(e);
      var unit = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 300 : 1;
      var d = -e.deltaY * unit * (e.ctrlKey ? 0.012 : 0.0032);
      d = clamp(d, -1.2, 1.2);
      anim = null;
      var from = wheelTarget ? wheelTarget.z : view.z;
      wheelTarget = { z: clamp(from + d, minZ, MAX_Z), px: p.x, py: p.y };
      showTip(null);
      request();
    }, { passive: false });

    canvas.addEventListener('keydown', function (e) {
      var step = 80 / worldPx(), used = true;
      if (e.key === 'ArrowLeft') view.x -= step;
      else if (e.key === 'ArrowRight') view.x += step;
      else if (e.key === 'ArrowUp') view.y -= step;
      else if (e.key === 'ArrowDown') view.y += step;
      else if (e.key === '+' || e.key === '=') { api.zoomBy(1); return e.preventDefault(); }
      else if (e.key === '-' || e.key === '_') { api.zoomBy(-1); return e.preventDefault(); }
      else used = false;
      if (used) { e.preventDefault(); anim = null; constrain(); moved(); }
    });

    /* ------------------------------------------------------------------ API */

    var api = {
      setPoints: function (list) {
        points = list.map(function (p) {
          return {
            id: p.id, lon: p.lon, lat: p.lat, x: lonX(p.lon), y: latY(clamp(p.lat, LAT_S, LAT_N)),
            name: p.name, sub: p.sub, group: p.group, shape: p.shape || 'circle', hollow: !!p.hollow
          };
        });
        byId = {};
        points.forEach(function (p) { byId[p.id] = p; });
        pointsStamp++;
        request();
      },
      select: function (id) {
        selected = id && byId[id] ? id : null;
        request();
      },
      /* Bring a point into view. Leaves the zoom alone if it is already close enough. */
      reveal: function (lon, lat, minZoom) {
        var x = lonX(lon), y = latY(lat), W = worldPx();
        var px = (x - view.x) * W + width / 2, py = (y - view.y) * W + height / 2;
        var inside = px > 60 && py > 60 && px < width - 60 && py < height - 60;
        var z = Math.max(view.z, minZoom || 0);
        if (inside && z === view.z) return;
        animateTo(x, y, z);
      },
      flyTo: function (lon, lat, z) { animateTo(lonX(lon), latY(lat), z == null ? view.z : z); },
      fit: function (list, o) {
        o = o || {};
        if (!list || !list.length) return;
        var x0 = 1, y0 = 1, x1 = 0, y1 = 0;
        list.forEach(function (p) {
          var x = p.x != null ? p.x : lonX(p.lon), y = p.y != null ? p.y : latY(p.lat);
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        });
        var pad = o.pad == null ? 70 : o.pad;
        var zx = Math.log((width - pad * 2) / (256 * Math.max(x1 - x0, 1e-7))) / Math.LN2;
        var zy = Math.log((height - pad * 2) / (256 * Math.max(y1 - y0, 1e-7))) / Math.LN2;
        var z = Math.min(zx, zy, o.maxZoom == null ? 8 : o.maxZoom);
        animateTo((x0 + x1) / 2, (y0 + y1) / 2, z, o.instant ? 1 : 0);
      },
      zoomBy: function (d) {
        anim = null;
        var from = wheelTarget ? wheelTarget.z : view.z;
        wheelTarget = { z: clamp(from + d, minZ, MAX_Z), px: width / 2, py: height / 2 };
        request();
      },
      home: function () { animateTo(lonX(8), latY(28), minZ); },
      bounds: function () {
        var W = worldPx(), hx = width / 2 / W, hy = height / 2 / W;
        return { w: xLon(view.x - hx), e: xLon(view.x + hx), n: yLat(view.y - hy), s: yLat(view.y + hy) };
      },
      isWorld: function () { return view.z <= minZ + 0.05; },
      view: function () { return { lon: xLon(view.x), lat: yLat(view.y), z: view.z }; },
      setPin: function (lon, lat) {
        pin = lon == null ? null : { x: lonX(lon), y: latY(lat) };
        request();
      },
      refresh: function () { readColors(); request(); },
      resize: resize
    };

    readColors();
    if (root.ResizeObserver) new ResizeObserver(resize).observe(el);
    else root.addEventListener('resize', resize);
    resize();
    return api;
  };
})(typeof window !== 'undefined' ? window : globalThis);
