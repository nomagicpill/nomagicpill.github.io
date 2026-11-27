/*
 * Trip-based packing list for experiences/travelnotes.html, no dependencies.
 *
 * The page's checklist items are <label>s holding a checkbox, which the
 * page's own inline script turns into a three-state box (.tri-check). An item
 * joins the trip filter with attributes on its <label>:
 *
 *   data-when="cold|mild"    show only when the trip has one of these flags;
 *                            space-separated groups must all match, so
 *                            "ride ownbike" needs both
 *   data-nights="7"          show only on trips of at least this many nights
 *
 * and gets a count from an amount tag inside it:
 *
 *   <label><input type="checkbox">Socks <span class="qty"
 *     data-count="socks">1.2x mornings</span></label>
 *
 * The tag's own text is the rule, which shows without JavaScript. This script
 * replaces it with the number ("x5") and hides the item when it comes to 0.
 *
 * Count rules ("days" are nights, cut down by laundry: "once partway" halves
 * them, rounding up, and "whenever" caps them at LAUNDRY_CAP):
 *   underwear, socks  1.2x days rounded down, but at least days + 1
 *   tops              3/4 of days, rounded, at least 1
 *   statin            nights + 2 (none on a day trip)
 *   session           strength sessions, cut down by laundry
 *   ride              rides, cut down by laundry
 *
 * Flags: local, domestic, intl (where); drive, fly, longhaul (getting there;
 * longhaul also sets fly); strength, ride, exercise (any strength sessions,
 * any rides, either); and each panel checkbox's data-flag (cold, mild, hot,
 * rain, swim, nice, formal, ownbike, friends). Any element can carry
 * data-when, not just items: the panel's long-haul note does.
 *
 * A <p> of items whose every item is hidden is hidden too, with the <h3>
 * right before it. "Show Everything" turns the filter off but keeps counts.
 *
 * The trip lives in the URL (?nights=5&where=intl&go=fly&laundry=once&
 * strength=2&rides=3&with=cold,rain) and in this browser. The URL wins, so
 * the link opens the same trip on another device. Checkmarks are kept in
 * this browser only, keyed by item text. The panel's summary counts the items
 * inside the element marked data-pack-total. Without JavaScript the panel
 * stays hidden and every item shows with its rule.
 */
(function () {
  var panel = document.getElementById('packing-panel');
  if (!panel) return;

  var STORE = 'packing:' + location.pathname;
  var LAUNDRY_CAP = 4;
  var DEFAULTS = {
    nights: 3, strength: 0, rides: 0,
    where: 'domestic', go: 'fly', laundry: 'none', with: ['mild']
  };
  var CHOICES = {
    where: ['local', 'domestic', 'intl'],
    go: ['drive', 'fly', 'longhaul'],
    laundry: ['none', 'once', 'anytime']
  };
  var LIMITS = { nights: 90, strength: 60, rides: 60 };
  var KEYS = ['nights', 'where', 'go', 'laundry', 'strength', 'rides', 'with'];

  var flagBoxes = Array.prototype.slice.call(panel.querySelectorAll('input[data-flag]'));
  var FLAGS = flagBoxes.map(function (box) { return box.getAttribute('data-flag'); });

  function load() {
    try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { return {}; }
  }
  function store() {
    try { localStorage.setItem(STORE, JSON.stringify({ trip: trip, checks: checks })); } catch (e) {}
  }

  // A trip from untrusted input (URL, storage, the form), with every field valid.
  function clean(t, fallback) {
    t = t || {};
    var out = {};
    Object.keys(LIMITS).forEach(function (k) {
      var n = parseInt(t[k], 10);
      out[k] = isNaN(n) ? fallback[k] : Math.max(0, Math.min(LIMITS[k], n));
    });
    Object.keys(CHOICES).forEach(function (k) {
      out[k] = CHOICES[k].indexOf(t[k]) >= 0 ? t[k] : fallback[k];
    });
    out['with'] = (Array.isArray(t['with']) ? t['with'] : fallback['with'])
      .filter(function (f) { return FLAGS.indexOf(f) >= 0; });
    return out;
  }

  var saved = load();
  var checks = (saved.checks && typeof saved.checks === 'object') ? saved.checks : {};
  var params = new URLSearchParams(location.search);
  var inURL = KEYS.some(function (k) { return params.has(k); });
  var trip;
  if (inURL) {
    var raw = {};
    KEYS.forEach(function (k) {
      if (!params.has(k)) return;
      raw[k] = k === 'with' ? params.get(k).split(',').filter(Boolean) : params.get(k);
    });
    trip = clean(raw, DEFAULTS);
  } else {
    trip = clean(saved.trip, DEFAULTS);
  }

  // ----- The form -----
  var field = {};
  Object.keys(LIMITS).concat(Object.keys(CHOICES)).forEach(function (k) {
    field[k] = document.getElementById('pk-' + k);
  });

  function fillForm() {
    Object.keys(field).forEach(function (k) { field[k].value = trip[k]; });
    flagBoxes.forEach(function (box) {
      box.checked = trip['with'].indexOf(box.getAttribute('data-flag')) >= 0;
    });
  }

  function readForm() {
    var raw = {};
    Object.keys(field).forEach(function (k) { raw[k] = field[k].value; });
    raw['with'] = flagBoxes.filter(function (b) { return b.checked; })
      .map(function (b) { return b.getAttribute('data-flag'); });
    // A number field cleared mid-edit keeps the last value rather than jumping.
    return clean(raw, trip);
  }

  function writeURL() {
    var query = KEYS.map(function (k) {
      var v = k === 'with' ? trip[k].join(',') : String(trip[k]);
      return k + '=' + encodeURIComponent(v).replace(/%2C/g, ',');
    }).join('&');
    try { history.replaceState(null, '', location.pathname + '?' + query + location.hash); } catch (e) {}
  }

  // ----- Rules -----
  function flagsOf(t) {
    var f = {};
    f[t.where] = true;
    f[t.go] = true;
    if (t.go === 'longhaul') f.fly = true;
    if (t.strength) f.strength = true;
    if (t.rides) f.ride = true;
    if (t.strength || t.rides) f.exercise = true;
    t['with'].forEach(function (x) { f[x] = true; });
    return f;
  }

  function matches(when, f) {
    return when.trim().split(/\s+/).every(function (group) {
      return group.split('|').some(function (flag) { return f[flag]; });
    });
  }

  function cover(n, laundry) {
    if (laundry === 'once') return Math.ceil(n / 2);
    if (laundry === 'anytime') return Math.min(n, LAUNDRY_CAP);
    return n;
  }

  function perMorning(t) {
    var d = cover(t.nights, t.laundry);
    return d ? Math.max(Math.floor(1.2 * d), d + 1) : 0;
  }

  var COUNTS = {
    underwear: perMorning,
    socks: perMorning,
    tops: function (t) {
      var d = cover(t.nights, t.laundry);
      return d ? Math.max(1, Math.round(0.75 * d)) : 0;
    },
    statin: function (t) { return t.nights ? t.nights + 2 : 0; },
    session: function (t) { return cover(t.strength, t.laundry); },
    ride: function (t) { return cover(t.rides, t.laundry); }
  };

  function countFor(tag) {
    var rule = COUNTS[tag.getAttribute('data-count')];
    return rule ? rule(trip) : null;
  }

  // ----- Items, groups, checkmarks -----
  var items = [];
  Array.prototype.forEach.call(
    document.querySelectorAll('[data-when], [data-nights], [data-count]'),
    function (el) {
      var item = el.hasAttribute('data-count') ? (el.closest('label') || el) : el;
      if (items.indexOf(item) < 0) items.push(item);
    });

  var groups = [];
  items.forEach(function (item) {
    var p = item.parentNode;
    if (item.tagName === 'LABEL' && p.tagName === 'P' && groups.indexOf(p) < 0) groups.push(p);
  });

  // An item's text without its count, so a checkmark survives a new count.
  function itemText(label) {
    var copy = label.cloneNode(true);
    Array.prototype.forEach.call(copy.querySelectorAll('[data-count]'), function (t) {
      t.parentNode.removeChild(t);
    });
    return copy.textContent.trim();
  }

  var STATES = ['unchecked', 'checked', 'na'];
  var boxes = Array.prototype.slice.call(document.querySelectorAll('.tri-check'));
  var seen = {};
  boxes.forEach(function (box) {
    var label = box.closest('label');
    var text = label ? itemText(label) : '';
    seen[text] = (seen[text] || 0) + 1;
    var key = text + '#' + seen[text];
    if (STATES.indexOf(checks[key]) > 0) box.dataset.state = checks[key];
    // The page's own handler on this box runs first and advances the state.
    box.addEventListener('click', function () {
      if (box.dataset.state === 'unchecked') delete checks[key];
      else checks[key] = box.dataset.state;
      store();
      summarize();
    });
  });

  function shown(el) {
    for (var node = el; node && node !== document.body; node = node.parentNode) {
      if (node.style && node.style.display === 'none' &&
          !(node.classList && node.classList.contains('content'))) return false;
    }
    return true;
  }

  function setShown(el, on) {
    el.style.display = on ? '' : 'none';
    var next = el.nextElementSibling; // the <br> ending a checklist line
    if (el.tagName === 'LABEL' && next && next.tagName === 'BR') {
      next.style.display = on ? '' : 'none';
    }
  }

  var showAll = false;
  var summary = document.getElementById('pk-summary');
  var totalIn = document.querySelector('[data-pack-total]');

  function summarize() {
    if (!summary || !totalIn) return;
    var total = 0, packed = 0;
    Array.prototype.forEach.call(totalIn.querySelectorAll('.tri-check'), function (box) {
      var label = box.closest('label');
      if (!label || !itemText(label) || !shown(label)) return;
      if (box.dataset.state === 'na') return;
      total++;
      if (box.dataset.state === 'checked') packed++;
    });
    summary.textContent = packed + ' of ' + total + ' items packed';
  }

  function render() {
    var f = flagsOf(trip);
    Array.prototype.forEach.call(document.querySelectorAll('[data-count]'), function (tag) {
      var n = countFor(tag);
      if (n !== null) tag.textContent = '×' + n;
    });
    items.forEach(function (el) {
      var on = true;
      if (!showAll) {
        var when = el.getAttribute('data-when');
        var nights = el.getAttribute('data-nights');
        var tag = el.querySelector && el.querySelector('[data-count]');
        if (when && !matches(when, f)) on = false;
        if (nights && trip.nights < parseInt(nights, 10)) on = false;
        if (tag && countFor(tag) === 0) on = false;
      }
      setShown(el, on);
    });
    groups.forEach(function (p) {
      var any = Array.prototype.some.call(p.querySelectorAll('label'), function (label) {
        return label.style.display !== 'none' && itemText(label);
      });
      p.style.display = any ? '' : 'none';
      var h = p.previousElementSibling;
      if (h && h.tagName === 'H3') h.style.display = any ? '' : 'none';
    });
    summarize();
  }

  function update() {
    trip = readForm();
    store();
    writeURL();
    render();
  }

  panel.addEventListener('input', update);
  panel.addEventListener('change', update);

  var allButton = document.getElementById('pk-all');
  if (allButton) {
    allButton.addEventListener('click', function () {
      showAll = !showAll;
      allButton.setAttribute('aria-pressed', String(showAll));
      render();
    });
  }

  var clearButton = document.getElementById('pk-clear');
  if (clearButton) {
    clearButton.addEventListener('click', function () {
      if (!window.confirm('Clear every checkmark on this page?')) return;
      checks = {};
      boxes.forEach(function (box) { box.dataset.state = 'unchecked'; });
      store();
      summarize();
    });
  }

  fillForm();
  if (!inURL && saved.trip) writeURL();
  panel.hidden = false;
  render();
})();
