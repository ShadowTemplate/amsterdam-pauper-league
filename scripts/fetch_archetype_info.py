#!/usr/bin/env python3
r"""
Fetch the mana colors and the representative ("key") card of every archetype the
league has seen, from the Pauperformance Academy (https://pauperformance.com),
which is where the archetypes are curated. Writes:
  - data/archetype_info.json: archetype name -> {mana, card, preview}
  - the card's art crop to public/scryfall/art/{scryfall_print_id}.jpg, which the
    shareable event image draws in the same diagonal frame the Academy uses

Only archetypes that appear in src/lib/data/events/*.ts are kept. An archetype
the Academy doesn't know, or one without a representative card, is simply
left out of the card part (the event image then shows no picture for it).

Idempotent: art already on disk is not downloaded again; the JSON is rebuilt
from the Academy every run (one small request).

Usage:
  python3 scripts/fetch_archetype_info.py
"""

import json
import re
import sys
import time
from pathlib import Path

import requests

SOURCE_URL = "https://pauperformance.com/data/archetypes.json"
EVENTS_DIR = Path("src/lib/data/events")
OUTPUT_FILE = Path("data/archetype_info.json")
ART_DIR = Path("public/scryfall/art")
HEADERS = {"User-Agent": "AmsterdamPauperLeagueSite/1.0 (+https://amsterdampauperleague.nl)"}
# Same Scryfall CDN etiquette as the other fetchers: don't hammer it.
REQUEST_DELAY = 0.1

ARCHETYPE_RE = re.compile(r'archetype:\s*"((?:[^"\\]|\\.)*)"')
PRINT_ID_RE = re.compile(r"/([0-9a-f]{8}-[0-9a-f-]{27})\.jpg")


def league_archetypes() -> set:
    names = set()
    for f in sorted(EVENTS_DIR.glob("*.ts")):
        for m in ARCHETYPE_RE.finditer(f.read_text(encoding="utf-8")):
            names.add(json.loads('"' + m.group(1) + '"'))
    return names


def download_art(preview_url: str) -> str | None:
    """Download the art crop for a Scryfall 'normal' preview URL. Returns the site path."""
    match = PRINT_ID_RE.search(preview_url)
    if not match:
        return None
    dest = ART_DIR / f"{match.group(1)}.jpg"
    if not dest.exists():
        time.sleep(REQUEST_DELAY)
        resp = requests.get(preview_url.replace("/normal/", "/art_crop/"), headers=HEADERS, timeout=20)
        resp.raise_for_status()
        ART_DIR.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(resp.content)
    return f"/scryfall/art/{dest.name}"


def main():
    print(f"Fetching archetype info from {SOURCE_URL}...")
    resp = requests.get(SOURCE_URL, headers=HEADERS, timeout=30)
    resp.raise_for_status()
    source = {a["name"]: a for a in resp.json()}

    names = sorted(league_archetypes())
    print(f"Found {len(names)} archetypes in the league's events\n")

    info = {}
    missing = []
    failures = []
    for name in names:
        entry = source.get(name)
        if not entry:
            missing.append(name)
            continue
        item = {"mana": [c for c in entry.get("dominant_mana", []) if c in "WUBRG"]}
        card = entry.get("representative_card")
        if card and card.get("preview"):
            try:
                art = download_art(card["preview"])
            except requests.RequestException as e:
                failures.append((name, str(e)))
                art = None
            if art:
                item["card"] = card["name"]
                item["art"] = art
        info[name] = item

    OUTPUT_FILE.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT_FILE.write_text(json.dumps(info, indent=2, ensure_ascii=False, sort_keys=True), encoding="utf-8")

    with_art = sum(1 for v in info.values() if "art" in v)
    print(f"✅ {len(info)} archetypes written to {OUTPUT_FILE} ({with_art} with a card)")
    if missing:
        print(f"ℹ️  Not on the Academy (no mana / card): {', '.join(missing)}")
    for name, err in failures:
        print(f"❌ art for {name}: {err}")
    if failures:
        sys.exit(1)


if __name__ == "__main__":
    main()
