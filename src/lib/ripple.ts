// Ripples running outward along the rays of the APL burst: a ray stays in
// place while its outline is bent by a wave travelling from its tip (near the
// figure) towards the outside. Shared by the landing animation (WaveWiggle)
// and the archetype rays on hover (ArchetypeBurst).
//
// Units are the artwork's (the artboard is 2550 wide).

export const AMPLITUDE = 32; // peak sideways bend
export const WAVELENGTH = 520; // distance between ripple crests along a ray
export const SPEED = 780; // how fast crests travel outward, per second
const CALM_TIP = 450; // distance from a ray's tip over which the ripples fade in
const CENTER = [1234.5, 1265.3]; // the burst's centre
const MAX_SEGMENT = 40; // longest straight piece of outline while bending

const smoothstep = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

export interface RippleRay {
  el: SVGPathElement;
  original: string;
  points: number[]; // x, y pairs of the (densified) outline
  axis: [number, number]; // outward direction
  normal: [number, number]; // sideways direction the outline is bent in
  tip: number; // distance of the ray's tip from the centre
  along: number[]; // each outline point's distance from the centre
}

/** Read a ray's outline ("M x yL x y…Z", as the generator writes it). */
export function prepareRay(el: SVGPathElement): RippleRay {
  const original = el.getAttribute("d") ?? "";
  const raw = original.match(/-?\d+(\.\d+)?/g)!.map(Number);
  // the outline is simplified: add points along long straight stretches so
  // the bend stays a smooth curve
  const points: number[] = [];
  for (let i = 0; i < raw.length; i += 2) {
    const [x0, y0] = [raw[i], raw[i + 1]];
    const [x1, y1] = [raw[(i + 2) % raw.length], raw[(i + 3) % raw.length]];
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / MAX_SEGMENT));
    for (let k = 0; k < steps; k++) points.push(x0 + ((x1 - x0) * k) / steps, y0 + ((y1 - y0) * k) / steps);
  }
  let mx = 0;
  let my = 0;
  for (let i = 0; i < points.length; i += 2) {
    mx += points[i] - CENTER[0];
    my += points[i + 1] - CENTER[1];
  }
  const len = Math.hypot(mx, my);
  const axis: [number, number] = [mx / len, my / len];
  const along: number[] = [];
  for (let i = 0; i < points.length; i += 2) along.push(distanceAlong(axis, points[i], points[i + 1]));
  return { el, original, points, axis, normal: [-axis[1], axis[0]], tip: Math.min(...along), along };
}

/** Distance of a point from the burst's centre, measured along a ray's axis. */
export function distanceAlong(axis: [number, number], x: number, y: number) {
  return (x - CENTER[0]) * axis[0] + (y - CENTER[1]) * axis[1];
}

/** How strongly the ripple shows at distance s: calm at the tip near the
    figure, growing towards the outside. */
function fade(ray: RippleRay, s: number) {
  return smoothstep((s - ray.tip) / CALM_TIP) * Math.min(1, 0.6 + (s - ray.tip) / 3000);
}

/** Sideways offset of the ray's outline at distance s, once the crests have
    travelled `travelled` outward, at strength `weight` (0..AMPLITUDE). */
export function offsetAt(ray: RippleRay, s: number, travelled: number, weight: number) {
  return weight * fade(ray, s) * Math.sin((2 * Math.PI * (s - travelled)) / WAVELENGTH);
}

/** Slope of that offset along the ray (for tilting things riding the wave). */
export function slopeAt(ray: RippleRay, s: number, travelled: number, weight: number) {
  return ((weight * fade(ray, s) * 2 * Math.PI) / WAVELENGTH) * Math.cos((2 * Math.PI * (s - travelled)) / WAVELENGTH);
}

/** Redraw the ray bent by the ripple. */
export function drawRay(ray: RippleRay, travelled: number, weight: number) {
  const { points, normal, along } = ray;
  let d = "";
  for (let i = 0, j = 0; i < points.length; i += 2, j++) {
    const off = offsetAt(ray, along[j], travelled, weight);
    d += `${j ? "L" : "M"}${(points[i] + normal[0] * off).toFixed(1)} ${(points[i + 1] + normal[1] * off).toFixed(1)}`;
  }
  ray.el.setAttribute("d", d + "Z");
}

/** Put the ray's exact artwork back. */
export function resetRay(ray: RippleRay) {
  ray.el.setAttribute("d", ray.original);
}
