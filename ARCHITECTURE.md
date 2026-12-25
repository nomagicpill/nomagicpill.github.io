# Architecture

A hand-written static site — no build step, no framework, no package manager, no
dependencies. Every page is an `.html` file committed as-is and served as-is.
Edits are made directly to HTML; there is nothing to compile, bundle, or
generate. **Do not introduce a build system, templating engine, or npm project.**

Site: <https://nomagicpill.site> (a personal blog: thoughts, research, knowledge,
training, experiences).

## Deployment

Two paths point at the same repo contents:

- **GitHub Pages** — repo is `nomagicpill/nomagicpill.github.io`; [CNAME](CNAME)
  maps it to `nomagicpill.site`.
- **Cloudflare Workers static assets** — [wrangler.toml](wrangler.toml) serves
  the repo root (`directory = "."`) with `not_found_handling = "404-page"`.
  [.assetsignore](.assetsignore) excludes `.git`.

Both paths serve [404.html](404.html) for unknown URLs: GitHub Pages picks it up
by convention, and Cloudflare's `not_found_handling = "404-page"` looks for that
exact filename.

Deploying = pushing to `main`. There is no CI, no workflow file, no test suite.

## Layout

```
index.html          The site map. Every published page is linked from here.
indexold.html       Previous homepage design, kept around. Not linked.
feed.xml            RSS 2.0 feed, hand-edited.
404.html            Not-found page. Self-contained; see "Pages that break the mold".
CNAME               Custom domain for GitHub Pages.
wrangler.toml       Cloudflare static-asset config.
.githooks/          Git hooks: pre-commit runs bump_modified.py (see "Utility scripts").

css/main.css        The stylesheet for ~all content pages.
css/index.css       Homepage-only: two-column layout + hover tooltips.
css/explainer.css   Explainer shell: app layout + extra tokens (see "Explainers").
js/theme.js         Dark-mode toggle button.
js/toc.js           Scroll progress bar, collapsible sections, auto-TOC.
js/explainer.js     Explainer shell: topic drawer, Explore menu, #hash routing.
js/household.js     Household quantities on checklist posts (see "Household checklists").
js/packing.js       Trip filter for the travel notes checklists (see "Packing list").
js/vendor/three/    three.js, vendored for explainers. The site's only JS library.
media/              Site-wide assets (favicons, world map SVG).

thoughts/           Essays and opinion pieces.      (~109 posts, 33 drafts)
research/           Deep-dive research writeups.    (~23 posts, 24 drafts)
knowledge/          Reference pages, archives, explainers. (~40 posts, 16 drafts)
training/           Endurance training / fitness.   (~32 posts, 6 drafts)
experiences/        Travel and event writeups.      (~39 posts, 9 drafts)
about/              About, Now, Praise, People, Changelog, and the page template.
fiction/            One draft.
docs/               Standalone PDFs linked from posts.
```

Each content directory has its own `media/` subdirectory, organized one folder
per post: `thoughts/media/<postname>/image.jpg`, referenced from the post as
`media/<postname>/image.jpg`. The repo is ~1.2 GB, almost all of it committed
images — the `.git` directory alone is ~637 MB. Be deliberate about adding large
binaries.

`.DS_Store` files are committed throughout (~60 of them). They are noise; leave
them alone unless asked.

## The page template

[about/draft.html](about/draft.html) is the canonical skeleton — copy it to start
a new page. Every content page follows this shape:

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">                                <!-- always first -->
  <!-- inline flash-free theme script (see below) -->
  <title>Post Title - No Magic Pill</title>
  <link rel="alternate" type="application/rss+xml" ... href="/feed.xml">
  <link rel="stylesheet" type="text/css" href="../css/main.css">
  <link rel="icon" href="../media/favicon.png">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body>
<h3 id="home"><a href="../index.html">Home</a></h3>   <!-- the only nav -->
<h1 id="slug">Post Title</h1>
<p>One-line subtitle/dek.</p>
<hr>
<h2 id="contents">Contents</h2>                        <!-- auto-filled by toc.js -->
<hr>
<h2 id="section">Section</h2>
...
<hr>
<h2 id="see_also">See Also</h2>
<script src="../js/theme.js"></script>
<script src="../js/toc.js"></script>
</body>
</html>
```

All paths are relative (`../css/main.css`), so pages must stay one level deep.
Sections are separated by `<hr>`. Headings carry `id` attributes for anchoring.

## Conventions

**Drafts.** An unpublished page lives in its section directory prefixed with
`draft`: `thoughts/draftambition.html`. Drafts are not linked from `index.html`
and not in the feed, but they are committed and publicly reachable by URL.

**See Also** ends every page, even when it's empty: an empty one is deliberate.
It leaves room to add links later and shows there are none yet.

**Publishing a post** is a four-file change (see any recent commit, e.g.
`git show 9863815`):

1. `git mv thoughts/draftfoo.html thoughts/foo.html`
2. Add an `<li>` to the right `<h3>` subsection of [index.html](index.html),
   with a `data-description` attribute (the hover tooltip text — keep it short,
   the tooltip is `white-space: nowrap` on desktop)
3. Add an `<item>` to [feed.xml](feed.xml), newest first, directly below the
   commented-out template block at the top
4. Add an `<li>` to [about/changelog.html](about/changelog.html):
   `<a href="../section/foo.html">Title</a> (16 August 2026)`

`feed.xml` `<link>`/`<guid>` URLs are inconsistent — older items use
`nomagicpill.github.io`, newer ones `nomagicpill.site`. New items should use
`nomagicpill.site`.

**Series.** Multi-part posts are numbered (`identity.html`, `identity2.html`,
`identity3.html`) and each carries an `<h2 id="series">` block of links to the
whole series, placed *above* the Contents heading. `toc.js` deliberately skips
headings that precede `#contents`, which is what keeps series links out of the
generated TOC.

The block is a compact list (every published series uses it; some drafts
still have the older one-`<p>`-per-part form):

```html
<h2 id="series">Discipline Series</h2>

<ol class="series">
  <li><a href="discipline.html">Momentum</a></li>
  <li aria-current="page">By Force</li>
  <li><a href="discipline3.html">Ebb and Flow</a></li>
</ol>
```

The list numbers itself in roman to match the titles, so each item carries only
the subtitle. The part being read is the one `<li aria-current="page">`, with
no link. CSS bolds it and adds "(this post)". From that same list, `toc.js`
builds a previous/next bar at the end of the post. Publishing a new part means
adding its `<li>` to every earlier part; nothing else needs to change.

Where there's no subtitle to number (Destruction I, II, …) or the parts aren't
numbered at all (LessOnline 2025, 2026), use `<ol class="series plain">`: no
numerals, and each item carries the full title.

**Commit messages** in this repo are all literally `a`. Match the surrounding
convention or write something real — but don't be surprised by the history.

## The three shared behaviors

### 1. Theming (`js/theme.js` + tokens in `css/main.css`)

Colors are CSS custom properties (`--bg`, `--text`, `--link`, `--border`,
`--code-bg`, `--tooltip-bg`, …) defined three times in
[css/main.css](css/main.css:1): light values on bare `:root`, dark values under
`@media (prefers-color-scheme: dark)` guarded by `:root:not([data-theme="light"])`,
and dark values again under `:root[data-theme="dark"]` so an explicit toggle wins
in both directions. **Never hard-code a color in a page — use the tokens.**

Every page repeats a small inline `<script>` in `<head>` that reads
`localStorage.theme` and stamps `data-theme` on `<html>` before first paint. It
must stay inline and in the head; that is what prevents the light-mode flash.
`js/theme.js` then builds the floating `D`/`L` toggle button and animates the
swap with the View Transitions API, picking one of six PowerPoint-style effects
at random (`wipe`, `circle`, `split`, `cover`, `dissolve`, `corners` — keyframes
live in [css/main.css](css/main.css:254) keyed on `[data-transition]`).

### 2. Reading enhancements (`js/toc.js`)

Four unrelated things in one file:

- A scroll progress bar (`#scroll-progress`) appended to every page.
- **Series previous/next**: on a page with an `<ol class="series">` whose
  current part is marked `aria-current`, a `<nav class="series-nav">` with links
  to the parts before and after it is inserted just above See Also (or at the
  end of the body if there's no See Also). On the newest part, the right side
  reads "Latest in the series". Pages without a series list are unaffected.
- **Collapsible sections**: `<button class="collapsible">` followed by
  `<div class="content">` (hidden by default). Pages that use these carry their
  own small inline toggle script; `toc.js` additionally opens a collapsed
  section when something links into it (TOC entry, shared `#anchor`,
  back/forward), setting the same inline `display` and `.active` class the
  page's own script does so the two stay compatible.
- **Auto-TOC**: if a page has `<h2 id="contents">`, `toc.js` collects every
  `h2`/`h3` *after* it, nests `h3`s under the preceding `h2`, mints slugified
  `id`s for unnamed headings, and replaces the manual `<ul>` that follows the
  Contents heading. Opt a heading out with `data-no-toc`. Headings with
  `id="home"` and `id="contents"` are always skipped.

### 3. Homepage tooltips (`css/index.css`)

`index.html` is the only page (besides `indexold.html`) using
[css/index.css](css/index.css): CSS-columns two-up layout for each section, and
pure-CSS hover tooltips driven by `data-description` on each link. Tooltips flip
to render above the link for the last three items in a list, and switch to
tap-to-reveal (`:focus`) under 768px. `index.html` also ends with an inline
"random post" script that collects every internal `.html` link on the page and
jumps to one at random.

## Household checklists (`js/household.js`)

A post can scale its list amounts to the reader's household (people, babies,
pets, number of days, and whether they get cold winters or hot summers); the
internet-down post is the first. Each item carries
its amount in a tag after its name, and the tag's own text is the static amount
(one person or one household, 30-day plan) that shows without JavaScript and in
the PDF:

```html
<b>Headlamps</b> <span class="qty" data-qty="1" data-per="person" data-price="35">1 per person</span>: ...
```

`data-per` says what the amount multiplies by, `data-scale` (`fixed`, `linear`,
`sqrt`) how it grows with days, and `data-window` limits it to the first two
weeks or the days after; the full list is in the script's header comment. Any
element with `data-climate="cold"`, `"hot"` or `"cold hot"` (an item, an extra
sentence, or a `<span class="climate">` tag like "Key in cold winters") shows
only when the reader checks that climate, and `data-cold`/`data-hot` on an
amount tag multiply it; without JavaScript and in the PDF, everything shows. The
script hides items that come to zero and groups left empty. When the page also
has the `#household-panel` inputs, it keeps the household in the URL and
`localStorage`, fills `<span data-cost-for="h3-id">` with section costs, adds
check-off boxes under `<h3 data-have>`, copies a shopping list from
`<h3 data-shop>` sections, shares a pre-filled link, and copies messages: a
`<button data-copy="id">` copies `<blockquote id="id">` as plain text, with
`<span data-fill="household|link|page|list">` filled in with the reader's
household, a link carrying it, the page's own link, or the shopping list (the
span's own text is what shows without JavaScript). Check-offs and the
household live only in that reader's browser.

`checklist_pdf.py` writes an HTML twin of each checklist PDF that loads this
script, so "Print my list" opens the same layout with the reader's totals.

## Packing list (`js/packing.js`)

[experiences/travelnotes.html](experiences/travelnotes.html) filters its own
checklists to a trip entered in `#packing-panel` (nights, where, how you get
there, laundry, weather, exercise, dress, and so on). Items opt in with
attributes on their `<label>`: `data-when="cold|mild"` (any flag in a group;
space-separated groups must all match, so `"ride ownbike"` needs both) and
`data-nights="7"` (a minimum trip length). A count goes in an amount tag inside
the label, `<span class="qty" data-count="socks">1.2x mornings</span>`, whose
own text is the rule shown without JavaScript; the script replaces it with the
number and hides the item at zero. The flags and count rules are listed in the
script's header comment. A new item that should always be packed needs no
attributes. The trip is kept in the URL and in `localStorage`, and checkmarks
in `localStorage` only. The page's inline script, which turns checkboxes into
three-state boxes, only touches checkboxes inside `.content`, so the panel's own
checkboxes stay real ones.

## Utility scripts

Standard-library Python helpers that splice HTML into existing pages. All are
run manually except `bump_modified.py` and `checklist_pdf.py`, which git runs
on every commit.

| Script | What it does |
| --- | --- |
| [knowledge/links.py](knowledge/links.py) | Adds a link + commentary to `knowledge/links.html`, creating the month's `<h2>`/`<ul>` section if needed. Auto-fetches the page `<title>`. |
| [knowledge/add_book.py](knowledge/add_book.py) | Adds an `<article class="book">` to `knowledge/books.html` and downloads the cover from Open Library into `knowledge/media/bookcovers/`. |
| [knowledge/to_kobo.py](knowledge/to_kobo.py) | Bundles article URLs into one EPUB via `percollate` (external tool). Reads `knowledge/to_read.txt`, which is gitignored. |
| [knowledge/from_kobo.py](knowledge/from_kobo.py) | The return trip: turns a Kobo `.annot` highlight file into `<blockquote>` blocks to paste into a book's notes on `knowledge/books.html`. Keeps every `<text>` element and discards the rest. |
| [experiences/add_place.py](experiences/add_place.py) | Geocodes a place via OpenStreetMap Nominatim and writes an entry into the `PLACES` block of `experiences/map.html` (delimited by `PLACES:START` / `PLACES:END` comments). |
| [knowledge/add_tour.py](knowledge/add_tour.py) | Adds an `<article class="ft">` to the factory tours page (between its `TOURS:START` / `TOURS:END` comments), geocoding the address via OpenStreetMap Nominatim. `--check` validates every tour already on the page: ids, coordinates, required parts, allowed values. See "Factory tours map". |
| [about/add_person.py](about/add_person.py) | Appends a row (name linked to their site, `@handle` linked to x.com, what to talk about) to the table on `about/people.html`, between its `PEOPLE:START` / `PEOPLE:END` comments. Run with no arguments it asks for each field; `--name`, `--url`, `--twitter`, `--about` skip the questions. Refuses a name already listed unless `--force`. |
| [charset_first.py](charset_first.py) | Moves `<meta charset>` to be the first thing in `<head>` on every page (or inserts one), leaving the rest of the file byte-for-byte alone. Dry run by default; `--apply` writes. Re-run it after starting pages from an old copy; it lists pages it can't fix (no `<head>`, two `<head>`s). |
| [lang_and_feed.py](lang_and_feed.py) | Adds `lang="en"` to every `<html>` that declares no language, and removes the `application/atom+xml` feed link (`feed.xml` is RSS 2.0; the `rss+xml` link beside it stays). Dry run by default; `--apply` writes. |
| [check_links.py](check_links.py) | Checks the links on every published page (`--drafts` adds drafts; or name pages) and prints three lists: dead external links (404/410, host gone), each with the newest Wayback Machine copy to swap in; links it couldn't judge (403s, timeouts, redirects to a front page; mostly sites that block scripts); and links inside the site to files that don't exist, matched case-sensitively as the servers do. `--save` also has the Wayback Machine capture live links it has no copy of. That is paced to stay under the Archive's rate limit, so run it on one post at publish time rather than the whole site. Changes no files. |
| [bump_modified.py](bump_modified.py) | Not run by hand: [.githooks/pre-commit](.githooks/pre-commit) runs it on every commit, once turned on per clone with `git config core.hooksPath .githooks`. Sets the Modified date to today on each published page the commit really changes, and stages that into the same commit. "Really" means more than three words touched in one spot, counting visible text and `alt`/`title`/`data-*` values (film and book entries live in `data-*`). So typo fixes, markup and `<head>` edits never bump a date. Drafts, the publishing commit, pages published today, and a date set by hand are left alone too. A page that also has unstaged edits is named and skipped, since re-staging it would commit those edits. More than ten qualifying pages in one commit looks like a site-wide edit, so none are dated; `MODIFIED_BULK_OK=1 git commit` dates them anyway. `git commit --no-verify` skips it. It never blocks a commit. |
| [checklist_pdf.py](checklist_pdf.py) | Turns a post's lists into a printable two-column PDF checklist. A page opts in with `data-checklist="media/…/name.pdf"` on the `<h2>` whose section becomes the checklist (path relative to the page). Each `<h3>` becomes a section, an `<li>` holding its own list becomes a group heading, and every other `<li>` becomes a checkbox showing its `<b>` name plus the first sentence after it, so write the specifics first and the why after. `<li data-no-checklist>` (advice, not something to get or do), notes (an `<li>` starting with `<i>`) and anything outside a list are left out. `<h3 data-checklist-write-in>` gives each item in that section two blank lines to write on (the nearest pharmacy's name and address, say). Amount tags (`<span class="qty">`), climate tags and `data-climate` on items and spans (see "Household checklists") are kept, so the PDF shows every climate and the HTML twin shows the reader's. A climate sentence that opens right after a period counts as the next sentence, so it stays out of the item's checklist line. Beside the PDF it writes the same checklist as `name.html`, which loads `js/household.js` for personalized printing; the PDF itself is printed without the script, so it keeps the static amounts. [.githooks/pre-commit](.githooks/pre-commit) runs it with `--staged`: when a staged page's checklist differs from `HEAD`, it rebuilds the PDF and HTML from the staged copy and stages both into the same commit. By hand: `python3 checklist_pdf.py thoughts/foo.html`. Prints with headless Google Chrome or Chromium (external tool); without one the commit goes through and the old PDF stays. It never blocks a commit. |
| `knowledge/media/*/lister.py` | Regenerates `image_widths_heights.json` for the image-gallery pages (`vibes.html`, `nostalgicimages.html`). Needs `pillow` + `pillow-heif`. |

Note: despite the helper, `knowledge/books.html` is currently maintained by hand.

### Kobo highlights -> books.html

The Kobo stores highlights as Adobe Digital Editions annotation XML, one
`.annot` file per book under `Digital Editions/Annotations` on the device.
Copy them off over USB into `knowledge/media/books/annotations/`, then:

```
python3 knowledge/from_kobo.py knowledge/media/books/annotations/BOOK.annot --order reading --copy
```

`--copy` puts the output on the clipboard (macOS `pbcopy`) indented 4 spaces, so
it drops straight into a `<p>` in `books.html`; `-o FILE` writes to a file
instead, and with neither it prints to stdout (the summary goes to stderr, so
piping stays clean). Other flags: `--order reading` sorts by position in the
book, worth using because the Kobo writes its file roughly by date rather than
in reading order; `--dedupe` drops passages highlighted twice; `--indent N`
changes the indent. Several files can be passed at once, which adds a
`<!-- Title - Author -->` comment above each book's quotes.

Highlight text is re-escaped for HTML on the way out, and whitespace inside a
passage is collapsed to single spaces. Bookmarks (a saved place rather than a
selection) carry no `<text>` element and so drop out. Typed notes, if you ever
make them, live in a separate `<content>` element and are currently discarded.

## Pages that break the mold

A handful of pages skip `css/main.css` entirely and carry self-contained inline
`<style>` and `<script>` — they are apps, not essays. Treat each as its own
world; edits there don't generalize.

- `404.html` — snake, but the snake is a peloton: a cyclist collects pills and
  each one adds a rider behind them and shortens the tick interval, so the
  growth is the hazard. Uses `css/main.css` plus a handful of extra tokens
  declared inline. Two rules to preserve when editing: every asset path must be
  **root-absolute** (`/css/main.css`), because this page is served for missing
  URLs at any depth; and the game must not capture arrow keys or swipes until
  the visitor presses Start, so anyone who just wants to leave can still scroll
  and read.
- `knowledge/books.html`, `knowledge/film.html` — card grids with search/sort
  controls. Data lives inline as hidden `<article data-*>` elements that the
  page's script reads and renders. Both files carry a "HOW TO ADD" comment block
  documenting the record format; follow it. `knowledge/add_book.py` and
  `knowledge/add_film.py` append records to them; `knowledge/film-bookmarklet.html`
  (not linked from the site map) installs a bookmarklet that reads a Letterboxd
  film page and copies the matching `add_film.py` command, which fetches the
  600×900 poster. The installed bookmark is only a loader; the logic lives in
  `knowledge/film-bookmarklet.js`, which it pulls from the live site cache-busted
  on each click, so editing that file updates the bookmarklet without
  reinstalling it. Stdlib Python, run by hand — not a build step.
- `knowledge/vibes.html`, `knowledge/nostalgicimages.html` — image galleries fed
  by a generated `image_widths_heights.json`.
- `experiences/map.html` — interactive SVG travel map over `media/worldmap.svg`,
  with place data in a delimited template literal.
- `knowledge/factorytours.html` — a full-window map and database of
  factory tours, drawn on a canvas from a basemap stored in the repo. It has its
  own section below: "Factory tours map".
- `research/media/fabs*/` — small standalone games and simulations (LOTO,
  interlocks, valve, lot prioritization, robot) that posts link out to rather
  than embed.
- `research/kowloon.html` — an interactive 3D model of Kowloon Walled City, and
  the one page here that comes out of a build step. The page and everything in
  `research/media/kowloon/` (five pages' scripts, data and pictures) are the
  output of a Vite project kept outside this repo, so don't edit them here: the
  next build overwrites them. That project's README says how to publish.
  `research/kowloon/index.html` is written by hand: it sends the model's old
  address on to the new one, and isn't part of the build.
- `knowledge/links.html` (~844 KB) — the largest page; a flat reverse-chronological
  archive grouped by `<h2 id="month_year">`.
- Explainers (`knowledge/powergrid.html`, …) — full-screen interactive models.
  Unlike the pages above they share a shell; see the next section.

## Explainers

Explainers are the interactive subsection of Knowledge: a full-screen live model
(usually 3D) with the prose in a drawer beside it, where clicking something in
the model opens the topic that explains it. The first is
[knowledge/powergrid.html](knowledge/powergrid.html), an interactive U.S. power
grid. On the site map they are listed in their own group under Knowledge,
`<h3 id="knowledge_explainers">Explainers</h3>`; publishing one is the usual
four-file change with its `<li>` added there.

They break the article mold on purpose, but every explainer is built from the
same pieces, so a new one starts from a known shape rather than from scratch:

```
knowledge/<name>.html      The page: app chrome, every topic as hand-written HTML, page CSS.
knowledge/media/<name>/    Its scripts: model, 3D scene, widgets, main (wiring + clock).
css/explainer.css          Shared shell styles and --xp-* tokens; loaded after main.css.
js/explainer.js            Shared shell behavior (global Explainer, no dependencies).
js/vendor/three/           three.js as a classic script, if the explainer is 3D.
```

**Every explainer works opened straight from disk** (`file://`), like the rest
of the site: no server, no build. That is why everything is a classic
`<script>`, never an ES module: browsers refuse to load modules from `file://`.
Each file wraps itself in a function and publishes what it shares on a global
(`Explainer`, `THREE`, and one namespace per explainer, e.g. `PowerGrid.sim`).

### The page format

- **Head:** the usual inline flash-free theme script, then a second small
  inline script that adds `html.xp-booting` (which hides the article while the
  model loads, with an 8-second backstop that reveals it anyway), `main.css` then
  `explainer.css`, and any page-specific tokens in an inline `<style>`.
- **Body ends** with plain `<script src>` tags: `theme.js` (the D/L toggle),
  `js/explainer.js`, then the explainer's own files with `main.js` last. No
  `toc.js`: there is no long scroll to track, and the Explore menu replaces the
  Contents list. `main.js` loads three.js and the 3D scene itself, by inserting
  script tags, and only once it has seen that WebGL works.
- **Prose** lives in the page, not in JavaScript, so it stays hand-editable and
  readable without scripts: one `<section class="xp-topic" id="…">` per topic
  inside `#xp-library`, which sits in the drawer, `<aside id="xp-drawer">`.
  Section attributes the shell understands:
  - `id`: the topic's anchor; `#id` deep-links to it and the back button works.
  - `data-title`: its name in the menu and breadcrumb.
  - `data-group`: its menu group; groups appear in order of first use.
  - `data-next`: the topic suggested at the end, and in reverse the
    "Previous" link of the topic it names (a topic nobody names gets the one
    before it on the page). Chaining these gives a guided tour (in powergrid, the "From plant to plug" group follows electricity from
    generator to outlet).

  A page can add its own `data-*` hooks. powergrid uses `data-focus` (where the
  camera flies), `data-voltage="on"` (colour the wires by voltage while open),
  and `data-run` on buttons (start a scenario).
- **Interactive figures** are empty placeholders, `<div class="xp-figure"
  data-widget="name">`, that the page's script mounts when the topic opens and
  destroys when it closes, so only what is on screen runs.
- **App-only chrome** (stage, HUD, controls) carries `.xp-only`; anything meant
  only for the plain article carries `.xp-article-only`.

### Progressive enhancement

Without JavaScript or WebGL an explainer is an ordinary main.css article: every
topic in order under a normal Home / title / postmeta header. `explainer.css`
hides `.xp-only`, `[data-widget]` and `[data-run]` until `js/explainer.js` stamps
`html.xp-ready`. The page's boot code loads three.js and builds its 3D scene
*before* calling `Explainer.init()`, and removes `xp-booting` whichever way it
goes, so a failure anywhere leaves the article readable. Keep that order. To check the fallback, load the page in an `<iframe sandbox="allow-same-origin">`,
which blocks its scripts.

### The shell API (`js/explainer.js`, global `Explainer`)

- `Explainer.init({ onOpen(id, section, prevId), onClose(id) })` returns
  `{ open(id), close(), current, sections, byId }`. It builds the Explore menu
  (with a filter box) from the sections, adds a "← Contents" button to the
  drawer header that reopens it, shows one topic at a time, keeps
  `location.hash` and history in sync, opens topics from any `<a href="#id">`
  or `[data-open="id"]`, and closes on Escape.
- `Explainer.cssVar(name)`, `.onThemeChange(cb)` and `.isDark()` help canvas
  drawing follow the theme.

On screens 900px and narrower the drawer becomes a bottom sheet.
`#theme-toggle` is moved into the top bar, and the drawer header leaves room for
it.

### Tokens, charts and colour

The site-wide rule holds: no hard-coded colours in the UI. `explainer.css` adds
`--xp-*` tokens (panels, secondary ink, chart grid and axis, status colours) in
the same three theme blocks as `main.css`, and a page adds its own the same way
(powergrid's `--pg-*` technology colours). Canvas widgets read tokens at draw
time with `cssVar()`; DOM swatches use `var(--…)` so they follow the toggle for
free. Categorical chart colours were chosen with a colour-blindness validator,
and the *order* of neighbors in a stack matters as much as the hues. Keep to
eight hues plus a grey "Other", one y-axis per chart, and status colours (good,
warning, critical) paired with an icon and a word. A 3D scene may use its own
naturalistic colours and day/night lighting; the panels around it follow the
theme.

### three.js (vendored)

The one deliberate exception to "no JS libraries on content pages".
`js/vendor/three/` holds three.js r186 (npm `three@0.186.1`) as classic scripts
that define a global `THREE`: `three.global.js`, `OrbitControls.global.js` and
`BufferGeometryUtils.global.js` (which attach `THREE.OrbitControls` and
`THREE.BufferGeometryUtils`), plus `LICENSE` (MIT). Nothing loads from a CDN.

three.js stopped publishing a classic build in r160, so
[js/vendor/three/to_global.py](js/vendor/three/to_global.py) makes one from the
npm package: it wraps each ES module in a function and turns its import line
and export list into plain variables, leaving the library code itself
unchanged. It is a stdlib helper run by hand when upgrading, not a build step;
its docstring has the steps (download the tarball, check its sha512 against the
registry's `integrity`, extract, run). Re-test every explainer after an
upgrade: recent releases removed `PCFSoftShadowMap` and deprecated `Clock`, for
example. three.js no longer ships minified builds either; the ~2.1 MB file
compresses to ~420 KB over the wire.

### Checking

Open the `.html` file in a browser; that's all an explainer needs. Keep each
explainer's model free of the DOM and three.js (powergrid's `sim.js`) and let it
also export itself to node (`module.exports` when `module` exists), so it can be
`require`d and sanity-checked from the command line. powergrid's fleet was
calibrated that way, until a representative year reproduced the real 2025 U.S.
generation mix to within about a point.

### powergrid specifics

- `sim.js`: the model (an island grid about an eighth of the lower 48, with the
  national fleet mix), market clearing, frequency dynamics, the scenario recipes
  with their timed captions ("beats"), and the sourced reference numbers behind
  the charts. Its numbers also appear in the prose, so when EIA, Lazard or PJM
  publish a new year, update both places and the Sources topic.
- `scene.js`: the diorama: terrain, plants, lines and towers, flow particles,
  weather, labels, picking and camera framings (`VIEWS`). Loaded by `main.js`
  after three.js.
- `widgets.js`: every chart and calculator, registered by `data-widget` name.
- `main.js`: the clock, the HUD and controls, scenario playback, and the wiring
  between topics, scene and widgets.
- **New scenario:** append to `SCENARIOS` in `sim.js` (weather, outages, beats),
  then add an `sc-<id>` topic with a `data-run="<id>"` button.
- **New topic:** add a section; give it `data-focus` (a key in `scene.js`'s
  `VIEWS`) to aim the camera.

### blockchain specifics (draft: `knowledge/draftblockchain.html`)

A live peer-to-peer network keeping a real, tiny blockchain. Its scripts live in
`knowledge/media/blockchain/` (named without the `draft` prefix, so publishing
is only the usual `git mv` of the page):

- `wordlist.js`: the 2,048-word BIP-39 English list as a classic script (a
  `.txt` can't be fetched from `file://`). Its header records the SHA-256 of
  the original file.
- `crypto.js`: SHA-256/512, RIPEMD-160, Keccak-256, HMAC, PBKDF2, secp256k1
  and ECDSA (RFC 6979), Base58Check and Bech32 addresses, BIP-39 and BIP-32,
  and Bitcoin-style 80-byte headers with a midstate nonce search. Written for
  teaching: not audited, not constant-time.
- `model.js`: 14 nodes, gossip with per-hop delays, UTXO transactions with real
  signatures, proof-of-work mining (a miner's turn is drawn from its hash share,
  then a valid nonce is found for real), a simplified Ethereum-style proof of
  stake, and the scenarios, written as generator scripts that `yield` story
  beats and waits. Exports to node.
- `scene.js`, `widgets.js`, `main.js`: as in powergrid. `main.js` sets
  `Blockchain.app = { model, scene, ctx }` for poking at from the console.

Check it from the command line by `require`-ing `crypto.js` and `model.js`:
compare hashes, keys and signatures against node's `crypto` module and the
BIP-39/BIP-32 test vectors (Bitcoin's genesis header must hash to
`000000000019d668…`), and run the model with a fixed `seed` through every
scenario, asserting that canonical blocks stay valid and that the coin supply
equals the genesis allocation plus one block reward per block. Facts and
figures in the prose (hash rate, staking totals, gas limit, court cases) are
dated October 2026 and cited in its Sources topic; the mining-pool shares are
also hard-coded in `widgets.js` (`REG.pools`).

### transistors specifics

How a MOSFET is made, step by step from sand to a tested package, with the
cross-section after every step; the device physics; measurement; scaling; and a
lab. Its scripts live in `knowledge/media/transistors/`. Unlike the other explainers
its main stage is 2D, so the app runs without WebGL: the head script stamps
`xp-booting` unconditionally, and only the 3D scenes fall back to a note.

- `physics.js`: the model. `mosCap` solves 1D Poisson–Boltzmann exactly for
  a MOS capacitor (surface potential, band diagram, charges, LF/HF C–V);
  `device` is an EKV-style compact model with mobility, velocity saturation,
  series resistance and short-channel effects from the natural length of
  planar, FinFET and GAA bodies; plus gate leakage, implant profiles,
  Deal–Grove, lithography, yield, and the scaling data (`CHIPS`, `NODES`,
  `CLOCKS`). `PRESETS` are one NMOS per era; their doping or work function was
  tuned to each era's off current, after which drive currents land within about
  15% of Intel's published 90, 45 and 22 nm figures. `asType(params, 'p')`
  makes the matching PMOS. Exports to node.
- `process.js`: the flow. `STEPS` (54) each carry the tool, conditions, the
  inline check, a caption, the drawer `topic` that explains it, and either
  `set` (flags for the cross-section) or `station` (a 3D scene). `geometry()`
  turns the flags into polygons in nanometres from one table of dimensions,
  `DIMS.schematic` or `DIMS.true` (a 90 nm-class process), which is how the
  *True scale* toggle works. Exports to node.
- `xsection.js`: the SVG stage. Process view (shapes in nm under one
  transform, labels and annotations in screen pixels, pan/zoom) and device view
  (a biased transistor or MOS capacitor with depletion, inversion and moving
  carriers from `physics.js`).
- `scene.js`: three.js stations for the wafer, test and packaging steps, and
  one model per transistor generation (`arch-*`). *Cut open* rebuilds each
  model as its back half, so cut faces are real capped solids.
- `widgets.js`: every chart and calculator; `main.js`: modes, step card, dock,
  and the wiring between topics and stage. A visit with no topic in the URL
  opens `#overview` (stamped with `replaceState`, so the back button returns
  there) with the stage on step 1.
- **Topic attributes:** `data-step` (process mode at that step), `data-device`
  (`mosfet` or `moscap`, with optional `data-preset` and `data-bias`, e.g.
  `vg:vdd,vd:0.05`; `vt`, `vdd` and `vfb` are understood), or `data-arch`.
  The same `data-step`, `data-bias` and `data-arch` on links or buttons inside
  a topic move the stage without changing topic. Step links are written
  `<a data-step="…">` with no `href`; `main.js` gives them `tabindex` and
  `role="button"` so they work from the keyboard.
- **Stepping with a topic open:** the arrows, play and timeline take the
  drawer along to each step's own topic only when the open topic is one of
  those (`STEP_TOPICS`). A topic that just borrows a step for its picture
  (the overview, the toolbox, CMOS) stays open while the stage moves.
- **New step:** add it to `STEPS` with its flags, teach `geometry()` to draw
  them, and name its topic. Check from node that every step builds at both
  scales with no NaNs (`geometry(stateAt(i), DIMS[k], STEPS[i])`).

Recent facts in the prose (TSMC N2 and A16, Intel 18A, high-NA EUV, Nvidia
Rubin) are dated October 2026 and cited in its Sources topic.

### cameraskills specifics

A course in one camera (a Fujifilm X-T30 III with the XC 13-33mm kit lens) and
in street, travel and family photography with it. Its scripts live in
`knowledge/media/cameraskills/`. It is unlinked from the site map for now, and
it was designed, written and built by Claude Fable 5.2 (High); the page says so
in its About topic.

The stage has two modes, picked by the open topic's `data-stage`:

- `body`: a 3D model of the camera. Every control is a clickable part with a
  label; clicking one opens the topic that explains it.
- `world`: a virtual viewfinder on a small town (street, square, park, living
  room). What it shows is the photograph the current settings would take.

The files:

- `optics.js`: the model. The sensor, stops in thirds, the lens (its widest
  aperture between 13 and 33 mm is interpolated, since Fujifilm publishes only
  the ends), field of view, depth of field, hand-shake and subject-blur
  estimates, noise, the film-simulation looks, and `resolveExposure`, which is
  what the camera does in P, A, S and M with or without Auto ISO. No DOM;
  exports to node.
- `body.js`: the camera, built from primitives in centimetres, with dial faces
  drawn on canvases. `part(id, name, topic, view, anchor, normal, objs, anim)`
  registers a control; `topic` must be a section id in the page.
- `world.js`: the town and its people, in metres. Everything that moves is a
  pure function of time, so the renderer can sample several instants inside
  one exposure. `LIGHTS` holds the light presets, each with the EV at which
  mid-grey is correctly exposed. Lights that a preset doesn't use stay in the
  scene at zero intensity: a constant light count means changing the light
  never recompiles shaders.
- `scene.js`: one WebGL canvas for both modes. In `world` mode each frame
  renders the scene in linear light with depth, blurs it by the lens's blur
  disc (depth of field), repeats that across the exposure with the camera
  nudged along a hand-shake path (motion blur and shake), then develops it:
  exposure, white balance, sensor clipping and noise, tone curve, film
  simulation. A small read-back a few times a second is the light meter; another
  is the histogram. `stage.step(n, dt)` advances frames by hand.
- `widgets.js`: the figures in the drawer. `main.js`: the presets (`SHOTS`),
  the dock, the read-outs drawn over the picture, the photo review, the
  practice prompts, and the wiring. `CameraSkills.app = { stage, S, SHOTS,
  applyShot, look }` is there for the console.
- `exif.js`: reads the shooting settings out of a JPEG (the standard Exif
  tags, plus the film simulation and the camera's own blur, focus and exposure
  warnings from Fujifilm's maker note, following ExifTool's tag table). No DOM;
  exports to node.
- `practice.js`: the gallery (filter, sort, lightbox, and the strip of
  photographs at the foot of each lesson), "add your photo" on the practice
  cards (settings from `exif.js`, a histogram measured from a small canvas
  copy, and a first look; the file is read in the browser and never sent
  anywhere), and the simulator missions.
- `photos/`: the 32 gallery photographs, about 1100 px on the long edge, 8 MB
  in all. Every one is public domain or Creative Commons, from Wikimedia
  Commons, and credited in the page with its licence and a link to its source.
  **Do not add a photograph that is not one of those**, and do not hot-link.

Page hooks, beyond the shell's own:

- **Topic attributes:** `data-stage` (`body` or `world`; neither leaves the
  stage alone), with `data-part` and `data-view` for the camera, or `data-shot`
  (a key in `SHOTS`) for the viewfinder.
- **Inside a topic:** any button with `data-shot` applies that preset, usually a
  partial one (just a pose, or just one setting); `<a data-part>` points at a
  control; `<ol class="cs-walk">` becomes a step-by-step walkthrough whose
  `<li data-part>` or `<li data-shot>` steps drive the stage.
- **Practice shots** are `<article class="cs-shot" id="shot-…" data-title>`
  holding a `.cs-goal` paragraph and a `ul.cs-check`. `main.js` adds the
  optional settings form, the button that copies a critique prompt built from
  those, and a done box kept in `localStorage`. `data-try` names a preset to
  rehearse in the simulator. `data-expect` says what the brief asks of the
  settings (`speed>=1/250 focal<=23 aperture>=7.1 comp<=-0.33`), which the
  first look compares with the photo's own. There is no API call anywhere: the
  prompt is pasted into Claude by hand, with the photo.
- **Gallery photographs** are `<figure class="cs-ph" id="ph-…">` inside
  `#cs-gallery`, with `data-kind` (street, travel, people, movement, light),
  `data-year`, `data-by` ("Surname, Given", for sorting) and `data-lessons`
  (topic ids, most relevant first). The caption holds the title, photographer
  and year, a note on what to notice, and the credit line. A lesson needs no
  markup of its own: any topic named in a `data-lessons` gets an "In real
  photographs" strip. The comment above the gallery in the page lists the
  steps for adding one.
- **Missions** are `<article class="cs-mission" id="m-…">` (brief and hint)
  in the page, with their starting preset and checks under the same id in
  `MISSIONS` in `practice.js`. A check is a label and a function of the
  snapshot taken with the picture; `snapshot.census` lists everyone in the
  frame and `stage.world.project([x, y, z])` says where a point in the world
  lands in the picture.

- **New preset:** add to `SHOTS`. `look(px, py, pz, tx, ty, tz, f)` stands the
  photographer at a point, aimed at another, zoomed to `f` mm. `time` and
  `paused` stage a moment.
- **New control on the camera:** build it in `body.js`, register it with
  `part(...)`, and name its topic.
- **New mission:** write the card, add its entry to `MISSIONS`, then check
  from the console that it fails from its starting preset and passes with a
  correct solution (`CameraSkills.practice.start(id)`, change things with
  `CameraSkills.app.applyShot({...})`, `stage.step(60)`, then
  `CameraSkills.practice.judge(stage.world.capture().shot)`). Thresholds that
  depend on the rendered picture (how bright a face came out, how dark a night
  is) have to be measured, not guessed.

Check the model from node (`require` `optics.js`: sunny-16 should come out as
f/16 at about 1/ISO, and `resolveExposure` should return `error: 0` across
EV 3 to 15 in A mode with Auto ISO; `exif.js` should agree with the metadata
Wikimedia Commons reports for any original Fujifilm JPEG there). Check the
pictures in a browser: open every `data-shot` preset once, since a camera
position that looked fine on paper can put a lamp post through someone's head.
Two things to know when checking over a local web server: the scripts are
loaded by `main.js`, and browsers cache them, so a reload can run an old copy
(open from disk, or disable the cache); and open at least one indoor or night
lesson directly by its `#hash`, since those are the ones whose first frame
has no sun (the shadow map must still be drawn once, see `scene.js`).

The camera's controls, menu names and specifications follow Fujifilm's owner's
manual and specification sheet for the X-T30 III, checked November 2026 and
cited in the page's About topic.

### bsl4 specifics

A biosafety level 4 lab that can be taken apart, walked through and broken. Its
scripts live in `knowledge/media/bsl4/`. Claude Opus 5.6 researched, designed and
built it; the page says so at the top and in its "How This Page Was Made" topic.
The building is invented: its layout follows the U.S. rules and its numbers sit
inside published ranges.

- `sim.js`: the model. Rooms joined by doors, ducts and leaks, each holding its
  own pressure; fans, dampers, the supply interlock, power, breathing air and
  door interlocks. Exports to node.
- `kit.js`, `dioramas.js`: 3D parts (equipment, people, ducts), and the two side
  worlds, the four levels side by side and the viruses to scale.
- `scene.js`: the building, the camera views (`VIEWS`), clickable things and
  labels (`THINGS`), and the overlays.
- `story.js`: the 14-step walk in and out and the seven drills, as data: a
  camera view, what is shown, and what happens. **The captions are not here.**
  They are the numbered list in each topic, so the article and the animation
  can't drift apart; the number of steps must match the number of list items.
- `land.js`: coastlines for the map of labs.
- `widgets.js`, `main.js`: as in powergrid. `main.js` sets `BSL4.app` for poking
  at from the console.

Widgets read their facts from tables in the page (`#level-table`, `#quiz-table`,
`#agent-table`, `#labs-table`, `#incident-table`, and the lists in `#routes`), so
correct a fact there, not in `widgets.js`. On a topic, `data-focus` picks the
camera view, `data-select` the thing outlined and `data-show` the overlays; a
button's `data-run` plays a sequence.

Check the model by `require`-ing `sim.js`: with one exhaust fan off, no pressure
should move; with both off, the lab must stay below zero with the interlock and
go above it without. Facts are dated December 2026 and cited in the Sources
topic. The Bundibugyo outbreak figures and the lab list will age first.

## Factory tours map

`knowledge/factorytours.html` is a map of factory tours around the world with a
searchable, filterable list beside it. It uses `css/main.css` for the base
tokens, adds its own `--ft-*` tokens and layout inline (declared three times,
like every token on the site), and keeps its scripts in
`knowledge/media/factorytours/`:

| File | Role |
| --- | --- |
| `basemap.js` | Country outlines, state lines, lakes and city labels as one generated data file (~870 KB, ~540 KB gzipped). Never edited by hand. |
| `build_basemap.py` | Regenerates `basemap.js` from Natural Earth GeoJSON. Stdlib Python, run by hand, and only when the basemap itself should change; its docstring lists the four layers to download. |
| `map.js` | The map: a `<canvas>` in Web Mercator with pan, zoom, clustering, labels and hit-testing. No tiles and no library. Global `FactoryTours.createMap`. |
| `app.js` | Everything else: reads the tours out of the page, builds search, filters, list, detail pane, and keeps the address bar in step. |

**The page is the database.** Each tour is an `<article class="ft">` between the
`TOURS:START` / `TOURS:END` comments, with its facts in `data-*` attributes and
ordinary markup. The "HOW TO ADD A TOUR" comment above them documents the
format; follow it, or let `knowledge/add_tour.py` write the block. Run
`python3 knowledge/add_tour.py --check` after editing by hand. Order in the
file does not matter.

**Without scripts it is an ordinary article**: heading, the About section, then
every tour in full. A small inline script in `<head>` adds `ft-on` to `<html>`
before first paint to switch to the app layout, and removes it again if
`app.js` has not set `ft-ready` within six seconds, so a failed script load
falls back to the article instead of a blank window.

**Markers.** Colour and pictogram say what a place makes (`--ft-c-<industry>`
tokens in the page, `GROUPS` in `app.js`), shape says the kind of visit (circle
factory, square museum, diamond former plant), and a hollow dashed marker is a
tour that is paused or closed. Colour never carries the meaning alone, because
any two markers can end up side by side. Adding an industry touches four
places: the token (three theme blocks), `GROUPS` in `app.js`, `INDUSTRIES` in
`add_tour.py`, and the "HOW TO ADD A TOUR" comment.

**State.** Filters live in the query string (`q`, `i`, `k`, `open`, `free`,
`walkin`, `ages`, `c`, `my`, `sort`, `near`) so a view can be shared; the open
tour is the `#id`, and `#about` opens the About pane. "Want to go" and "Been"
marks are in `localStorage` under `factorytours.marks`. A position from "use my
location" is held in memory only and never written to the address bar.

**Nothing is fetched from another site on load.** The exceptions all wait for a
click: a video's player is created (from `youtube-nocookie.com` or
`player.vimeo.com`) only when the visitor presses Play, "Directions" opens
Google Maps in a new tab, and "Suggest a tour" / "Report a problem" open a
prefilled GitHub issue on this repo.

**If the page is ever renamed**, change the "Report a problem" link in `app.js`
too: it is built from `https://nomagicpill.site/knowledge/factorytours.html`.
`add_tour.py` finds the page under either `factorytours.html` or its old draft
name.

## Third-party services

Kept to a minimum, and deliberately so:

- **Google Analytics** (`G-BRDHSW3GG3`) — only on `index.html` and
  `indexold.html`, not on content pages.
- **Substack embed** — one `<iframe>` on the homepage for subscriptions.
- No fonts, CDNs, analytics, or JS libraries are loaded on content pages. Keep it
  that way; images are downloaded into `media/` rather than hot-linked (see
  `add_book.py`'s comment about having no runtime dependency on Open Library).
  The one exception is explainers, which load three.js, and only from the copy
  committed in `js/vendor/three/`, never from a CDN.
- **Click-to-load embeds** — the factory tours map creates a YouTube or Vimeo
  player only when a visitor presses Play on a video; nothing is requested from
  either before that. See "Factory tours map".
