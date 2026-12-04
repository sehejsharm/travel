/**
 * A trip has no photography behind it — the app works offline — so its
 * identity comes from colour derived from where it goes. The same
 * destination always produces the same pair of hues.
 */
export function destinationHues(seed: string): [number, number] {
  let hash = 0;
  for (let index = 0; index < seed.length; index++) {
    hash = (hash * 31 + seed.charCodeAt(index)) % 360;
  }
  return [hash, (hash + 48) % 360];
}

/*
 * Two bands stay off the hero, at either end of its gradient (the end is the
 * start plus 48). Blue running into violet (OKLCH hues 250 to 305) is the
 * stock gradient and reads as nowhere in particular. Red to rust (10 to 40)
 * reads as danger above a list of things to fix. So no start sits in 10 to
 * 40, 202 to 305 or 322 to 352. Each of those 166 starts is moved onto one of
 * the 194 that are left, in order and spread evenly, so a trip that lands
 * there still gets a colour of its own. Every other hue is drawn as it is.
 */
const inSkippedBand = (hue: number) => (hue >= 10 && hue <= 40) || (hue >= 250 && hue <= 305);
const ALLOWED: number[] = [];
const MOVED: number[] = [];
for (let start = 0; start < 360; start++) {
  (inSkippedBand(start) || inSkippedBand((start + 48) % 360) ? MOVED : ALLOWED).push(start);
}

function allowedStart(hue: number): number {
  // Whole degrees, so a fractional hue from a restored backup is moved too.
  const start = ((Math.round(hue) % 360) + 360) % 360;
  const index = MOVED.indexOf(start);
  return index < 0 ? start : ALLOWED[Math.floor((index * ALLOWED.length) / MOVED.length)];
}

/*
 * Drawn in OKLCH rather than HSL, so every hue is equally light. In HSL a
 * yellow or an orange at the same lightness as a blue is far brighter, and the
 * hero's white text fell to about 2.3:1 on half the hues. At OKLCH lightness
 * 0.42, white stays at 7.31:1 or more for every hue (AAA), so text on the hero
 * is full white: 80% white would only reach 5.30:1. The chroma comes from
 * globals.css, softer in dark mode, where saturated colour vibrates.
 */
function gradientFrom(hue: number): string {
  const start = allowedStart(hue);
  return `linear-gradient(135deg, oklch(0.42 var(--hero-chroma-start, 0.13) ${start}), oklch(0.34 var(--hero-chroma-end, 0.12) ${(start + 48) % 360}))`;
}

export function heroGradient(seed: string): string {
  return gradientFrom(destinationHues(seed || "trip")[0]);
}

/**
 * A picked cover hue as it is drawn today. Trips saved by older versions hold
 * Clay at 18 and Plum at 330, both now in a skipped band; they draw as the
 * Clay (45) and Plum (315) the picker offers. Stored data is not rewritten.
 */
export function pickedHue(hue: number): number {
  return hue === 18 ? 45 : hue === 330 ? 315 : hue;
}

/** The same gradient shape, from a hue the traveller picked rather than derived. */
export function hueGradient(hue: number): string {
  return gradientFrom(pickedHue(hue));
}

/** ISO 3166-1 alpha-2 to its flag emoji, by regional indicator offset. */
export function flagEmoji(code?: string): string {
  if (!code || code.length !== 2) return "";
  const base = 0x1f1e6 - 65;
  return String.fromCodePoint(
    base + code.toUpperCase().charCodeAt(0),
    base + code.toUpperCase().charCodeAt(1),
  );
}
