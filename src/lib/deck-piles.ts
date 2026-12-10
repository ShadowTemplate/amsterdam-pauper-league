// Packs a deck section into "piles" of overlapping cards, like MTGGoldfish's
// visual view. Shared by the deck page (HTML) and the downloadable deck image
// (canvas), so both show the cards in the same piles.

/** A column ("pile") shows at most this many cards. */
export const PILE_SIZE = 4;

export interface PileEntry<T> {
  item: T;
  copies: number;
}

export interface Pile<T> {
  entries: PileEntry<T>[];
  total: number;
}

/**
 * Packs cards into piles of exactly PILE_SIZE cards (only unavoidable leftovers make a
 * smaller pile). A card's copies are never split over two piles unless it has more copies
 * than a pile holds (e.g. basic lands). Cards are matched by size - 3+1, 2+2, 2+1+1,
 * 1+1+1+1 - and piles keep the deck's order by their first card.
 */
function packWhole<T>(items: T[], quantity: (item: T) => number): Pile<T>[] {
  const chunks: (PileEntry<T> & { order: number })[] = [];
  for (const item of items) {
    let left = quantity(item);
    while (left > 0) {
      const copies = Math.min(left, PILE_SIZE);
      left -= copies;
      chunks.push({ item, copies, order: chunks.length });
    }
  }
  const ofSize = (size: number) => chunks.filter(chunk => chunk.copies === size);

  const piles: (PileEntry<T> & { order: number })[][] = [];
  for (const full of ofSize(PILE_SIZE)) piles.push([full]);

  const ones = ofSize(1);
  for (const three of ofSize(3)) {
    const one = ones.shift();
    piles.push(one ? [three, one] : [three]);
  }
  const twos = ofSize(2);
  while (twos.length >= 2) piles.push([twos.shift()!, twos.shift()!]);
  if (twos.length === 1) piles.push([twos.shift()!, ...ones.splice(0, 2)]);
  while (ones.length) piles.push(ones.splice(0, PILE_SIZE));

  return piles
    .map(entries => entries.sort((a, b) => a.order - b.order))
    .sort((a, b) => a[0].order - b[0].order)
    .map(entries => ({
      entries: entries.map(({ item, copies }) => ({ item, copies })),
      total: entries.reduce((sum, entry) => sum + entry.copies, 0),
    }));
}

/** Plain sequential fill in deck order: every pile holds exactly PILE_SIZE cards (the last may be short). */
function packSequential<T>(items: T[], quantity: (item: T) => number): Pile<T>[] {
  const piles: Pile<T>[] = [];
  for (const item of items) {
    let left = quantity(item);
    while (left > 0) {
      let pile = piles[piles.length - 1];
      if (!pile || pile.total >= PILE_SIZE) {
        pile = { entries: [], total: 0 };
        piles.push(pile);
      }
      const chunk = Math.min(left, PILE_SIZE - pile.total);
      const last = pile.entries[pile.entries.length - 1];
      if (last && last.item === item) last.copies += chunk;
      else pile.entries.push({ item, copies: chunk });
      pile.total += chunk;
      left -= chunk;
    }
  }
  return piles;
}

/**
 * Keeps a card's copies together when that costs no extra pile; otherwise falls back to filling
 * piles of exactly PILE_SIZE in order, splitting a playset where needed, so the grid stays even.
 */
export function buildPiles<T>(items: T[], quantity: (item: T) => number): Pile<T>[] {
  const whole = packWhole(items, quantity);
  const total = items.reduce((sum, item) => sum + quantity(item), 0);
  return whole.length > Math.ceil(total / PILE_SIZE) ? packSequential(items, quantity) : whole;
}
