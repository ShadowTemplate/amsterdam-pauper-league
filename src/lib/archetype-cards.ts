// A representative card and the usual colours for each archetype, worked out
// from its decklists.
//
// The representative card is the archetype's most distinctive spell: played
// in many copies across its lists, and in few other archetypes (so Lightning
// Bolt does not stand for every red deck). Lands are left out.
import { CARD_IMAGES } from "@/lib/data/card-images";
import { CARD_TYPES } from "@/lib/data/card-types";
import { getAllDecks, toArchetypeSlug } from "@/lib/decks";
import { getDeckColors } from "@/lib/mana";
import type { ManaColor } from "@/types";

// colours named by the archetype itself: "MonoR", "Rakdos", "Jund"…; lists
// can carry off-colour cards that are only discarded (Sneaky Snacker in
// madness decks), so the name wins when it says the colours
const COLOUR_WORDS: Record<string, string> = {
  azorius: "WU", dimir: "UB", rakdos: "BR", gruul: "RG", selesnya: "GW",
  orzhov: "WB", izzet: "UR", golgari: "BG", boros: "RW", simic: "GU",
  bant: "GWU", esper: "WUB", grixis: "UBR", jund: "BRG", naya: "RGW",
  abzan: "WBG", jeskai: "URW", sultai: "BGU", mardu: "RWB", temur: "GUR",
};
const ORDER: ManaColor[] = ["W", "U", "B", "R", "G"];
function coloursFromName(name: string): ManaColor[] | null {
  for (const word of name.toLowerCase().split(/\s+/)) {
    const mono = word.match(/^mono([wubrg])$/);
    const letters = mono ? mono[1].toUpperCase() : COLOUR_WORDS[word];
    if (letters) return ORDER.filter((c) => letters.includes(c));
  }
  return null;
}

type DeckWithArchetype = ReturnType<typeof getAllDecks>[number];

const decksByArchetype = new Map<string, DeckWithArchetype[]>();
for (const deck of getAllDecks()) {
  const slug = toArchetypeSlug(deck.archetype);
  decksByArchetype.set(slug, [...(decksByArchetype.get(slug) ?? []), deck]);
}

// how many archetypes play each card at all
const archetypesWith = new Map<string, number>();
for (const decks of decksByArchetype.values()) {
  const cards = new Set(decks.flatMap((d) => d.mainDeck.map((c) => c.name)));
  for (const card of cards) archetypesWith.set(card, (archetypesWith.get(card) ?? 0) + 1);
}
const archetypeTotal = decksByArchetype.size;

export interface ArchetypeLook {
  card: string | null;
  image: string | null;
  /** the archetype's colours, WUBRG order */
  colours: ManaColor[];
}

export function archetypeLook(slug: string): ArchetypeLook {
  const decks = decksByArchetype.get(slug) ?? [];
  const named = coloursFromName(decks[0]?.archetype ?? "");
  if (decks.length === 0) return { card: null, image: null, colours: [] };

  const copies = new Map<string, number>();
  for (const deck of decks) {
    for (const { name, quantity } of deck.mainDeck) {
      if (CARD_TYPES[name] === "Land" || !CARD_IMAGES[name]) continue;
      copies.set(name, (copies.get(name) ?? 0) + quantity);
    }
  }
  let best: string | null = null;
  let bestScore = -1;
  for (const [name, n] of copies) {
    const score = (n / decks.length) * Math.log(1 + archetypeTotal / (archetypesWith.get(name) ?? 1));
    if (score > bestScore) [best, bestScore] = [name, score];
  }

  // otherwise the colours most of its lists share
  let colours = named;
  if (!colours) {
    const byColours = new Map<string, { count: number; colours: ManaColor[] }>();
    for (const deck of decks) {
      const c = getDeckColors(deck);
      const entry = byColours.get(c.join(""));
      if (entry) entry.count++;
      else byColours.set(c.join(""), { count: 1, colours: c });
    }
    colours = [...byColours.values()].sort((a, b) => b.count - a.count)[0]?.colours ?? [];
  }

  return { card: best, image: best ? CARD_IMAGES[best].front : null, colours };
}
