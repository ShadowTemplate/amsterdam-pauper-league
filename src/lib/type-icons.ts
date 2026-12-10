// Card type symbols on a 24x24 grid, meant for a 2px round stroke
// (Lucide-style outlines). Plain path strings so both the deck page (SVG) and
// the deck image (canvas Path2D) can draw them.
export const TYPE_ICON_PATHS: Record<string, string[]> = {
  // Sword
  Creature: ["M14.5 17.5L3 6V3h3l11.5 11.5", "M13 19l6-6M16 16l4 4M19 21l2-2"],
  Planeswalker: ["M12 2l3 7 7 3-7 3-3 7-3-7-7-3 7-3z"],
  Battle: [
    "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z",
  ],
  Instant: ["M13 2L4 14h7l-1 8 9-12h-7z"],
  // Potion
  Sorcery: [
    "M10 2v7.53a2 2 0 0 1-.21.9L4.72 20.55a1 1 0 0 0 .9 1.45h12.76a1 1 0 0 0 .9-1.45l-5.07-10.13a2 2 0 0 1-.21-.9V2",
    "M8.5 2h7M7 16h10",
  ],
  // Cog: toothed ring around a hub.
  Artifact: [
    "M12 5a7 7 0 1 0 0 14a7 7 0 1 0 0-14z",
    "M12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5z",
    "M19 12h3M2 12h3M12 19v3M12 2v3M16.95 16.95l2.12 2.12M7.05 16.95l-2.12 2.12M7.05 7.05L4.93 4.93M16.95 7.05l2.12-2.12",
  ],
  // Backpack
  Enchantment: [
    "M4 10a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z",
    "M9 6V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M8 21v-5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v5M8 10h8",
  ],
  Land: ["M8 3l4 8 5-5 5 15H2z"],
  Other: ["M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z"],
};

/** Order of the type counts in the deck footer bar. */
export const TYPE_BAR_ORDER = ["Creature", "Instant", "Sorcery", "Artifact", "Enchantment", "Planeswalker", "Battle", "Land", "Other"];
