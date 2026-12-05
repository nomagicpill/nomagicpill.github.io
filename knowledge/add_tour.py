#!/usr/bin/env python3
"""Add a tour to the factory tours map, or check the ones already there.

The tours live in the page itself (knowledge/factorytours.html, or
knowledge/draftfactorytours.html until it is published) as <article class="ft">
blocks between the TOURS markers. This script writes one more block:

  • looks up the coordinates from the address (OpenStreetMap Nominatim)
  • makes a link-friendly id from the company and city
  • writes the block in the same shape as its neighbours

Examples
--------
  # the least it needs
  python3 knowledge/add_tour.py --name "Acme Anvil Works Tour" --company "Acme" \\
      --city "Flagstaff" --country "United States" --url https://example.com/tour \\
      --industry metal --address "12 Forge Rd, Flagstaff, AZ 86001"

  # the full picture, with media (TYPE|URL|TITLE|BY, and |LANG if not English)
  python3 knowledge/add_tour.py --name "Acme Anvil Works Tour" --company "Acme" \\
      --city "Flagstaff" --region "Arizona" --country "United States" \\
      --url https://example.com/tour --industry metal --kind factory \\
      --address "12 Forge Rd, Flagstaff, AZ 86001" --makes "Anvils" \\
      --see "A walk along the forge line, ending at the drop test." \\
      --price "Free" --free yes --booking reserve --booking-note "Book a week ahead." \\
      --when "Tue and Thu 10:00" --minutes 60 --min-age 8 --languages "English" \\
      --media "video|https://www.youtube.com/watch?v=XXXXXXXXXXX|Inside Acme|Acme" \\
      --media "article|https://example.org/acme-visit|A morning at Acme|Some Blog"

  # skip the network and give the pin yourself
  python3 knowledge/add_tour.py ... --lat 35.19 --lon -111.65 --no-geocode

  # see the block without touching the page
  python3 knowledge/add_tour.py ... --dry-run

  # check every tour on the page: ids, coordinates, required parts, allowed values
  python3 knowledge/add_tour.py --check

Only the Python standard library is used.
"""

import argparse
import collections
import datetime
import html
import json
import os
import re
import sys
import unicodedata
import urllib.parse
import urllib.request
from html.parser import HTMLParser

HERE = os.path.dirname(os.path.abspath(__file__))
PAGES = ["factorytours.html", "draftfactorytours.html"]
START = "<!-- TOURS:START -->"
END = "<!-- TOURS:END -->"

INDUSTRIES = ["vehicles", "aerospace", "metal", "electronics", "food", "drink", "textile", "goods", "other"]
KINDS = ["factory", "museum", "heritage"]
STATUSES = ["open", "suspended", "closed"]
BOOKINGS = ["walkin", "reserve", "limited", "unknown"]
FREE = ["yes", "no", "unknown"]
MEDIA = ["video", "photos", "article", "virtual", "reference", "post"]
RESERVED_IDS = {"about", "tours", "home", "ft-data"}


def page_path():
    for name in PAGES:
        path = os.path.join(HERE, name)
        if os.path.exists(path):
            return path
    sys.exit("  ! could not find the factory tours page next to this script.")


def slugify(text):
    text = unicodedata.normalize("NFD", text)
    text = "".join(c for c in text if not unicodedata.combining(c))
    for a, b in (("ł", "l"), ("Ł", "L"), ("ø", "o"), ("Ø", "O"), ("ß", "ss"), ("đ", "d"), ("æ", "ae")):
        text = text.replace(a, b)
    text = re.sub(r"['’.]", "", text.lower())
    return re.sub(r"[^a-z0-9]+", "-", text).strip("-")


def geocode(query):
    """Return (lat, lon, country_code, country, precise) or None."""
    url = "https://nominatim.openstreetmap.org/search?" + urllib.parse.urlencode(
        {"q": query, "format": "jsonv2", "limit": 1, "addressdetails": 1, "accept-language": "en"}
    )
    req = urllib.request.Request(url, headers={"User-Agent": "nomagicpill-factorytours/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            data = json.load(resp)
    except Exception as exc:  # network down, rate limited, etc.
        print(f"  ! geocoding failed ({exc}). Pass --lat/--lon manually.", file=sys.stderr)
        return None
    if not data:
        return None
    hit = data[0]
    addr = hit.get("address", {})
    # place_rank 26 and up is a street, building or named place; below that is a town or region
    precise = int(hit.get("place_rank") or 0) >= 26
    return (float(hit["lat"]), float(hit["lon"]), (addr.get("country_code") or "").upper(),
            addr.get("country") or "", precise)


def esc(value):
    return html.escape(str(value), quote=True)


def render(t):
    """One <article> block. Keep this in step with the HOW TO ADD A TOUR note in the page."""
    attrs = [("id", t["id"]), ("data-lat", "%.5f" % t["lat"]), ("data-lon", "%.5f" % t["lon"])]
    if t.get("approx"):
        attrs.append(("data-pin", "approx"))
    attrs += [
        ("data-industry", t["industry"]), ("data-kind", t["kind"]), ("data-status", t["status"]),
        ("data-cc", t["cc"]), ("data-free", t["free"]), ("data-booking", t["booking"]),
        ("data-minutes", "" if t.get("minutes") is None else t["minutes"]),
        ("data-minage", "" if t.get("min_age") is None else t["min_age"]),
        ("data-checked", t["checked"]),
    ]
    out = ['<article class="ft" ' + " ".join('%s="%s"' % (k, esc(v)) for k, v in attrs) + ">"]
    out.append("  <h3>%s</h3>" % esc(t["name"]))
    where = '<b class="ft-company">%s</b> · <span class="ft-city">%s</span>' % (esc(t["company"]), esc(t["city"]))
    if t.get("region"):
        where += ', <span class="ft-region">%s</span>' % esc(t["region"])
    where += ', <span class="ft-country">%s</span>' % esc(t["country"])
    out.append('  <p class="ft-where">%s</p>' % where)
    if t.get("see"):
        out.append('  <p class="ft-see">%s</p>' % esc(t["see"]))
    facts = [
        ("makes", "Makes", t.get("makes")), ("price", "Price", t.get("price")), ("when", "When", t.get("when")),
        ("booking", "Booking", t.get("booking_note")), ("languages", "Languages", t.get("languages")),
        ("notes", "Good to know", t.get("notes")), ("address", "Address", t.get("address")),
        ("status", "Status", t.get("status_note")),
    ]
    rows = ['    <li data-f="%s"><b>%s:</b> %s</li>' % (k, label, esc(v)) for k, label, v in facts if v]
    if rows:
        out += ['  <ul class="ft-facts">'] + rows + ["  </ul>"]
    out.append('  <ul class="ft-links">')
    out.append('    <li data-type="official"><a href="%s">Official tour page</a></li>' % esc(t["url"]))
    for m in t.get("media", []):
        lang = ' lang="%s"' % esc(m["lang"]) if m.get("lang") and m["lang"] != "en" else ""
        by = " <i>%s</i>" % esc(m["by"]) if m.get("by") else ""
        out.append('    <li data-type="%s"%s><a href="%s">%s</a>%s</li>' % (
            esc(m["type"]), lang, esc(m["url"]), esc(m["title"]), by))
    out += ["  </ul>", "</article>"]
    return "\n".join(out)


class TourReader(HTMLParser):
    """Reads the <article class="ft"> blocks back out of the page."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.tours, self.cur, self.capture = [], None, None

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        cls = (a.get("class") or "").split()
        if tag == "article" and "ft" in cls:
            self.cur = {"attrs": a, "h3": "", "company": "", "city": "", "country": "",
                        "facts": set(), "links": [], "line": self.getpos()[0]}
        elif self.cur is not None:
            if tag == "h3":
                self.capture = "h3"
            elif tag in ("b", "span") and cls and cls[0] in ("ft-company", "ft-city", "ft-country"):
                self.capture = cls[0][3:]
            elif tag == "li" and "data-f" in a:
                self.cur["facts"].add(a["data-f"])
            elif tag == "li" and "data-type" in a:
                self.cur["links"].append({"type": a["data-type"], "href": None})
            elif tag == "a" and self.cur["links"] and self.cur["links"][-1]["href"] is None:
                self.cur["links"][-1]["href"] = a.get("href") or ""

    def handle_data(self, data):
        if self.cur is not None and self.capture:
            self.cur[self.capture] += data

    def handle_endtag(self, tag):
        if tag in ("h3", "b", "span"):
            self.capture = None
        elif tag == "article" and self.cur is not None:
            self.tours.append(self.cur)
            self.cur = None


def read_tours(path):
    src = open(path, encoding="utf-8").read()
    if START not in src or END not in src:
        sys.exit("  ! the TOURS:START / TOURS:END markers are missing from the page.")
    reader = TourReader()
    reader.feed(src[src.index(START):src.index(END)])
    return src, reader.tours


def check(path):
    _, tours = read_tours(path)
    problems, seen = [], {}

    def bad(t, msg):
        problems.append("  line ~%d  %s: %s" % (t["line"], t["attrs"].get("id") or t["h3"] or "?", msg))

    for t in tours:
        a = t["attrs"]
        tid = a.get("id") or ""
        if not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", tid):
            bad(t, "id must be lower-case-with-hyphens")
        if tid in RESERVED_IDS:
            bad(t, "id %r is used by the page itself" % tid)
        if tid in seen:
            bad(t, "id is also used on line ~%d" % seen[tid])
        seen[tid] = t["line"]
        try:
            lat, lon = float(a.get("data-lat", "")), float(a.get("data-lon", ""))
            if not (-90 <= lat <= 90 and -180 <= lon <= 180):
                bad(t, "coordinates out of range")
        except ValueError:
            bad(t, "data-lat / data-lon missing or not numbers")
        for key, allowed in (("data-industry", INDUSTRIES), ("data-kind", KINDS), ("data-status", STATUSES),
                             ("data-free", FREE), ("data-booking", BOOKINGS)):
            if a.get(key) not in allowed:
                bad(t, "%s=%r is not one of: %s" % (key, a.get(key), " ".join(allowed)))
        if a.get("data-pin") not in (None, "approx"):
            bad(t, 'data-pin can only be "approx"')
        if not re.fullmatch(r"[A-Z]{2}", a.get("data-cc") or ""):
            bad(t, "data-cc should be a two-letter country code in capitals")
        for key in ("data-minutes", "data-minage"):
            if a.get(key) and not a[key].isdigit():
                bad(t, "%s should be a whole number or empty" % key)
        if not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", a.get("data-checked") or ""):
            bad(t, "data-checked should look like 2026-12")
        for part, label in (("h3", "<h3> name"), ("company", ".ft-company"), ("city", ".ft-city"), ("country", ".ft-country")):
            if not t[part].strip():
                bad(t, "%s is missing" % label)
        if a.get("data-status") in ("suspended", "closed") and "status" not in t["facts"]:
            bad(t, 'a paused or closed tour needs a <li data-f="status"> note')
        official = [l for l in t["links"] if l["type"] == "official"]
        if len(official) != 1:
            bad(t, "needs exactly one official link (found %d)" % len(official))
        for l in t["links"]:
            if l["type"] != "official" and l["type"] not in MEDIA:
                bad(t, "link type %r is not one of: %s" % (l["type"], " ".join(MEDIA)))
            if l["type"] == "post":
                continue
            if not re.match(r"https?://", l["href"] or ""):
                bad(t, "link without an http(s) address")

    count = collections.Counter
    print("%d tours in %s" % (len(tours), os.path.basename(path)))
    for label, key in (("makes", "data-industry"), ("kind", "data-kind"), ("status", "data-status")):
        c = count(t["attrs"].get(key) for t in tours)
        print("  %-7s %s" % (label, ", ".join("%s %d" % kv for kv in c.most_common())))
    print("  %d countries, %d roughly placed pins, %d tours with no media yet" % (
        len(set(t["attrs"].get("data-cc") for t in tours)),
        sum(1 for t in tours if t["attrs"].get("data-pin") == "approx"),
        sum(1 for t in tours if not any(l["type"] != "official" for l in t["links"]))))
    if problems:
        print("\n%d problem(s):" % len(problems))
        print("\n".join(problems))
        return 1
    print("  no problems found")
    return 0


def parse_media(items):
    out = []
    for raw in items or []:
        parts = [p.strip() for p in raw.split("|")]
        if len(parts) < 3 or parts[0] not in MEDIA:
            sys.exit("  ! --media wants TYPE|URL|TITLE|BY[|LANG] with TYPE one of: " + " ".join(MEDIA))
        out.append({"type": parts[0], "url": parts[1], "title": parts[2],
                    "by": parts[3] if len(parts) > 3 else "", "lang": parts[4] if len(parts) > 4 else "en"})
    return out


def main():
    ap = argparse.ArgumentParser(description="Add a tour to the factory tours map, or --check the page.",
                                 formatter_class=argparse.RawDescriptionHelpFormatter, epilog=__doc__)
    ap.add_argument("--check", action="store_true", help="Check every tour on the page and exit.")
    ap.add_argument("--name", help='Name of the tour, e.g. "Boeing Everett Factory Tour".')
    ap.add_argument("--company", help="Who runs the factory.")
    ap.add_argument("--city")
    ap.add_argument("--region", help="State, province or region (optional).")
    ap.add_argument("--country", help="Country name in English (default: from the geocoder).")
    ap.add_argument("--cc", help="Two-letter country code (default: from the geocoder).")
    ap.add_argument("--url", help="The operator's own tour page.")
    ap.add_argument("--industry", choices=INDUSTRIES, default="other")
    ap.add_argument("--kind", choices=KINDS, default="factory")
    ap.add_argument("--status", choices=STATUSES, default="open")
    ap.add_argument("--status-note", help="Why and until when, if the tour is suspended or closed.")
    ap.add_argument("--address", help="Street address; also what the pin is looked up from.")
    ap.add_argument("--makes", help="What the place makes.")
    ap.add_argument("--see", help="What a visitor actually sees, in a sentence or three.")
    ap.add_argument("--price")
    ap.add_argument("--free", choices=FREE, default="unknown")
    ap.add_argument("--booking", choices=BOOKINGS, default="unknown")
    ap.add_argument("--booking-note")
    ap.add_argument("--when", help="Days and times.")
    ap.add_argument("--minutes", type=int, help="Length of the visit in minutes.")
    ap.add_argument("--min-age", type=int, help="Youngest visitor allowed; 0 for all ages.")
    ap.add_argument("--languages")
    ap.add_argument("--notes", help="Anything else worth knowing: shoes, cameras, ID.")
    ap.add_argument("--media", action="append", metavar="TYPE|URL|TITLE|BY[|LANG]",
                    help="A video, photo album, write-up… Repeat for more.")
    ap.add_argument("--id", help="Link id (default: made from the company and city).")
    ap.add_argument("--lat", type=float)
    ap.add_argument("--lon", type=float)
    ap.add_argument("--approx", action="store_true", help="Mark the pin as only roughly placed.")
    ap.add_argument("--no-geocode", action="store_true", help="Don't hit the network; requires --lat/--lon.")
    ap.add_argument("--checked", help="YYYY-MM the details were checked (default: this month).")
    ap.add_argument("--dry-run", action="store_true", help="Print the block without writing.")
    args = ap.parse_args()

    path = page_path()
    if args.check:
        sys.exit(check(path))

    missing = [f for f in ("name", "company", "city", "url") if not getattr(args, f)]
    if missing:
        ap.error("missing: " + ", ".join("--" + f for f in missing))
    if args.status != "open" and not args.status_note:
        ap.error("--status-note is needed when the tour is suspended or closed")

    lat, lon, cc, country, approx = args.lat, args.lon, args.cc, args.country, args.approx
    if lat is None or lon is None:
        if args.no_geocode:
            ap.error("--no-geocode needs --lat and --lon")
        tries = [q for q in (args.address,
                             ", ".join(p for p in (args.name, args.city, args.country) if p),
                             ", ".join(p for p in (args.city, args.region, args.country) if p)) if q]
        hit = None
        for n, q in enumerate(tries):
            hit = geocode(q)
            if hit:
                print(f"  pin from {q!r}" + ("" if hit[4] else "  (town level only: marked approx)"))
                break
        if not hit:
            sys.exit("  ! no geocoding match. Pass --lat/--lon manually.")
        lat, lon = hit[0], hit[1]
        cc, country = cc or hit[2], country or hit[3]
        approx = approx or not hit[4]
    if not cc or not country:
        ap.error("--country and --cc are needed when the pin is given by hand")

    src, tours = read_tours(path)
    taken = {t["attrs"].get("id") for t in tours} | RESERVED_IDS
    tid = args.id or slugify(args.company + " " + args.city)
    if tid in taken:
        if args.id:
            sys.exit(f"  ! id {tid!r} is already used. Pick another with --id.")
        base, n = tid, 2
        while tid in taken:
            tid, n = "%s-%d" % (base, n), n + 1

    block = render({
        "id": tid, "lat": lat, "lon": lon, "approx": approx, "industry": args.industry, "kind": args.kind,
        "status": args.status, "cc": cc.upper(), "free": args.free, "booking": args.booking,
        "minutes": args.minutes, "min_age": args.min_age,
        "checked": args.checked or datetime.date.today().strftime("%Y-%m"),
        "name": args.name, "company": args.company, "city": args.city, "region": args.region, "country": country,
        "see": args.see, "makes": args.makes, "price": args.price or ("Free" if args.free == "yes" else None),
        "when": args.when, "booking_note": args.booking_note, "languages": args.languages, "notes": args.notes,
        "address": args.address, "status_note": args.status_note, "url": args.url,
        "media": parse_media(args.media),
    })

    if args.dry_run:
        print(block)
        return
    cut = src.index(END)
    open(path, "w", encoding="utf-8").write(src[:cut] + "\n" + block + "\n" + src[cut:])
    print(f"  added #{tid} to {os.path.basename(path)}")


if __name__ == "__main__":
    main()
