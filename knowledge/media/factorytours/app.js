/* Factory tours: the page.

   The database is the page itself: every tour is an <article class="ft"> in
   knowledge/factorytours.html (its "HOW TO ADD A TOUR" comment has the
   format). This script reads those articles, hands their coordinates to the
   map (map.js), and builds the search, filters, list and detail pane.

   What a visitor does stays in their browser: filters go in the address bar
   so a view can be shared, "want to go / been" marks go in localStorage, and
   a position from "use my location" is kept in memory only (never in the
   address bar, never sent anywhere). Nothing is loaded from another site
   until someone presses play on a video. */
(function () {
  'use strict';
  var FT = window.FactoryTours = window.FactoryTours || {};
  var root = document.documentElement;
  if (!root.classList.contains('ft-on') || !FT.createMap || !FT.basemap) return;

  var ISSUES = 'https://github.com/nomagicpill/nomagicpill.github.io/issues/new';
  var NEARBY_KM = 150;

  /* ---------------------------------------------------------------- taxonomy */

  function gear() {
    var d = '', n = 8, R = 6.7, r = 5, i;
    function pt(rad, deg) {
      var a = deg * Math.PI / 180;
      return (8 + rad * Math.cos(a)).toFixed(2) + ' ' + (8 + rad * Math.sin(a)).toFixed(2);
    }
    for (i = 0; i < n; i++) {
      var a = i * 360 / n;
      d += (i ? 'L' : 'M') + pt(r, a - 13) + 'L' + pt(R, a - 8.5) + 'L' + pt(R, a + 8.5) + 'L' + pt(r, a + 13);
    }
    return d + 'ZM5.9 8a2.1 2.1 0 1 0 4.2 0a2.1 2.1 0 1 0-4.2 0Z';
  }

  // Pictograms are drawn on a 16 x 16 grid and filled with the even-odd rule.
  var GROUPS = [
    { key: 'vehicles', label: 'Cars & vehicles', short: 'Vehicles', glyph: 'M1 10.5V8.6Q1 7.8 1.8 7.6L3.2 7.2 4.6 4.9Q5 4.2 5.8 4.2H9.4Q10.2 4.2 10.7 4.8L12.6 7.1 14.2 7.5Q15 7.7 15 8.5V10.5Q15 11 14.5 11H13.9A2 2 0 0 0 9.9 11H6.3A2 2 0 0 0 2.3 11H1.5Q1 11 1 10.5ZM5.3 7 6.2 5.4H9.1L10.4 7ZM2.95 11a1.35 1.35 0 1 0 2.7 0a1.35 1.35 0 1 0-2.7 0ZM10.55 11a1.35 1.35 0 1 0 2.7 0a1.35 1.35 0 1 0-2.7 0Z' },
    { key: 'aerospace', label: 'Aircraft, ships & trains', short: 'Aircraft & ships', glyph: 'M8 1Q8.9 1 8.9 2.6V5.9L14.5 9.4V10.9L8.9 9.2V12.4L10.6 13.7V14.8L8 14.1 5.4 14.8V13.7L7.1 12.4V9.2L1.5 10.9V9.4L7.1 5.9V2.6Q7.1 1 8 1Z' },
    { key: 'metal', label: 'Steel, machines & tools', short: 'Metal & machines', glyph: gear() },
    { key: 'electronics', label: 'Electronics', short: 'Electronics', glyph: 'M4.5 3.5H11.5Q12.5 3.5 12.5 4.5V11.5Q12.5 12.5 11.5 12.5H4.5Q3.5 12.5 3.5 11.5V4.5Q3.5 3.5 4.5 3.5ZM6 6V10H10V6ZM5 1.5h1.2v2H5ZM7.4 1.5h1.2v2H7.4ZM9.8 1.5H11v2H9.8ZM5 12.5h1.2v2H5ZM7.4 12.5h1.2v2H7.4ZM9.8 12.5H11v2H9.8ZM1.5 5h2v1.2h-2ZM1.5 7.4h2v1.2h-2ZM1.5 9.8h2V11h-2ZM12.5 5h2v1.2h-2ZM12.5 7.4h2v1.2h-2ZM12.5 9.8h2V11h-2Z' },
    { key: 'food', label: 'Food & sweets', short: 'Food', glyph: 'M5.3 8a2.7 2.7 0 1 0 5.4 0a2.7 2.7 0 1 0-5.4 0ZM5.1 8 1.5 5.2V10.8ZM10.9 8 14.5 5.2V10.8Z' },
    { key: 'drink', label: 'Beer, spirits & drinks', short: 'Drinks', glyph: 'M6.8 1.5H9.2V4.2Q9.2 5 9.9 5.6 11 6.5 11 8V13.3Q11 14.5 9.8 14.5H6.2Q5 14.5 5 13.3V8Q5 6.5 6.1 5.6 6.8 5 6.8 4.2Z' },
    { key: 'textile', label: 'Clothing & textiles', short: 'Textiles', glyph: 'M5.6 2.5Q8 4.3 10.4 2.5L14.5 4.6 13.2 7.6 11.6 6.9V13.5H4.4V6.9L2.8 7.6 1.5 4.6Z' },
    { key: 'goods', label: 'Glass, ceramics & crafted goods', short: 'Crafted goods', glyph: 'M6 1.8H10V3Q10 3.8 10.8 4.8 12.5 6.8 12.5 9 12.5 12 10.4 13.2V14.2H5.6V13.2Q3.5 12 3.5 9 3.5 6.8 5.2 4.8 6 3.8 6 3Z' },
    { key: 'other', label: 'Money, paper & other', short: 'Other', glyph: 'M2.6 8a1.4 1.4 0 1 0 2.8 0a1.4 1.4 0 1 0-2.8 0ZM6.6 8a1.4 1.4 0 1 0 2.8 0a1.4 1.4 0 1 0-2.8 0ZM10.6 8a1.4 1.4 0 1 0 2.8 0a1.4 1.4 0 1 0-2.8 0Z' }
  ];
  var GROUP = {};
  GROUPS.forEach(function (g) { g.color = '--ft-c-' + g.key; GROUP[g.key] = g; });

  var KINDS = [
    { key: 'factory', label: 'Working factory', shape: 'circle', tag: '' },
    { key: 'museum', label: 'Museum or visitor centre', shape: 'square', tag: 'Museum' },
    { key: 'heritage', label: 'Preserved former plant', shape: 'diamond', tag: 'Former plant' }
  ];
  var KIND = {};
  KINDS.forEach(function (k) { KIND[k.key] = k; });

  var BOOKING = { walkin: 'No booking needed', reserve: 'Book ahead', limited: 'Hard to get' };
  var MEDIA = { video: 'Video', virtual: 'Virtual tour', photos: 'Photos', article: 'Write-up', reference: 'Background' };
  var MEDIA_ORDER = ['post', 'video', 'virtual', 'photos', 'article', 'reference'];
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  /* ------------------------------------------------------------------ helpers */

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function fold(s) {
    s = String(s || '').toLowerCase();
    return s.normalize ? s.normalize('NFD').replace(/[̀-ͯ]/g, '') : s;
  }
  function km(a, b) {
    var R = 6371, p = Math.PI / 180;
    var dLat = (b.lat - a.lat) * p, dLon = (b.lon - a.lon) * p;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(a.lat * p) * Math.cos(b.lat * p) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  var MILES = /-(US|GB|LR|MM)\b/i.test(navigator.language || '');
  function dist(d) {
    if (MILES) d = d / 1.609344;
    if (d < 1) return 'under 1' + (MILES ? ' mi' : ' km');
    var n = d < 10 ? Math.round(d * 10) / 10 : Math.round(d);
    return n.toLocaleString() + (MILES ? ' mi' : ' km');
  }
  function langName(code) {
    try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(code); } catch (e) { return code; }
  }

  function markSvg(t, size) {
    var hollow = t.status !== 'open', shape = (KIND[t.kind] || KINDS[0]).shape;
    var fill = hollow ? 'none' : 'var(--ft-c-' + t.industry + ')';
    var stroke = hollow ? ' stroke="var(--ft-muted)" stroke-width="1.8" stroke-dasharray="3 2.2"' : '';
    var body = shape === 'square' ? '<rect x="3" y="3" width="18" height="18" rx="3.5" fill="' + fill + '"' + stroke + '/>'
      : shape === 'diamond' ? '<path d="M12 .8 23.2 12 12 23.2 .8 12Z" fill="' + fill + '"' + stroke + '/>'
      : '<circle cx="12" cy="12" r="10" fill="' + fill + '"' + stroke + '/>';
    var ink = hollow ? 'var(--ft-muted)' : (t.industry === 'drink' ? 'var(--ft-on-yellow)' : 'var(--ft-on-mark)');
    var s = shape === 'diamond' ? 0.66 : 0.78, o = (12 - 8 * s).toFixed(2);
    var g = GROUP[t.industry] ? '<path transform="translate(' + o + ' ' + o + ') scale(' + s + ')" fill="' + ink + '" fill-rule="evenodd" d="' + GROUP[t.industry].glyph + '"/>' : '';
    var span = el('span', 'ft-mark');
    span.innerHTML = '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" aria-hidden="true">' + body + g + '</svg>';
    return span;
  }

  /* --------------------------------------------------------------- the tours */

  function fact(a, key) {
    var n = a.querySelector('[data-f="' + key + '"]');
    if (!n) return '';
    var c = n.cloneNode(true), b = c.querySelector('b');
    if (b) c.removeChild(b);
    return c.textContent.trim();
  }
  function text(a, sel) { var n = a.querySelector(sel); return n ? n.textContent.trim() : ''; }

  var tours = [].map.call(document.querySelectorAll('#ft-data article.ft'), function (a) {
    var d = a.dataset, links = [].map.call(a.querySelectorAll('.ft-links li'), function (li) {
      var link = li.querySelector('a'), by = li.querySelector('i');
      return link ? {
        type: li.dataset.type || 'article', url: link.href, title: link.textContent.trim(),
        by: by ? by.textContent.trim() : '', lang: li.getAttribute('lang') || ''
      } : null;
    }).filter(Boolean);
    var t = {
      id: a.id, name: text(a, 'h3'), company: text(a, '.ft-company'),
      city: text(a, '.ft-city'), region: text(a, '.ft-region'), country: text(a, '.ft-country'),
      cc: d.cc || '', lat: parseFloat(d.lat), lon: parseFloat(d.lon), approx: d.pin === 'approx',
      industry: GROUP[d.industry] ? d.industry : 'other', kind: KIND[d.kind] ? d.kind : 'factory',
      status: d.status || 'open', free: d.free === 'yes', booking: d.booking || 'unknown',
      minutes: d.minutes ? parseInt(d.minutes, 10) : null,
      minage: d.minage === '' || d.minage == null ? null : parseInt(d.minage, 10),
      checked: d.checked || '', see: text(a, '.ft-see'),
      makes: fact(a, 'makes'), price: fact(a, 'price'), when: fact(a, 'when'),
      bookingNote: fact(a, 'booking'), languages: fact(a, 'languages'), notes: fact(a, 'notes'),
      address: fact(a, 'address'), statusNote: fact(a, 'status'),
      official: null, media: []
    };
    links.forEach(function (l) { if (l.type === 'official' && !t.official) t.official = l; else t.media.push(l); });
    t.place = [t.city, t.country].filter(Boolean).join(', ');
    t.hay = fold([t.name, t.company, t.makes, t.city, t.region, t.country,
      GROUP[t.industry].label, KIND[t.kind].label, t.see].join(' '));
    return t;
  }).filter(function (t) { return t.id && isFinite(t.lat) && isFinite(t.lon); });
  var byId = {};
  tours.forEach(function (t) { byId[t.id] = t; });
  FT.tours = tours;

  /* ----------------------------------------------- marks (want to go / been) */

  var marks = {};
  try { marks = JSON.parse(localStorage.getItem('factorytours.marks') || '{}') || {}; } catch (e) {}
  function setMark(id, value) {
    if (marks[id] === value) delete marks[id]; else marks[id] = value;
    try { localStorage.setItem('factorytours.marks', JSON.stringify(marks)); } catch (e) {}
  }

  /* -------------------------------------------------------------------- state */

  var state = {
    q: '', groups: {}, kinds: {}, open: false, free: false, walkin: false, ages: false,
    cc: '', mine: '', sort: 'country', near: null
  };

  function readUrl() {
    var p = new URLSearchParams(location.search);
    function set(list, target, valid) {
      (list || '').split(',').forEach(function (k) { if (valid[k]) target[k] = true; });
    }
    state.q = p.get('q') || '';
    set(p.get('i'), state.groups, GROUP);
    set(p.get('k'), state.kinds, KIND);
    state.open = p.get('open') === '1';
    state.free = p.get('free') === '1';
    state.walkin = p.get('walkin') === '1';
    state.ages = p.get('ages') === '1';
    state.cc = p.get('c') || '';
    state.mine = /^(want|been)$/.test(p.get('my') || '') ? p.get('my') : '';
    if (/^(country|name|near)$/.test(p.get('sort') || '')) state.sort = p.get('sort');
    var near = p.get('near');
    if (near) { var pl = findPlace(near); if (pl) state.near = pl; }
    if (state.sort === 'near' && !state.near) state.sort = 'country';
  }

  function writeUrl() {
    var p = new URLSearchParams();
    if (state.q) p.set('q', state.q);
    var g = Object.keys(state.groups), k = Object.keys(state.kinds);
    if (g.length) p.set('i', g.join(','));
    if (k.length) p.set('k', k.join(','));
    if (state.open) p.set('open', '1');
    if (state.free) p.set('free', '1');
    if (state.walkin) p.set('walkin', '1');
    if (state.ages) p.set('ages', '1');
    if (state.cc) p.set('c', state.cc);
    if (state.mine) p.set('my', state.mine);
    if (state.sort !== 'country' && !(state.sort === 'near' && state.near && state.near.device)) p.set('sort', state.sort);
    if (state.near && !state.near.device) p.set('near', state.near.label);
    var s = p.toString();
    try { history.replaceState(history.state, '', location.pathname + (s ? '?' + s : '') + location.hash); } catch (e) {}
  }

  function activeCount() {
    return Object.keys(state.groups).length + Object.keys(state.kinds).length +
      (state.open ? 1 : 0) + (state.free ? 1 : 0) + (state.walkin ? 1 : 0) + (state.ages ? 1 : 0) +
      (state.cc ? 1 : 0) + (state.mine ? 1 : 0);
  }

  function matches(t) {
    var g = Object.keys(state.groups), k = Object.keys(state.kinds);
    if (g.length && !state.groups[t.industry]) return false;
    if (k.length && !state.kinds[t.kind]) return false;
    if (state.open && t.status !== 'open') return false;
    if (state.free && !t.free) return false;
    if (state.walkin && t.booking !== 'walkin') return false;
    if (state.ages && t.minage !== 0) return false;
    if (state.cc && t.cc !== state.cc) return false;
    if (state.mine && marks[t.id] !== state.mine) return false;
    if (state.q) {
      var terms = fold(state.q).split(/\s+/).filter(Boolean);
      for (var i = 0; i < terms.length; i++) if (t.hay.indexOf(terms[i]) < 0) return false;
    }
    return true;
  }

  /* ------------------------------------------------------------------- places */

  var countryName = {};
  FT.basemap.countries.forEach(function (c) { if (c[1]) countryName[c[1]] = c[0]; });
  tours.forEach(function (t) { if (t.cc && t.country) countryName[t.cc] = t.country; });

  var places = [], placeIndex = {};
  function addPlace(name, cc, lon, lat) {
    var label = name + (countryName[cc] ? ', ' + countryName[cc] : '');
    var key = fold(label);
    if (placeIndex[key]) return;
    placeIndex[key] = { label: label, lon: lon, lat: lat };
    places.push(placeIndex[key]);
  }
  tours.forEach(function (t) { if (t.city) addPlace(t.city, t.cc, t.lon, t.lat); });
  FT.cities().forEach(function (c) { if (c.rank <= 6) addPlace(c.name, c.code, c.lon, c.lat); });

  function findPlace(textValue) {
    var key = fold(textValue).trim();
    if (!key) return null;
    if (placeIndex[key]) return placeIndex[key];
    for (var i = 0; i < places.length; i++) if (fold(places[i].label).indexOf(key) === 0) return places[i];
    return null;
  }

  /* ---------------------------------------------------------------------- map */

  var mapGroups = {};
  GROUPS.forEach(function (g) { mapGroups[g.key] = { color: g.color, glyph: g.glyph }; });

  var moveTimer = 0;
  var map = FT.createMap($('ft-map'), {
    groups: mapGroups,
    onSelect: function (id) { location.hash = id; },
    onMove: function () {
      clearTimeout(moveTimer);
      moveTimer = setTimeout(function () { if (route().view === 'browse') renderList(); }, 140);
    }
  });
  FT.map = map;

  $('ft-zin').addEventListener('click', function () { map.zoomBy(1); });
  $('ft-zout').addEventListener('click', function () { map.zoomBy(-1); });
  $('ft-zhome').addEventListener('click', function () { map.home(); });

  (function key() {
    var k = $('ft-key');
    [['factory', 'open', 'Working factory'], ['museum', 'open', 'Museum'], ['heritage', 'open', 'Former plant'],
      ['factory', 'suspended', 'Paused or closed']].forEach(function (row) {
      var s = el('span');
      s.appendChild(markSvg({ kind: row[0], status: row[1], industry: 'other' }, 13));
      s.appendChild(document.createTextNode(row[2]));
      k.appendChild(s);
    });
  })();

  var themeWatch = new MutationObserver(function () { map.refresh(); });
  themeWatch.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  if (window.matchMedia) {
    var mq = window.matchMedia('(prefers-color-scheme: dark)');
    if (mq.addEventListener) mq.addEventListener('change', function () { map.refresh(); });
  }

  /* ----------------------------------------------------------------- controls */

  function chip(label, pressed, onClick, icon) {
    var b = el('button', 'ft-chip' + (icon ? '' : ' plain'));
    b.type = 'button';
    b.setAttribute('aria-pressed', pressed ? 'true' : 'false');
    if (icon) b.appendChild(icon);
    b.appendChild(document.createTextNode(label));
    b.addEventListener('click', function () {
      var on = b.getAttribute('aria-pressed') !== 'true';
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      onClick(on);
      changed();
    });
    return b;
  }

  function buildControls() {
    var groups = $('ft-groups'), kinds = $('ft-kinds'), flags = $('ft-flags');
    groups.textContent = ''; kinds.textContent = ''; flags.textContent = '';
    GROUPS.forEach(function (g) {
      if (!tours.some(function (t) { return t.industry === g.key; })) return;
      groups.appendChild(chip(g.short, state.groups[g.key], function (on) {
        if (on) state.groups[g.key] = true; else delete state.groups[g.key];
      }, markSvg({ kind: 'factory', status: 'open', industry: g.key }, 18)));
    });
    KINDS.forEach(function (k) {
      kinds.appendChild(chip(k.label, state.kinds[k.key], function (on) {
        if (on) state.kinds[k.key] = true; else delete state.kinds[k.key];
      }, markSvg({ kind: k.key, status: 'open', industry: 'other' }, 16)));
    });
    [['open', 'Running now'], ['free', 'Free'], ['walkin', 'No booking needed'], ['ages', 'All ages welcome']].forEach(function (f) {
      flags.appendChild(chip(f[1], state[f[0]], function (on) { state[f[0]] = on; }));
    });
    [['want', '★ Want to go'], ['been', '✓ Been']].forEach(function (f) {
      var b = chip(f[1], state.mine === f[0], function (on) {
        state.mine = on ? f[0] : '';
        [].forEach.call(flags.querySelectorAll('[data-mine]'), function (o) {
          if (o !== b) o.setAttribute('aria-pressed', 'false');
        });
      });
      b.dataset.mine = f[0];
      flags.appendChild(b);
    });

    var sel = $('ft-country'), counts = {};
    tours.forEach(function (t) { counts[t.cc] = (counts[t.cc] || 0) + 1; });
    while (sel.options.length > 1) sel.remove(1);
    Object.keys(counts).sort(function (a, b) { return (countryName[a] || a).localeCompare(countryName[b] || b); })
      .forEach(function (cc) {
        var o = el('option', '', (countryName[cc] || cc) + ' (' + counts[cc] + ')');
        o.value = cc;
        sel.appendChild(o);
      });
    sel.value = state.cc;
    $('ft-q').value = state.q;
    $('ft-sort').value = state.sort;
    $('ft-near').value = state.near ? state.near.label : '';

    var dl = $('ft-places');
    places.forEach(function (p) { var o = el('option'); o.value = p.label; dl.appendChild(o); });
  }

  var qTimer = 0;
  $('ft-q').addEventListener('input', function () {
    clearTimeout(qTimer);
    var v = this.value;
    qTimer = setTimeout(function () { state.q = v.trim(); changed(); }, 120);
  });
  $('ft-country').addEventListener('change', function () {
    state.cc = this.value;
    changed();
    if (state.cc) map.fit(tours.filter(function (t) { return t.cc === state.cc; }), { maxZoom: 7 });
  });
  $('ft-sort').addEventListener('change', function () {
    if (this.value === 'near' && !state.near) {
      this.value = state.sort;
      nearNote('Pick a city, or press ⌖ to use your location, and the list will sort by distance from it.');
      $('ft-near').focus();
      return;
    }
    state.sort = this.value;
    changed();
  });

  function nearNote(msg) {
    var n = $('ft-near-note');
    n.textContent = msg || '';
    n.hidden = !msg;
  }
  function setNear(place) {
    state.near = place;
    if (place) {
      state.sort = 'near';
      map.setPin(place.lon, place.lat);
      map.flyTo(place.lon, place.lat, 6.3);
      nearNote('');
    } else {
      if (state.sort === 'near') state.sort = 'country';
      map.setPin(null);
    }
    $('ft-sort').value = state.sort;
    changed();
  }
  $('ft-near').addEventListener('change', function () {
    var v = this.value.trim();
    if (!v) { setNear(null); nearNote(''); return; }
    var p = findPlace(v);
    if (!p) { nearNote('No city by that name on this map. Try a larger city nearby.'); return; }
    this.value = p.label;
    setNear(p);
  });
  $('ft-locate').addEventListener('click', function () {
    if (!navigator.geolocation) { nearNote('This browser cannot share a location.'); return; }
    nearNote('Finding you…');
    navigator.geolocation.getCurrentPosition(function (pos) {
      $('ft-near').value = 'My location';
      setNear({ label: 'My location', lon: pos.coords.longitude, lat: pos.coords.latitude, device: true });
    }, function () {
      nearNote('Could not get your location. Type a city instead.');
    }, { maximumAge: 600000, timeout: 10000 });
  });

  var filtersBtn = $('ft-filters-btn');
  function showFilters(on) {
    $('ft-filters').hidden = !on;
    filtersBtn.setAttribute('aria-expanded', on ? 'true' : 'false');
  }
  filtersBtn.addEventListener('click', function () { showFilters($('ft-filters').hidden); });

  function clearFilters() {
    state.q = ''; state.groups = {}; state.kinds = {};
    state.open = state.free = state.walkin = state.ages = false;
    state.cc = ''; state.mine = '';
    buildControls();
    changed();
  }

  /* --------------------------------------------------------------------- list */

  var matched = [];

  function changed() {
    matched = tours.filter(matches);
    map.setPoints(matched.map(function (t) {
      return {
        id: t.id, lon: t.lon, lat: t.lat, name: t.name,
        sub: t.place + ' · ' + GROUP[t.industry].label,
        group: t.industry, shape: KIND[t.kind].shape, hollow: t.status !== 'open'
      };
    }));
    var n = activeCount();
    filtersBtn.textContent = n ? 'Filters · ' + n : 'Filters';
    writeUrl();
    renderList();
  }

  function tag(label, cls) { return el('span', 'ft-tag' + (cls ? ' ' + cls : ''), label); }

  function statusTag(t) {
    if (t.status === 'suspended') return tag('Tours paused', 'warn');
    if (t.status === 'closed') return tag('Closed', 'critical');
    return null;
  }

  function card(t) {
    var li = el('li'), a = el('a', 'ft-card');
    a.href = '#' + t.id;
    a.appendChild(markSvg(t, 24));
    a.appendChild(el('b', '', t.name));
    var side = '';
    if (state.near) side = dist(km(state.near, t));
    else if (marks[t.id]) side = marks[t.id] === 'want' ? '★' : '✓';
    a.appendChild(el('span', 'ft-side-note', side));
    var where = state.sort === 'country' ? [t.city, t.region].filter(Boolean).join(', ') : t.place;
    var showCo = t.company && fold(t.name).indexOf(fold(t.company)) < 0;
    a.appendChild(el('span', 'ft-sub', (showCo ? t.company + ' · ' : '') + where));
    var tags = el('span', 'ft-tags'), st = statusTag(t);
    if (st) tags.appendChild(st);
    if (KIND[t.kind].tag) tags.appendChild(tag(KIND[t.kind].tag));
    if (t.makes) tags.appendChild(tag(t.makes.length > 34 ? t.makes.slice(0, 32).replace(/[\s,;]+\S*$/, '') + '…' : t.makes));
    if (t.status === 'open') {
      if (t.free) tags.appendChild(tag('Free', 'good'));
      if (t.booking === 'walkin') tags.appendChild(tag('No booking'));
      if (t.booking === 'limited') tags.appendChild(tag('Hard to get'));
    }
    a.appendChild(tags);
    a.addEventListener('mouseenter', function () { map.select(t.id); });
    a.addEventListener('mouseleave', function () { map.select(route().id || null); });
    li.appendChild(a);
    return li;
  }

  function renderList() {
    var list = $('ft-list'), b = map.bounds(), world = map.isWorld() || !!state.near;
    var shown = world ? matched.slice() : matched.filter(function (t) {
      return t.lat <= b.n && t.lat >= b.s && t.lon >= b.w && t.lon <= b.e;
    });
    var cmpName = function (x, y) { return x.name.localeCompare(y.name); };
    if (state.sort === 'near' && state.near) {
      shown.forEach(function (t) { t._d = km(state.near, t); });
      shown.sort(function (x, y) { return x._d - y._d; });
    } else if (state.sort === 'name') {
      shown.sort(cmpName);
    } else {
      shown.sort(function (x, y) { return x.country.localeCompare(y.country) || cmpName(x, y); });
    }

    var frag = document.createDocumentFragment(), last = null;
    shown.forEach(function (t) {
      if (state.sort === 'country' && t.country !== last) {
        last = t.country;
        frag.appendChild(el('li', 'ft-group', t.country));
      }
      frag.appendChild(card(t));
    });

    var outside = matched.length - shown.length;
    if (!shown.length || outside) {
      var li = el('li', 'ft-empty');
      if (!matched.length) {
        li.appendChild(el('p', '', tours.length ? 'No tours match that.' : 'No tours have been added yet.'));
      } else if (!shown.length) {
        li.appendChild(el('p', '', 'No matching tours in this part of the map.'));
      }
      if (outside) {
        var more = el('button', 'ft-linkbtn', (shown.length ? outside + ' more outside this view. ' : '') +
          'Show all ' + matched.length + ' on the map');
        more.type = 'button';
        more.addEventListener('click', function () { map.fit(matched, { maxZoom: 7 }); });
        li.appendChild(more);
      }
      if (!matched.length && (activeCount() || state.q)) {
        var clr = el('button', 'ft-linkbtn', 'Clear search and filters');
        clr.type = 'button';
        clr.addEventListener('click', clearFilters);
        li.appendChild(clr);
      }
      frag.appendChild(li);
    }
    list.textContent = '';
    list.appendChild(frag);

    var count = $('ft-count');
    count.textContent = '';
    count.appendChild(el('b', '', String(shown.length)));
    var filtered = matched.length !== tours.length;
    var txt = shown.length === 1 ? ' tour' : ' tours';
    if (outside) txt += ' in view, of ' + matched.length + (filtered ? ' matching' : '');
    else if (filtered) txt += ' of ' + tours.length;
    count.appendChild(document.createTextNode(txt));
  }

  /* ------------------------------------------------------------------- detail */

  function row(dl, label, value) {
    if (!value) return;
    dl.appendChild(el('dt', '', label));
    dl.appendChild(el('dd', '', value));
  }

  function videoEmbed(url) {
    var m = /(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/.exec(url);
    if (m) return { src: 'https://www.youtube-nocookie.com/embed/' + m[1] + '?autoplay=1&rel=0', site: 'YouTube' };
    m = /vimeo\.com\/(?:video\/)?(\d+)/.exec(url);
    if (m) return { src: 'https://player.vimeo.com/video/' + m[1] + '?autoplay=1', site: 'Vimeo' };
    return null;
  }

  function mediaItem(m) {
    var li = el('li');
    if (m.lang) li.lang = m.lang;
    li.appendChild(el('span', 'ft-kind', m.type === 'post' ? 'On this site' : (MEDIA[m.type] || 'Link')));
    var body = el('div'), a = el('a', '', m.title);
    a.href = m.url;
    if (m.type !== 'post') { a.target = '_blank'; a.rel = 'noopener'; }
    body.appendChild(a);
    var by = [m.by, m.lang && m.lang !== 'en' ? 'in ' + langName(m.lang) : ''].filter(Boolean).join(' · ');
    if (by) { body.appendChild(el('br')); body.appendChild(el('span', 'ft-by', by)); }
    var emb = m.type === 'video' ? videoEmbed(m.url) : null;
    if (emb) {
      var play = el('button', 'ft-btn ft-play', '▶ Play here');
      play.type = 'button';
      play.title = 'Loads the player from ' + emb.site + '. Nothing is fetched from ' + emb.site + ' until you press this.';
      play.addEventListener('click', function () {
        var frame = el('div', 'ft-frame'), f = document.createElement('iframe');
        f.src = emb.src;
        f.title = m.title;
        f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
        f.allowFullscreen = true;
        f.referrerPolicy = 'strict-origin-when-cross-origin';
        frame.appendChild(f);
        li.appendChild(frame);
        play.remove();
      });
      body.appendChild(el('br'));
      body.appendChild(play);
    }
    li.appendChild(body);
    return li;
  }

  function issueUrl(title, body) {
    return ISSUES + '?title=' + encodeURIComponent(title) + '&body=' + encodeURIComponent(body);
  }

  function renderDetail(t) {
    var pane = $('ft-detail');
    pane.textContent = '';

    var back = el('button', 'ft-btn ft-back', '← All tours');
    back.type = 'button';
    back.addEventListener('click', closePane);
    pane.appendChild(back);

    var kick = el('div', 'ft-kicker');
    kick.appendChild(markSvg(t, 20));
    // a plant that has shut for good is no longer a "working factory"
    var kindLabel = t.status === 'closed' && t.kind === 'factory' ? 'Factory, now closed' : KIND[t.kind].label;
    kick.appendChild(el('span', '', GROUP[t.industry].label + ' · ' + kindLabel));
    pane.appendChild(kick);

    var h = el('h2', '', t.name);
    h.tabIndex = -1;
    pane.appendChild(h);
    pane.appendChild(el('p', 'ft-where2', [t.company, [t.city, t.region, t.country].filter(Boolean).join(', ')].filter(Boolean).join(' · ')));

    if (t.status !== 'open') {
      var al = el('div', 'ft-alert' + (t.status === 'closed' ? ' critical' : ''));
      al.appendChild(el('b', '', t.status === 'closed' ? 'Closed. ' : 'Tours are paused. '));
      al.appendChild(document.createTextNode(t.statusNote || 'Check the official page before planning around it.'));
      pane.appendChild(al);
    }
    if (t.see) pane.appendChild(el('p', '', t.see));

    var dl = el('dl', 'ft-facts');
    row(dl, 'Makes', t.makes);
    row(dl, 'Price', t.price || (t.free ? 'Free' : ''));
    row(dl, 'When', t.when);
    row(dl, 'Booking', [BOOKING[t.booking], t.bookingNote].filter(Boolean).join('. ').replace(/\.\.$/, '.'));
    if (t.minutes) {
      var hh = Math.floor(t.minutes / 60), mm = t.minutes % 60;
      row(dl, 'Allow', 'About ' + (hh ? hh + ' h' : '') + (hh && mm ? ' ' : '') + (mm ? mm + ' min' : ''));
    }
    if (t.minage != null) row(dl, 'Ages', t.minage === 0 ? 'All ages welcome' : 'Age ' + t.minage + ' and up');
    row(dl, 'Languages', t.languages);
    row(dl, 'Good to know', t.notes);
    row(dl, 'Address', t.address);
    if (dl.children.length) pane.appendChild(dl);

    var acts = el('div', 'ft-actions');
    if (t.official) {
      var off = el('a', 'ft-btn primary', (t.status === 'open' && t.booking !== 'walkin' ? 'Tour page & booking' : 'Official tour page') + ' ↗');
      off.href = t.official.url; off.target = '_blank'; off.rel = 'noopener';
      acts.appendChild(off);
    }
    var q = t.approx && t.address ? t.name + ', ' + t.address : t.lat + ',' + t.lon;
    var gm = el('a', 'ft-btn', 'Directions ↗');
    gm.href = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);
    gm.target = '_blank'; gm.rel = 'noopener';
    gm.title = 'Opens Google Maps';
    acts.appendChild(gm);
    function markBtn(value, label) {
      var b = el('button', 'ft-btn', label);
      b.type = 'button';
      b.setAttribute('aria-pressed', marks[t.id] === value ? 'true' : 'false');
      b.title = 'Kept in this browser only';
      b.addEventListener('click', function () {
        setMark(t.id, value);
        [].forEach.call(acts.querySelectorAll('[data-mark]'), function (o) {
          o.setAttribute('aria-pressed', marks[t.id] === o.dataset.mark ? 'true' : 'false');
        });
        renderList();
      });
      b.dataset.mark = value;
      return b;
    }
    acts.appendChild(markBtn('want', '★ Want to go'));
    acts.appendChild(markBtn('been', '✓ Been'));
    var share = el('button', 'ft-btn', 'Copy link');
    share.type = 'button';
    share.addEventListener('click', function () {
      var url = location.origin + location.pathname + '#' + t.id;
      var done = function () { share.textContent = 'Link copied'; setTimeout(function () { share.textContent = 'Copy link'; }, 1600); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, function () { prompt('Copy this link:', url); });
      else prompt('Copy this link:', url);
    });
    acts.appendChild(share);
    pane.appendChild(acts);
    if (t.approx) pane.appendChild(el('p', 'ft-note', 'The pin is only roughly placed. Use the address for directions.'));

    if (t.media.length) {
      pane.appendChild(el('h3', '', 'See inside'));
      var ul = el('ul', 'ft-media');
      t.media.slice().sort(function (x, y) { return MEDIA_ORDER.indexOf(x.type) - MEDIA_ORDER.indexOf(y.type); })
        .forEach(function (m) { ul.appendChild(mediaItem(m)); });
      pane.appendChild(ul);
    }

    var near = tours.filter(function (o) { return o !== t; })
      .map(function (o) { return { t: o, d: km(t, o) }; })
      .filter(function (o) { return o.d <= NEARBY_KM; })
      .sort(function (x, y) { return x.d - y.d; }).slice(0, 6);
    if (near.length) {
      pane.appendChild(el('h3', '', 'Other tours within ' + dist(NEARBY_KM)));
      var nl = el('ul', 'ft-nearby');
      near.forEach(function (o) {
        var li = el('li'), a = el('a', '', o.t.name);
        a.href = '#' + o.t.id;
        li.appendChild(a);
        li.appendChild(el('span', '', dist(o.d)));
        nl.appendChild(li);
      });
      pane.appendChild(nl);
    }

    var foot = el('p', 'ft-foot');
    var when = /^(\d{4})-(\d{2})$/.exec(t.checked);
    foot.appendChild(document.createTextNode((when ? 'Details checked ' + MONTHS[parseInt(when[2], 10) - 1] + ' ' + when[1] + '. ' : '') +
      'Tours change without notice, so confirm on the official page before you travel. '));
    var rep = el('a', '', 'Report a problem');
    rep.href = issueUrl('Tour update: ' + t.name,
      'Tour: ' + t.name + ' (' + t.place + ')\nLink: https://nomagicpill.site/knowledge/factorytours.html#' + t.id +
      '\n\nWhat is wrong or out of date:\n\n\nSource, if you have one (link):\n');
    rep.target = '_blank'; rep.rel = 'noopener';
    foot.appendChild(rep);
    pane.appendChild(foot);

    pane.scrollTop = 0;
    return h;
  }

  /* ------------------------------------------------------------------ routing */

  function route() {
    var id = decodeURIComponent(location.hash.slice(1));
    if (id === 'about') return { view: 'about' };
    if (byId[id]) return { view: 'detail', id: id };
    return { view: 'browse' };
  }

  function closePane() {
    try { history.pushState(null, '', location.pathname + location.search); } catch (e) { location.hash = ''; }
    apply();
  }

  var aboutBuilt = false;
  function apply(focus) {
    var r = route();
    $('ft-browse').hidden = r.view !== 'browse';
    $('ft-detail').hidden = r.view !== 'detail';
    $('ft-about-pane').hidden = r.view !== 'about';
    if (r.view === 'detail') {
      var t = byId[r.id], h = renderDetail(t);
      map.select(t.id);
      map.reveal(t.lon, t.lat, 5);
      document.title = t.name + ' - Factory Tours - No Magic Pill';
      if (focus) h.focus({ preventScroll: true });
    } else {
      map.select(null);
      document.title = 'Factory Tours - No Magic Pill';
      if (r.view === 'about') {
        var pane = $('ft-about-pane');
        if (!aboutBuilt) {
          aboutBuilt = true;
          var back = el('button', 'ft-btn ft-back', '← All tours');
          back.type = 'button';
          back.addEventListener('click', closePane);
          pane.appendChild(back);
          var src = document.querySelector('section#about');
          if (src) [].forEach.call(src.children, function (c) { pane.appendChild(c.cloneNode(true)); });
        }
        pane.scrollTop = 0;
      } else {
        renderList();
      }
    }
  }
  window.addEventListener('hashchange', function () { apply(true); });
  window.addEventListener('popstate', function () { apply(false); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && route().view !== 'browse') closePane();
    if (e.key === '/' && !/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName) && route().view === 'browse') {
      e.preventDefault();
      $('ft-q').focus();
    }
  });

  $('ft-suggest').href = issueUrl('Tour suggestion: ',
    'Thanks for adding to the map. Fill in what you know; links matter most.\n\n' +
    'Factory or tour name:\nCompany:\nCity and country:\nOfficial tour page (link):\n\n' +
    'What do you see on the tour?\n\n' +
    'Videos, photo albums or write-ups (links):\n\n' +
    'Price, booking, age limits, languages, anything a visitor should know:\n\n' +
    'Have you been yourself?\n');

  /* --------------------------------------------------------------------- start */

  readUrl();
  buildControls();
  // The extra filters stay folded away unless the link that was opened uses one.
  showFilters(activeCount() > Object.keys(state.groups).length || !!state.near);
  if (state.near) map.setPin(state.near.lon, state.near.lat);
  root.classList.add('ft-ready');
  changed();
  apply(false);
  if (route().view === 'browse' && state.near) map.flyTo(state.near.lon, state.near.lat, 6.3);
  else if (route().view === 'browse' && state.cc) map.fit(matched, { maxZoom: 7 });
})();
