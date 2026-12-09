#!/usr/bin/env python3
r"""
Generate src/lib/data/archetype-info.ts from data/archetype_info.json
(built by fetch_archetype_info.py).

Usage:
  python3 scripts/generate_archetype_info.py
"""

import json
from pathlib import Path
from utils import js_str

INPUT_FILE = Path("data/archetype_info.json")
OUTPUT_FILE = Path("src/lib/data/archetype-info.ts")


def render(info: dict) -> str:
    lines = [
        'import type { ArchetypeInfo } from "@/types";',
        '',
        'export const ARCHETYPE_INFO: Record<string, ArchetypeInfo> = {',
    ]

    for name in sorted(info.keys()):
        entry = info[name]
        fields = [f'mana: [{", ".join(js_str(c) for c in entry["mana"])}]']
        if entry.get("card"):
            fields.append(f'card: {js_str(entry["card"])}')
            fields.append(f'art: {js_str(entry["art"])}')
        lines.append(f'  {js_str(name)}: {{ {", ".join(fields)} }},')

    lines.append('};')
    return "\n".join(lines) + "\n"


def main():
    print("Generating archetype-info.ts from data/archetype_info.json...\n")

    if not INPUT_FILE.exists():
        print(f"❌ {INPUT_FILE} not found - run fetch_archetype_info.py first")
        raise SystemExit(1)

    info = json.loads(INPUT_FILE.read_text(encoding="utf-8"))
    print(f"Found {len(info)} archetypes")

    OUTPUT_FILE.write_text(render(info), encoding="utf-8")

    print(f"\n✅ Wrote {OUTPUT_FILE}")


if __name__ == "__main__":
    main()
