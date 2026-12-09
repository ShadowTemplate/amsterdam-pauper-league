// Drawing helpers shared by the shareable images (deck and event metagame): APL brand
// colours and fonts, asset loading, and the final Instagram 4:5 PNG export (browser only).

export const COLOR = {
  purple: "#A37AC9",
  orange: "#FF4E00",
  dark: "#012031",
  light: "#F5F3F4",
  accent: "#D7CF08",
} as const;

export const DISPLAY = '"APL Display", system-ui, sans-serif';


/** Instagram feed: 4:5 portrait. Designs are drawn 2400 wide and exported at 2160 x 2700 (1080 x 1350 at 2x). */
export const WIDTH = 2400;
export const HEIGHT = 3000;
export const OUTPUT_WIDTH = 2160;
export const OUTPUT_HEIGHT = 2700;

let fontsReady: Promise<void> | undefined;

export function loadFonts(baseUrl: string): Promise<void> {
  fontsReady ??= (async () => {
    const faces = [
      new FontFace("APL Display", `url(${baseUrl}fonts/defonteplus_demigras.otf)`, { weight: "800" }),
    ];
    await Promise.all(
      faces.map(async face => {
        document.fonts.add(await face.load());
      })
    );
  })();
  return fontsReady;
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load ${src}`));
    img.src = src;
  });
}

/** `manColor` recolours the falling man alone (the vertical logo marks it with `var(--man, currentColor)`); the rest uses `color`. */
export async function loadLogo(url: string, color: string, manColor?: string): Promise<HTMLImageElement> {
  const svg = (await (await fetch(url)).text())
    .replaceAll("var(--man, currentColor)", manColor ?? color)
    .replaceAll("currentColor", color);
  return loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** De Fonte is set tight, so every text gets a little air between letters (proportional to the size, so fits stay linear). */
export const LETTER_SPACING_EM = 0.03;

export function setFont(ctx: CanvasRenderingContext2D, weight: string, size: number, family: string) {
  ctx.font = `${weight} ${size}px ${family}`;
  ctx.letterSpacing = `${(size * LETTER_SPACING_EM).toFixed(2)}px`;
}

/** Largest font size (<= max) at which `text` fits `maxWidth`. */
export function fitSize(ctx: CanvasRenderingContext2D, text: string, weight: string, family: string, maxWidth: number, max: number, min: number) {
  let size = max;
  setFont(ctx, weight, size, family);
  const width = ctx.measureText(text).width;
  if (width > maxWidth) size = Math.max(min, Math.floor((size * maxWidth) / width));
  return size;
}

/** Scales a finished design (WIDTH x height) onto a purple 2160 x 2700 canvas and encodes it as a PNG. */
export function toInstagramPng(canvas: HTMLCanvasElement, height: number): Promise<Blob> {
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

/** The year is already in the date box, so it is dropped from the name ("… – 4° Leg – 2026" -> "… – 4° Leg"). */
export function eventTitleWithoutYear(name: string, date: string): string {
  const year = date.match(/\b(?:19|20)\d{2}\b/)?.[0];
  if (!year) return name;
  return name.replace(new RegExp(`\\s*[–—-]?\\s*\\b${year}\\b`, "g"), "").replace(/\s*[–—-]\s*$/, "").trim() || name;
}
