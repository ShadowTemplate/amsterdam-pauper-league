// Renders a shareable, APL-branded picture of a deck on a <canvas> (browser only).
// Colors, fonts and logo usage follow the APL Brand Book (2026). Deliberately has no
// price information - the pilot, their result and the list are the focus.

export interface DeckImageCard {
  name: string;
  quantity: number;
  /** Card type (Creature, Instant, ...); drives the group headers and symbols. */
  type?: string;
  /** Same-origin card image URL; cards without one are drawn as a name placeholder. */
  src?: string;
}

export interface DeckImageData {
  pilot: string;
  archetype: string;
  /** e.g. "#1 / 43". Omitted when the result is unknown. */
  result?: string;
  eventName: string;
  eventDate: string;
  venue: string;
  mainDeck: DeckImageCard[];
  sideboard: DeckImageCard[];
}

const COLOR = {
  purple: "#A37AC9",
  orange: "#FF4E00",
  dark: "#012031",
  light: "#F5F3F4",
  accent: "#D7CF08",
} as const;

const DISPLAY = '"APL Display", "Baloo 2", system-ui, sans-serif';
const MONO = '"Geist Mono", ui-monospace, monospace';

const WIDTH = 2400;
/** Instagram feed: 4:5 portrait (1080 x 1350); drawn at 2x the width of 1080 x 2 = 2160 and scaled from this design width. */
const HEIGHT = 3000;
const OUTPUT_WIDTH = 2160;
const OUTPUT_HEIGHT = 2700;
const MARGIN = 64;
const PANEL_PAD = 44;
const LABEL_INDENT = 14;
const COLUMNS = 7;
const GAP = 24;
const CARD_RATIO = 936 / 672;
/** A column ("pile") shows at most this many cards, like MTGGoldfish piles. */
const PILE_SIZE = 4;

let fontsReady: Promise<void> | undefined;

function loadFonts(baseUrl: string): Promise<void> {
  fontsReady ??= (async () => {
    const faces = [
      new FontFace("APL Display", `url(${baseUrl}fonts/baloo-2-800.woff2)`, { weight: "800" }),
      new FontFace("Geist Mono", `url(${baseUrl}fonts/GeistMono-Regular.ttf)`, { weight: "400" }),
      new FontFace("Geist Mono", `url(${baseUrl}fonts/GeistMono-Bold.ttf)`, { weight: "700" }),
    ];
    await Promise.all(
      faces.map(async face => {
        document.fonts.add(await face.load());
      })
    );
  })();
  return fontsReady;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load ${src}`));
    img.src = src;
  });
}

async function loadLogo(url: string, color: string): Promise<HTMLImageElement> {
  const svg = (await (await fetch(url)).text()).replaceAll("currentColor", color);
  return loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function setFont(ctx: CanvasRenderingContext2D, weight: string, size: number, family: string) {
  ctx.font = `${weight} ${size}px ${family}`;
}

/** Largest font size (<= max) at which `text` fits `maxWidth`. */
function fitSize(ctx: CanvasRenderingContext2D, text: string, weight: string, family: string, maxWidth: number, max: number, min: number) {
  let size = max;
  setFont(ctx, weight, size, family);
  const width = ctx.measureText(text).width;
  if (width > maxWidth) size = Math.max(min, Math.floor((size * maxWidth) / width));
  return size;
}

interface Stack {
  card: DeckImageCard;
  image?: HTMLImageElement;
}

/** Cards of the same name that sit together in one pile. */
interface PileEntry {
  stack: Stack;
  copies: number;
}

interface Pile {
  entries: PileEntry[];
  total: number;
}

/**
 * Packs cards into piles of exactly PILE_SIZE cards (only unavoidable leftovers make a
 * smaller pile). A card's copies are never split over two piles unless it has more copies
 * than a pile holds (e.g. basic lands). Cards are matched by size - 3+1, 2+2, 2+1+1,
 * 1+1+1+1 - and piles keep the deck's order by their first card.
 */
function packWhole(stacks: Stack[]): Pile[] {
  const chunks: (PileEntry & { order: number })[] = [];
  for (const stack of stacks) {
    let left = stack.card.quantity;
    while (left > 0) {
      const copies = Math.min(left, PILE_SIZE);
      left -= copies;
      chunks.push({ stack, copies, order: chunks.length });
    }
  }
  const ofSize = (size: number) => chunks.filter(chunk => chunk.copies === size);

  const piles: (PileEntry & { order: number })[][] = [];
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
      entries: entries.map(({ stack, copies }) => ({ stack, copies })),
      total: entries.reduce((sum, entry) => sum + entry.copies, 0),
    }));
}

/** Plain sequential fill in deck order: every pile holds exactly PILE_SIZE cards (the last may be short). */
function packSequential(stacks: Stack[]): Pile[] {
  const piles: Pile[] = [];
  for (const stack of stacks) {
    let left = stack.card.quantity;
    while (left > 0) {
      let pile = piles[piles.length - 1];
      if (!pile || pile.total >= PILE_SIZE) {
        pile = { entries: [], total: 0 };
        piles.push(pile);
      }
      const chunk = Math.min(left, PILE_SIZE - pile.total);
      const last = pile.entries[pile.entries.length - 1];
      if (last && last.stack === stack) last.copies += chunk;
      else pile.entries.push({ stack, copies: chunk });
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
function buildPiles(stacks: Stack[]): Pile[] {
  const whole = packWhole(stacks);
  const total = stacks.reduce((sum, stack) => sum + stack.card.quantity, 0);
  return whole.length > Math.ceil(total / PILE_SIZE) ? packSequential(stacks) : whole;
}

// Type symbols on a 24x24 grid, drawn with a 2px round stroke (Lucide-style outlines).
const TYPE_ICONS: Record<string, Path2D[]> = {
  // Sword
  Creature: [
    new Path2D("M14.5 17.5L3 6V3h3l11.5 11.5"),
    new Path2D("M13 19l6-6M16 16l4 4M19 21l2-2"),
  ],
  Planeswalker: [new Path2D("M12 2l3 7 7 3-7 3-3 7-3-7-7-3 7-3z")],
  Battle: [
    new Path2D(
      "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"
    ),
  ],
  Instant: [new Path2D("M13 2L4 14h7l-1 8 9-12h-7z")],
  // Potion
  Sorcery: [
    new Path2D("M10 2v7.53a2 2 0 0 1-.21.9L4.72 20.55a1 1 0 0 0 .9 1.45h12.76a1 1 0 0 0 .9-1.45l-5.07-10.13a2 2 0 0 1-.21-.9V2"),
    new Path2D("M8.5 2h7M7 16h10"),
  ],
  // Cog: toothed ring around a hub.
  Artifact: [
    new Path2D("M12 5a7 7 0 1 0 0 14a7 7 0 1 0 0-14z"),
    new Path2D("M12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5z"),
    new Path2D("M19 12h3M2 12h3M12 19v3M12 2v3M16.95 16.95l2.12 2.12M7.05 16.95l-2.12 2.12M7.05 7.05L4.93 4.93M16.95 7.05l2.12-2.12"),
  ],
  // Backpack
  Enchantment: [
    new Path2D("M4 10a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"),
    new Path2D("M9 6V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M8 21v-5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v5M8 10h8"),
  ],
  Land: [new Path2D("M8 3l4 8 5-5 5 15H2z")],
  Other: [new Path2D("M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z")],
};

function drawTypeIcon(ctx: CanvasRenderingContext2D, type: string, x: number, y: number, size: number, color: string) {
  const paths = TYPE_ICONS[type] ?? TYPE_ICONS.Other;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 24, size / 24);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const path of paths) ctx.stroke(path);
  ctx.restore();
}

const HEADING_HEIGHT = 84;
/** Main deck columns when a sideboard sits to its right (full width otherwise: COLUMNS). */
const COLUMNS_WITH_SIDEBOARD = 5;
const SIDE_GAP = 44;
const SIDE_LABEL_WIDTH = 64;
const SIDE_LABEL_GAP = 16;
/** Horizontal zig-zag of the sideboard piles, as a fraction of the card width. */
const SIDE_ZIG = 0.42;

interface Geometry {
  columns: number;
  cardWidth: number;
  cardHeight: number;
  /** Visible height of a card's title strip inside a pile. */
  strip: number;
  mainWidth: number;
}

/** Card size is shared by main deck and sideboard so both look alike. */
function geometryFor(innerWidth: number, hasSideboard: boolean): Geometry {
  const columns = hasSideboard ? COLUMNS_WITH_SIDEBOARD : COLUMNS;
  const sideSpace = hasSideboard ? SIDE_GAP + SIDE_LABEL_WIDTH + SIDE_LABEL_GAP : 0;
  const cardWidth = (innerWidth - (columns - 1) * GAP - sideSpace) / (columns + (hasSideboard ? 1 + SIDE_ZIG : 0));
  const cardHeight = cardWidth * CARD_RATIO;
  return { columns, cardWidth, cardHeight, strip: cardHeight * 0.088, mainWidth: columns * cardWidth + (columns - 1) * GAP };
}

/** Draws one pile: every copy gets its own slot, later copies overlap earlier ones, so the title
 *  strips of the cards above stay visible and the last card is shown in full. */
function drawPile(ctx: CanvasRenderingContext2D, pile: Pile, x: number, y: number, geo: Geometry) {
  let slot = 0;
  for (const { stack, copies } of pile.entries) {
    for (let copy = 0; copy < copies; copy++) {
      drawCard(ctx, stack, x, y + slot * geo.strip, geo.cardWidth, geo.cardHeight);
      slot++;
    }
  }
}

/** "TITLE  N": the title in orange, the card count right after it in yellow. Left-aligned at (x, baseline). */
function drawLabel(ctx: CanvasRenderingContext2D, title: string, total: number, x: number, baseline: number) {
  setFont(ctx, "700", 40, MONO);
  ctx.letterSpacing = "4px";
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = COLOR.orange;
  const label = title.toUpperCase();
  ctx.fillText(label, x, baseline);
  ctx.fillStyle = COLOR.accent;
  ctx.fillText(String(total), x + ctx.measureText(label).width + 28, baseline);
  ctx.letterSpacing = "0px";
}

function labelWidth(ctx: CanvasRenderingContext2D, title: string, total: number) {
  setFont(ctx, "700", 40, MONO);
  ctx.letterSpacing = "4px";
  const width = ctx.measureText(title.toUpperCase()).width + 28 + ctx.measureText(String(total)).width;
  ctx.letterSpacing = "0px";
  return width;
}

/** Main deck: piles in a fixed-column grid. Returns the section height and a function that paints it. */
function layoutMainDeck(ctx: CanvasRenderingContext2D, total: number, stacks: Stack[], x: number, y: number, geo: Geometry, rowGap = GAP * 1.2) {
  const piles = buildPiles(stacks);
  const rows: Pile[][] = [];
  for (let i = 0; i < piles.length; i += geo.columns) rows.push(piles.slice(i, i + geo.columns));
  const rowHeights = rows.map(row => geo.cardHeight + (Math.max(...row.map(pile => pile.total)) - 1) * geo.strip);
  const height = HEADING_HEIGHT + rowHeights.reduce((sum, h) => sum + h, 0) + Math.max(0, rows.length - 1) * rowGap;

  const paint = () => {
    // Cards have a near-black frame that vanishes on the dark panel, so line the label up with the visible card edge.
    drawLabel(ctx, "Main deck", total, x + LABEL_INDENT, y + 40);
    let rowY = y + HEADING_HEIGHT;
    rows.forEach((row, rowIndex) => {
      // A short last row is centred.
      const rowOffset = ((geo.columns - row.length) * (geo.cardWidth + GAP)) / 2;
      row.forEach((pile, col) => drawPile(ctx, pile, x + rowOffset + col * (geo.cardWidth + GAP), rowY, geo));
      rowY += rowHeights[rowIndex] + rowGap;
    });
  };
  return { height, paint, rowCount: rows.length };
}

/**
 * Sideboard: one narrow column of piles that alternate left / right and overlap vertically
 * (MTGGoldfish style), with the label running up the side. `y` is the top of the card area.
 */
function layoutSideboard(ctx: CanvasRenderingContext2D, total: number, stacks: Stack[], x: number, y: number, geo: Geometry, targetHeight: number) {
  // Every copy is its own card, alternating left / right; each overlaps the one above it.
  const cards = stacks.flatMap(stack => Array.from({ length: stack.card.quantity }, () => stack));
  const zig = geo.cardWidth * SIDE_ZIG;
  const step = cards.length > 1 ? Math.min(geo.cardHeight * 0.5, Math.max(geo.strip, (targetHeight - geo.cardHeight) / (cards.length - 1))) : 0;
  const height = (cards.length - 1) * step + geo.cardHeight;
  const pilesX = x + SIDE_LABEL_WIDTH + SIDE_LABEL_GAP;

  const paint = () => {
    // Label, rotated to read bottom-to-top.
    ctx.save();
    ctx.translate(x + SIDE_LABEL_WIDTH * 0.7, y + height / 2 + labelWidth(ctx, "Sideboard", total) / 2);
    ctx.rotate(-Math.PI / 2);
    drawLabel(ctx, "Sideboard", total, 0, 0);
    ctx.restore();
    ctx.textAlign = "left";

    cards.forEach((stack, i) => drawCard(ctx, stack, pilesX + (i % 2) * zig, y + i * step, geo.cardWidth, geo.cardHeight));
  };
  return { height, paint };
}

/** Footer bar: how many cards of each type the main deck has (symbol + count). */
const FOOTER_TYPE_ORDER = ["Creature", "Instant", "Sorcery", "Artifact", "Enchantment", "Planeswalker", "Battle", "Land", "Other"];
const FOOTER_BAR_HEIGHT = 112;

function typeCounts(cards: DeckImageCard[]) {
  const counts = new Map<string, number>();
  for (const card of cards) {
    const type = card.type ?? "Other";
    counts.set(type, (counts.get(type) ?? 0) + card.quantity);
  }
  return FOOTER_TYPE_ORDER.filter(type => counts.has(type)).map(type => ({ type, count: counts.get(type)! }));
}

function drawTypeBar(ctx: CanvasRenderingContext2D, counts: { type: string; count: number }[], x: number, y: number, width: number) {
  ctx.fillStyle = COLOR.dark;
  roundRect(ctx, x, y, width, FOOTER_BAR_HEIGHT, 40);
  ctx.fill();

  // "<icon> Type N" entries spread evenly across the bar; they scale up a little when there is room,
  // and down if they would not fit.
  const padX = 56;
  const available = width - 2 * padX;
  const entryText = ({ type, count }: { type: string; count: number }) => `${type} ${count}`;
  const entriesWidth = (scale: number) => {
    setFont(ctx, "700", 36 * scale, MONO);
    return counts.reduce((sum, entry) => sum + 44 * scale + 16 * scale + ctx.measureText(entryText(entry)).width, 0);
  };
  const minGap = 40;
  const scale = Math.min(1.15, (available - minGap * Math.max(0, counts.length - 1)) / entriesWidth(1));
  const iconSize = 44 * scale;
  const content = entriesWidth(scale);
  const gap = counts.length > 1 ? (available - content) / (counts.length - 1) : 0;
  const cy = y + FOOTER_BAR_HEIGHT / 2;

  let cursor = x + padX;
  ctx.fillStyle = COLOR.light;
  setFont(ctx, "700", 36 * scale, MONO);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  for (const entry of counts) {
    drawTypeIcon(ctx, entry.type, cursor, cy - iconSize / 2, iconSize, COLOR.light);
    cursor += iconSize + 16 * scale;
    const text = entryText(entry);
    ctx.fillText(text, cursor, cy + 3);
    cursor += ctx.measureText(text).width + gap;
  }
  ctx.textBaseline = "alphabetic";
}

function drawCard(ctx: CanvasRenderingContext2D, stack: Stack, x: number, y: number, w: number, h: number) {
  const radius = w * 0.05;
  ctx.save();
  roundRect(ctx, x, y, w, h, radius);
  ctx.clip();
  if (stack.image) {
    ctx.drawImage(stack.image, x, y, w, h);
  } else {
    ctx.fillStyle = COLOR.light;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = COLOR.dark;
    setFont(ctx, "700", 24, MONO);
    ctx.textAlign = "center";
    ctx.fillText(stack.card.name, x + w / 2, y + 48, w - 24);
    ctx.textAlign = "left";
  }
  ctx.restore();
  // Thin dark edge keeps overlapping copies readable.
  roundRect(ctx, x, y, w, h, radius);
  ctx.lineWidth = 3;
  ctx.strokeStyle = COLOR.dark;
  ctx.stroke();
}

export async function renderDeckImage(data: DeckImageData, baseUrl = "/"): Promise<Blob> {
  await loadFonts(baseUrl);

  const [icon, logotype, mainImages, sideImages] = await Promise.all([
    loadLogo(`${baseUrl}brand/apl-icon.svg`, COLOR.accent),
    loadLogo(`${baseUrl}brand/apl-logotype.svg`, COLOR.accent),
    Promise.all(data.mainDeck.map(c => (c.src ? loadImage(c.src).catch(() => undefined) : undefined))),
    Promise.all(data.sideboard.map(c => (c.src ? loadImage(c.src).catch(() => undefined) : undefined))),
  ]);

  const mainStacks: Stack[] = data.mainDeck.map((card, i) => ({ card, image: mainImages[i] }));
  const sideStacks: Stack[] = data.sideboard.map((card, i) => ({ card, image: sideImages[i] }));
  const mainTotal = data.mainDeck.reduce((sum, c) => sum + c.quantity, 0);
  const sideTotal = data.sideboard.reduce((sum, c) => sum + c.quantity, 0);

  // Measure on a scratch canvas first so the final canvas gets its exact height.
  const scratch = document.createElement("canvas").getContext("2d")!;
  const innerWidth = WIDTH - 2 * MARGIN - 2 * PANEL_PAD;
  const geo = geometryFor(innerWidth, sideStacks.length > 0);
  const naturalMain = layoutMainDeck(scratch, mainTotal, mainStacks, 0, 0, geo);

  // ── Header geometry ───────────────────────────────────────────────────────
  // Compact on purpose: the cards get the space. Archetype is the headline, logos sit
  // beside it, and the pilot / result / event share a single row below.
  // Logos stacked in the top-right corner: icon above logotype, same width, centred on each other.
  const logoWidth = 340;
  const logoGap = 44;
  const iconHeight = (icon.naturalHeight / icon.naturalWidth) * logoWidth;
  const logotypeHeight = (logotype.naturalHeight / logotype.naturalWidth) * logoWidth;
  const logoBlockWidth = logoWidth;
  scratch.letterSpacing = "0px";

  // Everything on the left that sits beside the logos is fitted to this width, so nothing can overlap them.
  const logoClearance = 70;
  const leftWidth = WIDTH - 2 * MARGIN - logoBlockWidth - logoClearance;
  const archWidth = leftWidth;
  // The archetype always stays on one line: long names get a smaller font instead of wrapping.
  // Short names must not balloon: the size is capped at what "Golgari Food Pestilence" gets in the same space.
  const archMax = fitSize(scratch, "Golgari Food Pestilence", "800", DISPLAY, archWidth, 330, 60);
  const archSize = fitSize(scratch, data.archetype, "800", DISPLAY, archWidth, archMax, 60);
  const archLineHeight = archSize * 0.88;
  const archTop = MARGIN - archSize * 0.08;
  const logoStackHeight = iconHeight + logoGap + logotypeHeight;
  const logoBottom = MARGIN + logoStackHeight;
  const archBottom = archTop + archLineHeight + archSize * 0.1;

  const rowY = archBottom + 28;
  const pilotPadX = 38;
  const resultPadX = 28;
  const chipGap = 24;
  const eventPadX = 36;
  const eventGap = 24;
  const limit = rowY < logoBottom ? leftWidth : WIDTH - 2 * MARGIN;

  // Event: two boxes side by side, the name and a small one with "date @ venue".
  // The year is already in the date box, so it is dropped from the name ("… – 4° Leg – 2026" -> "… – 4° Leg").
  const eventYear = data.eventDate?.match(/\b(?:19|20)\d{2}\b/)?.[0];
  const eventText = eventYear
    ? data.eventName.replace(new RegExp(`\\s*[–—-]?\\s*\\b${eventYear}\\b`, "g"), "").replace(/\s*[–—-]\s*$/, "").trim() || data.eventName
    : data.eventName;
  const metaText = [data.eventDate, data.venue ? `@ ${data.venue}` : ""].filter(Boolean).join("  ");

  // The pilot row and the event row share ONE font size (and so one box height): the largest that
  // makes both rows fit beside the logos. All widths are linear in the size, so measure at 100 and solve.
  const refWidth = (text: string, weight = "800") => {
    if (!text) return 0;
    setFont(scratch, weight, 100, DISPLAY);
    return scratch.measureText(text).width;
  };
  const BOX_SCALE = 1.5; // box height relative to the shared text size
  const RESULT_SCALE = 0.9; // result text size relative to the shared size
  const pilotFixed = 2 * pilotPadX + (data.result ? 2 * resultPadX + chipGap : 0);
  const pilotFit = ((limit - pilotFixed) * 100) / (refWidth(data.pilot) + refWidth(data.result ?? "") * RESULT_SCALE);
  const eventFixed = (metaText ? 4 : 2) * eventPadX + (metaText ? eventGap : 0);
  const eventFit = ((limit - eventFixed) * 100) / (refWidth(eventText) + refWidth(metaText));
  const textSize = Math.max(20, Math.floor(Math.min(60, pilotFit, eventFit)));

  setFont(scratch, "800", textSize, DISPLAY);
  const pilotChipWidth = scratch.measureText(data.pilot).width + 2 * pilotPadX;
  const rowHeight = Math.round(textSize * BOX_SCALE);
  const resultSize = Math.round(textSize * RESULT_SCALE);
  let resultWidth = 0;
  if (data.result) {
    setFont(scratch, "800", resultSize, DISPLAY);
    resultWidth = scratch.measureText(data.result).width + 2 * resultPadX;
  }
  const eventSize = textSize;
  const eventBoxHeight = rowHeight;
  const eventY = rowY + rowHeight + 26;
  setFont(scratch, "800", eventSize, DISPLAY);
  const eventBoxWidth = scratch.measureText(eventText).width + 2 * eventPadX;
  const metaBoxWidth = metaText ? scratch.measureText(metaText).width + 2 * eventPadX : 0;

  // Push the text block down so its bottom lines up with the bottom of the logos
  // (the gap to the deck panel is then the same 40px under both).
  const headerShift = Math.max(0, logoBottom - (eventY + eventBoxHeight));
  const panelsY = eventY + eventBoxHeight + headerShift + 40;
  const footerHeight = FOOTER_BAR_HEIGHT + 32 + 110;
  // Fill the fixed 4:5 canvas: spare height becomes air between the rows of piles.
  // A deck that needs more than that is drawn taller, then scaled down at the end.
  const available = HEIGHT - panelsY - footerHeight - 2 * PANEL_PAD;
  // First show more of every overlapped card (up to +7% of a card height per slot) ...
  const slots = Math.max(1, naturalMain.rowCount * (PILE_SIZE - 1));
  geo.strip += Math.min(Math.max(0, available - naturalMain.height) * 0.7 / slots, geo.cardHeight * 0.07);
  // ... then spread what is left between the rows.
  const extra = Math.max(0, available - layoutMainDeck(scratch, mainTotal, mainStacks, 0, 0, geo).height);
  const rowGap = GAP * 1.2 + (naturalMain.rowCount > 1 ? Math.min(extra / (naturalMain.rowCount - 1), GAP * 3) : 0);
  const main = layoutMainDeck(scratch, mainTotal, mainStacks, 0, 0, geo, rowGap);
  const side = sideStacks.length
    ? layoutSideboard(scratch, sideTotal, sideStacks, 0, 0, geo, Math.max(main.height, available) - HEADING_HEIGHT)
    : undefined;
  const contentHeight = Math.max(main.height, side ? HEADING_HEIGHT + side.height : 0, available);
  const panelHeight = PANEL_PAD * 2 + contentHeight;
  const height = Math.ceil(panelsY + panelHeight + footerHeight);

  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;

  // Background
  ctx.fillStyle = COLOR.purple;
  ctx.fillRect(0, 0, WIDTH, height);

  // Logos: icon on top, logotype below, with a gap.
  const logoX = WIDTH - MARGIN - logoWidth;
  ctx.drawImage(icon, logoX, MARGIN, logoWidth, iconHeight);
  ctx.drawImage(logotype, logoX, MARGIN + iconHeight + logoGap, logoWidth, logotypeHeight);

  // Archetype headline
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = COLOR.dark;
  setFont(ctx, "800", archSize, DISPLAY);
  // Centre the capital letters vertically on the icon (the falling-man artwork) at the right.
  const archCap = ctx.measureText("H").actualBoundingBoxAscent;
  ctx.fillText(data.archetype, MARGIN - archSize * 0.03, MARGIN + iconHeight / 2 + archCap / 2);

  // Pilot / result / event block: bottom-aligned with the logos.
  ctx.save();
  ctx.translate(0, headerShift);

  // Pilot block
  ctx.fillStyle = COLOR.orange;
  roundRect(ctx, MARGIN, rowY, pilotChipWidth, rowHeight, rowHeight * 0.3);
  ctx.fill();
  ctx.fillStyle = COLOR.dark;
  setFont(ctx, "800", textSize, DISPLAY);
  ctx.fillText(data.pilot, MARGIN + pilotPadX, rowY + rowHeight / 2 + ctx.measureText("H").actualBoundingBoxAscent / 2);

  // Result block + event details
  if (data.result) {
    const resultX = MARGIN + pilotChipWidth + chipGap;
    ctx.fillStyle = COLOR.dark;
    roundRect(ctx, resultX, rowY, resultWidth, rowHeight, rowHeight * 0.3);
    ctx.fill();
    ctx.fillStyle = COLOR.orange;
    setFont(ctx, "800", resultSize, DISPLAY);
    ctx.fillText(data.result, resultX + resultPadX, rowY + rowHeight / 2 + ctx.measureText("H").actualBoundingBoxAscent / 2);
  }
  ctx.fillStyle = COLOR.accent;
  roundRect(ctx, MARGIN, eventY, eventBoxWidth, eventBoxHeight, eventBoxHeight * 0.3);
  ctx.fill();
  ctx.fillStyle = COLOR.dark;
  setFont(ctx, "800", eventSize, DISPLAY);
  // Centre the capital letters (not the font's line box) vertically in the box.
  const capHeight = ctx.measureText("H").actualBoundingBoxAscent;
  ctx.textBaseline = "alphabetic";
  ctx.fillText(eventText, MARGIN + eventPadX, eventY + eventBoxHeight / 2 + capHeight / 2);
  if (metaText) {
    const metaX = MARGIN + eventBoxWidth + eventGap;
    // Dark box with yellow text, mirroring the dark result chip next to the orange pilot chip.
    ctx.fillStyle = COLOR.dark;
    roundRect(ctx, metaX, eventY, metaBoxWidth, eventBoxHeight, eventBoxHeight * 0.3);
    ctx.fill();
    ctx.fillStyle = COLOR.accent;
    ctx.fillText(metaText, metaX + eventPadX, eventY + eventBoxHeight / 2 + capHeight / 2);
  }
  ctx.restore();

  // Deck panel: main deck piles on the left, sideboard column on the right.
  const innerX = MARGIN + PANEL_PAD;
  ctx.fillStyle = COLOR.dark;
  roundRect(ctx, MARGIN, panelsY, WIDTH - 2 * MARGIN, panelHeight, 56);
  ctx.fill();
  layoutMainDeck(ctx, mainTotal, mainStacks, innerX, panelsY + PANEL_PAD, geo, rowGap).paint();
  if (side) {
    layoutSideboard(ctx, sideTotal, sideStacks, innerX + geo.mainWidth + SIDE_GAP, panelsY + PANEL_PAD + HEADING_HEIGHT, geo, Math.max(main.height, available) - HEADING_HEIGHT).paint();
  }
  const panelsEnd = panelsY + panelHeight;

  // Footer: type counts for the main deck, then the credit line.
  const barY = panelsEnd + 32;
  drawTypeBar(ctx, typeCounts(data.mainDeck), MARGIN, barY, WIDTH - 2 * MARGIN);
  const creditBaseline = barY + FOOTER_BAR_HEIGHT + 62;
  ctx.fillStyle = COLOR.dark;
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "center";
  setFont(ctx, "700", 32, MONO);
  ctx.fillText("amsterdampauperleague.nl", WIDTH / 2, creditBaseline);
  ctx.textAlign = "left";

  // Final 4:5 PNG for Instagram: scale the design to fit, centred on the brand purple.
  const out = document.createElement("canvas");
  out.width = OUTPUT_WIDTH;
  out.height = OUTPUT_HEIGHT;
  const outCtx = out.getContext("2d")!;
  outCtx.fillStyle = COLOR.purple;
  outCtx.fillRect(0, 0, OUTPUT_WIDTH, OUTPUT_HEIGHT);
  const scale = Math.min(OUTPUT_WIDTH / WIDTH, OUTPUT_HEIGHT / height);
  outCtx.imageSmoothingQuality = "high";
  outCtx.drawImage(canvas, (OUTPUT_WIDTH - WIDTH * scale) / 2, (OUTPUT_HEIGHT - height * scale) / 2, WIDTH * scale, height * scale);

  return new Promise((resolve, reject) => {
    out.toBlob(blob => (blob ? resolve(blob) : reject(new Error("Could not encode the image"))), "image/png");
  });
}
