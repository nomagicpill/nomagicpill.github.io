#!/usr/bin/env python3
"""Add someone to the People I Want to Talk To page (about/people.html).

Run it with no arguments and it asks for each field, like a form:

  python3 about/add_person.py

Or give the fields as flags. Any you leave out are asked for (press Enter to
skip one):

  python3 about/add_person.py --name "Jane Doe" --url janedoe.com \\
      --twitter @janedoe --about "How they run their research group."

Notes
-----
  • Only the name is required. Leave the website or Twitter blank and that
    cell stays plain or empty.
  • A website without http(s):// gets https:// added.
  • Twitter takes @handle, handle, or a twitter.com / x.com profile link, and is
    written as @handle linking to x.com.
  • The row goes at the bottom of the table, between the PEOPLE markers.
  • The text is escaped, so &, < and > are safe to type. For a link inside
    "about", edit the page by hand afterward.
  • A name already on the page is refused; pass --force to add it anyway.
  • --dry-run prints the row without touching the page.
  • Only the Python standard library is used.
"""

import argparse
import html
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
PAGE = os.path.join(HERE, "people.html")
START = "<!-- PEOPLE:START -->"
END = "<!-- PEOPLE:END -->"


def rel(path):
    """Repo-relative, so messages read the same from any working directory."""
    return os.path.relpath(path, ROOT)


def clean_url(raw):
    """'janedoe.com' -> 'https://janedoe.com'. Blank stays blank."""
    s = raw.strip()
    if s and not re.match(r"^[a-z][a-z0-9+.-]*://", s, re.I):
        s = "https://" + s
    return s


def clean_handle(raw):
    """'@janedoe', 'janedoe', 'https://x.com/janedoe/status/1' -> 'janedoe'."""
    s = raw.strip()
    if not s:
        return ""
    m = re.match(r"^(?:https?://)?(?:www\.|mobile\.)?(?:twitter|x)\.com/@?([A-Za-z0-9_]+)",
                 s, re.I)
    if m:
        return m.group(1)
    s = s.lstrip("@")
    if not re.fullmatch(r"[A-Za-z0-9_]+", s):
        raise ValueError("%r doesn't look like a Twitter handle "
                         "(letters, digits and _ only)." % raw.strip())
    return s


def names_on_page(src):
    """The names already in the table: the first cell of each row, tags stripped."""
    body = src[src.index(START):src.index(END)]
    cells = re.findall(r"<tr>\s*<td>(.*?)</td>", body, re.S)
    return [html.unescape(re.sub(r"<[^>]+>", "", c)).strip() for c in cells]


def build_row(name, url, handle, about):
    esc = html.escape
    name_cell = ('<a href="%s">%s</a>' % (esc(url), esc(name, quote=False))
                 if url else esc(name, quote=False))
    tw_cell = ('<a href="https://x.com/%s">@%s</a>' % (handle, handle)
               if handle else "")
    return ("  <tr>\n"
            "    <td>%s</td>\n"
            "    <td>%s</td>\n"
            "    <td>%s</td>\n"
            "  </tr>" % (name_cell, tw_cell, esc(about, quote=False)))


def ask(label, required=False):
    while True:
        answer = input(label).strip()
        if answer or not required:
            return answer
        print("  (required)")


def main():
    ap = argparse.ArgumentParser(
        description="Add a row to about/people.html. Fields not given are asked for.")
    ap.add_argument("--name", help="their name (required)")
    ap.add_argument("--url", help="their main website")
    ap.add_argument("--twitter", help="@handle, handle, or profile link")
    ap.add_argument("--about", help="what you want to talk to them about")
    ap.add_argument("--force", action="store_true",
                    help="add even if the name is already on the page")
    ap.add_argument("--dry-run", action="store_true",
                    help="print the row; don't touch the page")
    args = ap.parse_args()

    with open(PAGE, encoding="utf-8", newline="") as f:
        src = f.read()
    if src.count(START) != 1 or src.count(END) != 1 or src.index(START) > src.index(END):
        sys.exit("  ! %s needs exactly one %s followed by one %s."
                 % (rel(PAGE), START, END))

    # Ask for whatever wasn't given, but only when someone is at the keyboard.
    interactive = sys.stdin.isatty()
    try:
        name = args.name if args.name is not None else (
            ask("Name: ", required=True) if interactive else "")
        url = args.url if args.url is not None else (
            ask("Website (Enter to skip): ") if interactive else "")
        tw = args.twitter if args.twitter is not None else (
            ask("Twitter handle (Enter to skip): ") if interactive else "")
        about = args.about if args.about is not None else (
            ask("What do you want to talk to them about? ") if interactive else "")
    except (KeyboardInterrupt, EOFError):
        sys.exit("\n  Nothing added.")

    name = name.strip()
    if not name:
        sys.exit("  ! a name is required (--name).")
    try:
        handle = clean_handle(tw)
    except ValueError as e:
        sys.exit("  ! %s" % e)

    if not args.force:
        for existing in names_on_page(src):
            if existing.casefold() == name.casefold():
                sys.exit("  ! %s is already on %s; pass --force to add them again."
                         % (existing, rel(PAGE)))

    row = build_row(name, clean_url(url), handle, about.strip())
    if args.dry_run:
        print(row)
        return

    # The new row goes on its own lines just above the END marker's line.
    cut = src.rfind("\n", 0, src.index(END)) + 1
    with open(PAGE, "w", encoding="utf-8", newline="") as f:
        f.write(src[:cut] + row + "\n" + src[cut:])
    print("  Added %s to %s." % (name, rel(PAGE)))


if __name__ == "__main__":
    main()
