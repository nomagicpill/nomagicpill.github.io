#!/usr/bin/env python3
"""Build basemap.js (beside this file) from Natural Earth GeoJSON.

Run by hand, and only when the basemap itself needs to change: new borders,
more cities, a different level of detail. Adding tours never needs it.

It reads four Natural Earth layers, which are not kept in the repo (about
45 MB). Download them into a folder of their own from
https://github.com/nvkelso/natural-earth-vector/tree/master/geojson :

    ne_10m_admin_0_countries.geojson
    ne_10m_admin_1_states_provinces_lines.geojson
    ne_50m_lakes.geojson
    ne_10m_populated_places_simple.geojson

then, from the repo root:

    python3 knowledge/media/factorytours/build_basemap.py FOLDER knowledge/media/factorytours/basemap.js

Topology-preserving: country rings are cut into arcs at junctions, so a border
shared by two countries is simplified once and stays gap-free. The knobs are
the constants just below. Only the Python standard library is used.
"""
import json, math, os, sys

NE, OUT = sys.argv[1], sys.argv[2]
Q = 1000                    # quantisation: 1/1000 degree
TOL = 0.014                 # simplification tolerance, in equator degrees (Mercator space)
MIN_RING_KM2 = 10.0         # drop islands smaller than this (unless a country's largest)
MIN_LAKE_KM2 = 900.0


def load(name):
    with open(os.path.join(NE, name + '.geojson'), encoding='utf-8') as f:
        return json.load(f)


def merc(lat):
    lat = max(-85.0, min(85.0, lat))
    return math.degrees(math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)))


def qring(coords):
    """Quantise a closed ring; returns an open list of unique consecutive points."""
    out = []
    for x, y in coords:
        p = (round(x * Q), round(y * Q))
        if not out or out[-1] != p:
            out.append(p)
    if len(out) > 1 and out[0] == out[-1]:
        out.pop()
    return out


def qline(coords):
    out = []
    for x, y in coords:
        p = (round(x * Q), round(y * Q))
        if not out or out[-1] != p:
            out.append(p)
    return out


def area_km2(ring):
    if len(ring) < 3:
        return 0.0
    s = 0.0
    lat0 = sum(p[1] for p in ring) / len(ring) / Q
    k = math.cos(math.radians(lat0))
    n = len(ring)
    for i in range(n):
        x1, y1 = ring[i]
        x2, y2 = ring[(i + 1) % n]
        s += (x1 * k) * y2 - (x2 * k) * y1
    return abs(s) / 2 / (Q * Q) * 111.32 * 111.32


def dp(points, tol):
    """Douglas-Peucker on an open polyline, measured in Mercator space."""
    n = len(points)
    if n <= 2:
        return list(points)
    pm = [(p[0] / Q, merc(p[1] / Q)) for p in points]
    keep = [False] * n
    keep[0] = keep[-1] = True
    stack = [(0, n - 1)]
    t2 = tol * tol
    while stack:
        a, b = stack.pop()
        if b <= a + 1:
            continue
        ax, ay = pm[a]
        bx, by = pm[b]
        dx, dy = bx - ax, by - ay
        L2 = dx * dx + dy * dy
        best, bi = -1.0, -1
        for i in range(a + 1, b):
            px, py = pm[i]
            if L2 == 0:
                d2 = (px - ax) ** 2 + (py - ay) ** 2
            else:
                t = ((px - ax) * dx + (py - ay) * dy) / L2
                t = 0 if t < 0 else 1 if t > 1 else t
                d2 = (px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2
            if d2 > best:
                best, bi = d2, i
        if best > t2:
            keep[bi] = True
            stack.append((a, bi))
            stack.append((bi, b))
    return [p for p, k in zip(points, keep) if k]


def dp_ring(ring, tol):
    """Simplify a closed ring (open list). Anchors: first point and the one farthest from it."""
    n = len(ring)
    if n <= 4:
        return list(ring)
    x0, y0 = ring[0]
    far = max(range(n), key=lambda i: (ring[i][0] - x0) ** 2 + (ring[i][1] - y0) ** 2)
    a = dp(ring[:far + 1], tol)
    b = dp(ring[far:] + [ring[0]], tol)
    out = a[:-1] + b[:-1]
    return out


def enc_num(v):
    v = (v << 1) ^ (v >> 63)          # zigzag
    s = []
    while v >= 0x20:
        s.append(chr((0x20 | (v & 0x1f)) + 63))
        v >>= 5
    s.append(chr(v + 63))
    return ''.join(s)


def enc_line(points):
    out = []
    px = py = 0
    for x, y in points:
        out.append(enc_num(x - px))
        out.append(enc_num(y - py))
        px, py = x, y
    return ''.join(out)


# ---------------------------------------------------------------- countries
SKIP_A3 = {'ATA'}
countries = []      # dicts with name, code, label, rings (quantised)
for f in load('ne_10m_admin_0_countries')['features']:
    p = f['properties']
    if p['ADM0_A3'] in SKIP_A3:
        continue
    g = f['geometry']
    polys = [g['coordinates']] if g['type'] == 'Polygon' else g['coordinates']
    rings = []
    for poly in polys:
        for r in poly:
            q = qring(r)
            if len(q) >= 3:
                rings.append(q)
    if not rings:
        continue
    areas = [area_km2(r) for r in rings]
    big = max(areas)
    kept = [r for r, a in zip(rings, areas) if a >= MIN_RING_KM2 or a == big]
    code = p['ISO_A2_EH'] if p['ISO_A2_EH'] not in ('-99', None) else (p['ISO_A2'] if p['ISO_A2'] not in ('-99', None) else '')
    name = p['NAME_LONG'] if len(p['NAME_LONG']) <= 22 else p['NAME']
    countries.append({
        'n': name, 'c': code, 'x': p['LABEL_X'], 'y': p['LABEL_Y'],
        'z': p['MIN_LABEL'], 'rank': p['LABELRANK'], 'type': p['TYPE'],
        'rings': kept, 'area': sum(a for a in areas),
    })

# Junctions: a vertex whose neighbours differ between two visits.
seen = {}
junction = set()
for c in countries:
    for r in c['rings']:
        n = len(r)
        for i in range(n):
            p = r[i]
            a, b = r[i - 1], r[(i + 1) % n]
            key = (a, b) if a <= b else (b, a)
            old = seen.get(p)
            if old is None:
                seen[p] = key
            elif old != key:
                junction.add(p)
del seen

arc_index = {}      # canonical tuple -> id
arcs = []           # list of point lists (canonical direction)
arc_uses = []


def arc_ref(points, closed=False):
    """Return a signed reference to the (deduplicated) arc."""
    if closed:
        # Canonical form of a closed loop: start at its smallest point, fixed direction.
        i = min(range(len(points)), key=lambda k: points[k])
        pts = points[i:] + points[:i]
        nxt, prv = pts[1], pts[-1]
        if prv < nxt:
            pts = [pts[0]] + pts[:0:-1]
        key = ('c',) + tuple(pts)
        rev = False
        store = pts
    else:
        fwd = tuple(points)
        bwd = fwd[::-1]
        rev = bwd < fwd
        key = bwd if rev else fwd
        store = list(key)
    i = arc_index.get(key)
    if i is None:
        i = len(arcs)
        arc_index[key] = i
        arcs.append({'pts': store, 'closed': closed})
        arc_uses.append(0)
    arc_uses[i] += 1
    return ~i if rev else i


for c in countries:
    refs = []
    for r in c['rings']:
        n = len(r)
        js = [i for i in range(n) if r[i] in junction]
        if not js:
            refs.append([arc_ref(r, closed=True)])
            continue
        ring_refs = []
        for k in range(len(js)):
            a = js[k]
            b = js[(k + 1) % len(js)]
            if b > a:
                seg = r[a:b + 1]
            else:
                seg = r[a:] + r[:b + 1]
            if len(seg) >= 2:
                ring_refs.append(arc_ref(seg))
        refs.append(ring_refs)
    c['refs'] = refs

# Simplify every arc once.
for a in arcs:
    if a['closed']:
        s = dp_ring(a['pts'], TOL)
        if len(s) < 3:
            s = a['pts'][:3]
        a['s'] = s
    else:
        a['s'] = dp(a['pts'], TOL)

# Order: shared (border) arcs first, so the client knows which to stroke as borders.
order = sorted(range(len(arcs)), key=lambda i: (0 if arc_uses[i] >= 2 else 1, i))
remap = {old: new for new, old in enumerate(order)}
n_border = sum(1 for u in arc_uses if u >= 2)


def remap_ref(ref):
    return ~remap[~ref] if ref < 0 else remap[ref]


arc_strings = [enc_line(arcs[i]['s'] + ([arcs[i]['s'][0]] if arcs[i]['closed'] else [])) for i in order]
closed_flags = [arcs[i]['closed'] for i in order]
n_closed_start = None
# closed arcs are always single-use, so they sit in the coast block; record them per ring instead.

out_countries = []
for c in sorted(countries, key=lambda c: -c['area']):
    rings = []
    for rr in c['refs']:
        rings.append([remap_ref(x) for x in rr])
    label = c['n']
    show_label = c['type'] in ('Sovereign country', 'Country', 'Disputed', 'Dependency') and c['z'] is not None
    out_countries.append([
        label, c['c'],
        round(c['x'], 2) if show_label else None,
        round(c['y'], 2) if show_label else None,
        c['z'] if show_label else None,
        rings,
    ])

# ---------------------------------------------------------------- states / provinces
lines_major, lines_minor = [], []
MINOR = {'Mexico', 'China', 'India', 'Germany', 'Japan', 'France', 'Italy', 'Spain', 'Argentina', 'South Africa'}
for f in load('ne_10m_admin_1_states_provinces_lines')['features']:
    p = f['properties']
    g = f['geometry']
    if not g:
        continue
    if p['FEATURECLA'] not in ('Admin-1 boundary', 'Admin-1 region boundary'):
        continue
    mz = p['MIN_ZOOM']
    if mz is None:
        continue
    major = mz <= 3
    if not major:
        nm = p['ADM0_NAME']
        if nm not in MINOR:
            continue
        if nm in ('France', 'Italy', 'Spain') and p['FEATURECLA'] != 'Admin-1 region boundary':
            continue
    parts = [g['coordinates']] if g['type'] == 'LineString' else g['coordinates']
    for part in parts:
        q = dp(qline(part), TOL)
        if len(q) >= 2:
            (lines_major if major else lines_minor).append(enc_line(q))

# ---------------------------------------------------------------- lakes
lakes = []
for f in load('ne_50m_lakes')['features']:
    g = f['geometry']
    polys = [g['coordinates']] if g['type'] == 'Polygon' else g['coordinates']
    for poly in polys:
        outer = qring(poly[0])
        if area_km2(outer) < MIN_LAKE_KM2:
            continue
        s = dp_ring(outer, TOL)
        if len(s) >= 3:
            lakes.append(enc_line(s))

# ---------------------------------------------------------------- cities
cities = []
for f in load('ne_10m_populated_places_simple')['features']:
    p = f['properties']
    if p['featurecla'] in ('Scientific station', 'Meteorological Station', 'Historic place'):
        continue
    sr = p['scalerank']
    pop = p['pop_max'] or 0
    if sr > 8:
        continue
    if sr == 8 and pop < 250000:
        continue
    if sr == 7 and pop < 80000 and not p['adm0cap']:
        continue
    if p['latitude'] < -60:
        continue
    cities.append([
        p['name'], p['iso_a2'] if p['iso_a2'] != '-99' else '',
        round(p['longitude'], 3), round(p['latitude'], 3),
        sr, 1 if p['adm0cap'] else 0,
    ])
cities.sort(key=lambda c: (c[4], c[0]))

data = {
    'q': Q,
    'arcs': ' '.join(arc_strings),
    'borders': n_border,
    'countries': out_countries,
    'states': [' '.join(lines_major), ' '.join(lines_minor)],
    'lakes': ' '.join(lakes),
    'cities': cities,
}

header = """/* Basemap for the factory tours map: country outlines, state and province
   lines, large lakes and city labels, from Natural Earth (public domain,
   naturalearthdata.com; 1:10m countries, lines and places, 1:50m lakes).
   Generated once and committed; nothing here is edited by hand.

   Coordinates are longitude/latitude in 1/1000 degree, delta-encoded with the
   "encoded polyline" scheme (zigzag, 5 bits per character, offset 63).
   `arcs` holds every coast and border segment once, space-separated; the first
   `borders` of them are shared by two countries. `states` is two sets of
   lines (shown from far out, shown closer in); `cities` are
   [name, ISO code, lon, lat, rank (0 = largest), is capital]. A country is
   [name, ISO code, label lon, label lat, label min zoom, rings], and each ring
   is a list of arc numbers, where ~n means arc n walked backwards. */
(function (root) {
  var FT = root.FactoryTours = root.FactoryTours || {};
  FT.basemap = """

os.makedirs(os.path.dirname(OUT), exist_ok=True)
with open(OUT, 'w', encoding='utf-8') as f:
    f.write(header)
    f.write(json.dumps(data, ensure_ascii=False, separators=(',', ':')))
    f.write(';\n})(typeof window !== "undefined" ? window : globalThis);\n')

nv = sum(len(arcs[i]['s']) for i in range(len(arcs)))
print('countries', len(out_countries), 'arcs', len(arcs), 'borders', n_border,
      'vertices before', sum(len(a['pts']) for a in arcs), 'after', nv)
print('state lines', len(lines_major), len(lines_minor), 'lakes', len(lakes), 'cities', len(cities))
print('arcs chars', len(data['arcs']), 'states', sum(len(s) for s in data['states']), 'lakes', len(data['lakes']))
print('file bytes', os.path.getsize(OUT))
