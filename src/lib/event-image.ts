// Renders a shareable, APL-branded "Metagame" infographic of a tournament on a <canvas>
// (browser only): every archetype that was played, with how many pilots brought it.
// Same visual language as the deck image (see deck-image.ts); format is Instagram 4:5.

import { COLOR, DISPLAY, WIDTH, HEIGHT, loadFonts, loadImage, loadLogo, roundRect, setFont, fitSize, toInstagramPng, eventTitleWithoutYear } from "./canvas-kit";

export interface EventImageEntry {
  archetype: string;
  count: number;
  /** Mana colors (W/U/B/R/G) of the archetype; none for colorless ones. */
  mana?: string[];
  /** Same-origin art crop of the archetype's key card; archetypes without one get an empty slot. */
  art?: string;
  /** Full card images to pick from at random when the archetype has no key card (e.g. Brew): the art window is cropped out of one. */
  pool?: string[];
}

export interface EventImageData {
  eventName: string;
  /** Already formatted for display, e.g. "4 July 2026". */
  eventDate: string;
  venue: string;
  /** One entry per archetype; sorted here, so any order is fine. */
  meta: EventImageEntry[];
}

const MARGIN = 64;
const PANEL_PAD = 64;
const COLUMN_GAP = 72;
/** Above this many archetypes the list is split in two columns. */
const TWO_COLUMNS_FROM = 11;
/** Few archetypes make the rows (and text) bigger so the panel stays filled, up to these caps. */
const MAX_ROW_HEIGHT = 230;
const MAX_NAME_SIZE = 78;
const MANA_ORDER = ["W", "U", "B", "R", "G"];
/** Mana symbol size relative to the name's font size, and the gap between symbols / after the name. */
const MANA_SCALE = 0.74;
const MANA_GAP = 6;

export async function renderEventImage(data: EventImageData, baseUrl = "/"): Promise<Blob> {
  await loadFonts(baseUrl);
  const [logo, manaIcons] = await Promise.all([
    loadLogo(`${baseUrl}brand/apl-logo-vertical.svg`, COLOR.accent),
    Promise.all(MANA_ORDER.map(c => loadImage(`${baseUrl}mana/${c}.png`))),
  ]);
  const manaImage = Object.fromEntries(MANA_ORDER.map((c, i) => [c, manaIcons[i]]));

  // Most played first; ties alphabetical so the order is stable.
  const meta = [...data.meta].sort((a, b) => b.count - a.count || a.archetype.localeCompare(b.archetype));
  // Key-card art, loaded once per distinct picture (several archetypes can share a card).
  const artSources = [...new Set(meta.map(m => m.art).filter((a): a is string => Boolean(a)))];
  const artImages = new Map<string, CanvasImageSource & { width: number; height: number }>();
  await Promise.all(
    artSources.map(async src => {
      try {
        artImages.set(src, await loadImage(src));
      } catch {
        // A missing picture just leaves its slot empty.
      }
    })
  );
  // No key card: crop the art out of a random card from the archetype's own lists.
  await Promise.all(
    meta.map(async m => {
      if (m.art || !m.pool?.length) return;
      try {
        const card = await loadImage(m.pool[Math.floor(Math.random() * m.pool.length)]);
        // The art window of a normal-frame card, as fractions of the full image.
        const sx = card.naturalWidth * 0.08;
        const sy = card.naturalHeight * 0.118;
        const sw = card.naturalWidth * 0.84;
        const sh = card.naturalHeight * 0.43;
        const crop = document.createElement("canvas");
        crop.width = Math.round(sw);
        crop.height = Math.round(sh);
        crop.getContext("2d")!.drawImage(card, sx, sy, sw, sh, 0, 0, crop.width, crop.height);
        artImages.set(`pool:${m.archetype}`, crop);
      } catch {
        // Leave the slot empty.
      }
    })
  );
  const players = meta.reduce((sum, m) => sum + m.count, 0);
  const maxCount = Math.max(1, ...meta.map(m => m.count));

  const scratch = document.createElement("canvas").getContext("2d")!;
  scratch.letterSpacing = "0px";

  // ── Header: same structure as the deck image ───────────────────────────────
  const logoWidth = 380;
  const logoHeight = (logo.naturalHeight / logo.naturalWidth) * logoWidth;
  // The falling-man icon is the top part of the vertical logo; its centre sits at 24.25% of the height.
  const iconCenter = logoHeight * 0.2425;
  const logoBottom = MARGIN + logoHeight;
  const leftWidth = WIDTH - 2 * MARGIN - logoWidth - 70;

  const titleSize = fitSize(scratch, "Metagame", "800", DISPLAY, leftWidth, 250, 60);

  // Two rows of boxes share one text size: players / archetypes, then event name / date + venue.
  const playersText = `${players} players`;
  const archetypesText = `${meta.length} archetypes`;
  const eventText = eventTitleWithoutYear(data.eventName, data.eventDate);
  const dateText = [data.eventDate, data.venue ? `@ ${data.venue}` : ""].filter(Boolean).join("  ");
  const padX = 38;
  const boxGap = 24;
  const rowWidthAt100 = (a: string, b: string) => {
    setFont(scratch, "800", 100, DISPLAY);
    return scratch.measureText(a).width + (b ? scratch.measureText(b).width : 0);
  };
  const fitRow = (a: string, b: string) => ((leftWidth - (b ? 4 : 2) * padX - (b ? boxGap : 0)) * 100) / rowWidthAt100(a, b);
  const textSize = Math.max(20, Math.floor(Math.min(60, fitRow(playersText, archetypesText), fitRow(eventText, dateText))));
  const boxHeight = Math.round(textSize * 1.5);
  const width = (text: string) => {
    setFont(scratch, "800", textSize, DISPLAY);
    return scratch.measureText(text).width + 2 * padX;
  };

  // The two rows of boxes are bottom-aligned with the logos; the title is centred on the icon.
  const rowsHeight = 2 * boxHeight + 26;
  const rowsTop = Math.max(MARGIN + titleSize * 0.9, logoBottom - rowsHeight);
  const panelTop = Math.max(logoBottom, rowsTop + rowsHeight) + 40;

  // ── Panel geometry ─────────────────────────────────────────────────────────
  const footerHeight = 130;
  const panelHeight = HEIGHT - footerHeight - panelTop;
  const columns = meta.length >= TWO_COLUMNS_FROM ? 2 : 1;
  const rowsPerColumn = Math.max(1, Math.ceil(meta.length / columns));
  const innerWidth = WIDTH - 2 * MARGIN - 2 * PANEL_PAD;
  const columnWidth = (innerWidth - (columns - 1) * COLUMN_GAP) / columns;
  const rowHeight = Math.min(MAX_ROW_HEIGHT, (panelHeight - 2 * PANEL_PAD) / rowsPerColumn);

  // Row: count | name + mana symbols, share bar under it | percentage | key-card art (diagonal left edge).
  const countWidth = 110;
  const percentWidth = 130;
  const artHeight = Math.round(rowHeight * 0.68);
  const artWidth = Math.min(Math.round(artHeight * 1.9), 280);
  const nameWidth = columnWidth - countWidth - percentWidth - artWidth - 3 * 24;
  // One name size for the whole list: as large as the row allows, small enough that the longest
  // name plus its mana symbols still fits. Widths are linear in the size, so solve from a 100px measure.
  let nameSize = Math.min(MAX_NAME_SIZE, Math.floor(rowHeight * 0.4));
  setFont(scratch, "800", 100, DISPLAY);
  for (const m of meta) {
    const symbols = m.mana?.length ?? 0;
    const room = nameWidth - (symbols ? 18 + (symbols - 1) * MANA_GAP : 0);
    const per100 = scratch.measureText(m.archetype).width / 100 + symbols * MANA_SCALE;
    nameSize = Math.min(nameSize, Math.max(28, Math.floor(room / per100)));
  }
  const manaSize = Math.round(nameSize * MANA_SCALE);

  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = COLOR.purple;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Logos (top right)
  const logoX = WIDTH - MARGIN - logoWidth;
  ctx.drawImage(logo, logoX, MARGIN, logoWidth, logoHeight);

  // Title, centred on the icon by cap height
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = COLOR.dark;
  setFont(ctx, "800", titleSize, DISPLAY);
  const titleCap = ctx.measureText("H").actualBoundingBoxAscent;
  ctx.fillText("Metagame", MARGIN - titleSize * 0.03, MARGIN + iconCenter + titleCap / 2);

  // Boxes: [orange: players][dark: archetypes] / [yellow: event][dark: date @ venue]
  const drawBox = (x: number, y: number, text: string, fill: string, ink: string) => {
    ctx.fillStyle = fill;
    roundRect(ctx, x, y, width(text), boxHeight, boxHeight * 0.3);
    ctx.fill();
    ctx.fillStyle = ink;
    setFont(ctx, "800", textSize, DISPLAY);
    const cap = ctx.measureText("H").actualBoundingBoxAscent;
    ctx.fillText(text, x + padX, y + boxHeight / 2 + cap / 2);
  };
  const row2Y = rowsTop + boxHeight + 26;
  setFont(ctx, "800", textSize, DISPLAY);
  drawBox(MARGIN, rowsTop, playersText, COLOR.orange, COLOR.dark);
  drawBox(MARGIN + width(playersText) + boxGap, rowsTop, archetypesText, COLOR.dark, COLOR.orange);
  drawBox(MARGIN, row2Y, eventText, COLOR.accent, COLOR.orange);
  if (dateText) drawBox(MARGIN + width(eventText) + boxGap, row2Y, dateText, COLOR.dark, COLOR.accent);

  // Panel
  ctx.fillStyle = COLOR.dark;
  roundRect(ctx, MARGIN, panelTop, WIDTH - 2 * MARGIN, panelHeight, 56);
  ctx.fill();

  // Rows, filled top to bottom, then the next column. The block is centred vertically in the panel.
  const blockHeight = rowsPerColumn * rowHeight;
  const listTop = panelTop + (panelHeight - blockHeight) / 2;
  const barHeight = Math.max(10, Math.round(nameSize * 0.28));
  setFont(ctx, "800", nameSize, DISPLAY);
  const nameCap = ctx.measureText("H").actualBoundingBoxAscent;
  const contentHeight = nameCap + 18 + barHeight;
  meta.forEach((m, i) => {
    const col = Math.floor(i / rowsPerColumn);
    const x = MARGIN + PANEL_PAD + col * (columnWidth + COLUMN_GAP);
    const y = listTop + (i % rowsPerColumn) * rowHeight + (rowHeight - contentHeight) / 2;

    // Count (right-aligned in its own box), then name with the share bar under it, then the percentage.
    ctx.textAlign = "right";
    ctx.fillStyle = COLOR.accent;
    setFont(ctx, "800", nameSize * 1.1, DISPLAY);
    ctx.fillText(String(m.count), x + countWidth, y + nameCap);

    const nameX = x + countWidth + 24;
    ctx.textAlign = "left";
    ctx.fillStyle = COLOR.light;
    setFont(ctx, "800", nameSize, DISPLAY);
    ctx.fillText(m.archetype, nameX, y + nameCap);

    // Mana symbols right after the name
    const symbols = (m.mana ?? []).filter(c => manaImage[c]);
    if (symbols.length) {
      setFont(ctx, "800", nameSize, DISPLAY);
      let sx = nameX + ctx.measureText(m.archetype).width + 18;
      for (const c of symbols) {
        ctx.drawImage(manaImage[c], sx, y + nameCap - manaSize * 0.88, manaSize, manaSize);
        sx += manaSize + MANA_GAP;
      }
    }

    const barY = y + nameCap + 18;
    ctx.fillStyle = "rgba(245, 243, 244, 0.12)";
    roundRect(ctx, nameX, barY, nameWidth, barHeight, barHeight / 2);
    ctx.fill();
    ctx.fillStyle = COLOR.orange;
    roundRect(ctx, nameX, barY, Math.max(barHeight, (nameWidth * m.count) / maxCount), barHeight, barHeight / 2);
    ctx.fill();

    ctx.textAlign = "right";
    ctx.fillStyle = "rgba(245, 243, 244, 0.7)";
    setFont(ctx, "800", Math.round(nameSize * 0.62), DISPLAY);
    ctx.fillText(`${((m.count / players) * 100).toFixed(1)}%`, x + columnWidth - artWidth - 24, y + nameCap);
    ctx.textAlign = "left";

    // Key card: its art window cut diagonally on the left, like the rows on pauperformance.com.
    const art = artImages.get(m.art ?? `pool:${m.archetype}`);
    if (art) drawSlantedArt(ctx, art, x + columnWidth - artWidth, listTop + (i % rowsPerColumn) * rowHeight + (rowHeight - artHeight) / 2, artWidth, artHeight);
  });

  // Footer: the site URL, centred
  ctx.fillStyle = COLOR.dark;
  ctx.textAlign = "center";
  setFont(ctx, "800", 32, DISPLAY);
  ctx.fillText("amsterdampauperleague.nl", WIDTH / 2, HEIGHT - 62);
  ctx.textAlign = "left";

  return toInstagramPng(canvas, HEIGHT);
}

/** Draws `img` covering the box, clipped like the Academy's row art: the left edge slants from 22% of the width at the top to 0 at the bottom; right corners are rounded. */
function drawSlantedArt(ctx: CanvasRenderingContext2D, img: CanvasImageSource & { width: number; height: number }, x: number, y: number, w: number, h: number) {
  const r = Math.min(18, h * 0.15);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x + w * 0.22, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x, y + h);
  ctx.closePath();
  ctx.clip();
  // "cover": scale to fill the box, centred.
  const iw = img instanceof HTMLImageElement ? img.naturalWidth : img.width;
  const ih = img instanceof HTMLImageElement ? img.naturalHeight : img.height;
  const scale = Math.max(w / iw, h / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  ctx.restore();
}
