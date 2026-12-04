import { describe, expect, it } from "vitest";
import { heroGradient, hueGradient } from "./theme";

/** The two OKLCH hues a hero gradient runs between. */
function hues(gradient: string): number[] {
  return [...gradient.matchAll(/oklch\([\d.]+ var\(--hero-chroma-(?:start|end), [\d.]+\) ([\d.]+)\)/g)].map((match) =>
    Number(match[1]),
  );
}

const inBlueViolet = (hue: number) => hue >= 250 && hue <= 305;
const inRed = (hue: number) => hue >= 10 && hue <= 40;
/** The starts that would put either end in one of those bands (the end is 48 on). */
const skipped = (hue: number) => [hue, (hue + 48) % 360].some((end) => inBlueViolet(end) || inRed(end));

describe("the hero's gradient", () => {
  it("starts at lightness 0.42 and takes its chroma from the palette, softer in dark mode", () => {
    expect(hueGradient(96)).toBe(
      "linear-gradient(135deg, oklch(0.42 var(--hero-chroma-start, 0.13) 96), oklch(0.34 var(--hero-chroma-end, 0.12) 144))",
    );
  });

  it("never starts or ends between blue and violet, or in red to rust, whatever the hue", () => {
    for (let hue = 0; hue < 360; hue++) {
      const ends = hues(hueGradient(hue));
      expect(ends, `hue ${hue}`).toHaveLength(2);
      expect(ends.some(inBlueViolet), `hue ${hue}: ${ends.join(" to ")}`).toBe(false);
      expect(ends.some(inRed), `hue ${hue}: ${ends.join(" to ")}`).toBe(false);
    }
  });

  it("keeps a hue with a fraction out of the bands too, as a restored backup may hold one", () => {
    for (const hue of [25.5, 280.2]) {
      const ends = hues(hueGradient(hue));
      expect(ends, `hue ${hue}`).toHaveLength(2);
      expect(ends.some(inBlueViolet) || ends.some(inRed), `hue ${hue}: ${ends.join(" to ")}`).toBe(false);
    }
  });

  it("moves the seeds that used to land there, the sample trip's among them", () => {
    // JPTH (the sample trip) hashed to 250 to 298, "manifest" to 255 to 303, and JPKR to 341 to 29.
    for (const seed of ["JPTH", "manifest", "JPKR"]) {
      const ends = hues(heroGradient(seed));
      expect(ends, seed).toHaveLength(2);
      expect(ends.some(inBlueViolet) || ends.some(inRed), seed).toBe(false);
    }
    expect(hues(heroGradient("JPKR"))[0]).not.toBe(341);
  });

  it("draws every other hue as it was, so those trips keep their colour", () => {
    expect(hues(hueGradient(45))).toEqual([45, 93]);
    expect(hues(hueGradient(201))).toEqual([201, 249]);
    for (let hue = 0; hue < 360; hue++) {
      if (!skipped(hue) && hue !== 18 && hue !== 330) expect(hues(hueGradient(hue))[0], `hue ${hue}`).toBe(hue);
    }
  });

  it("spreads the moved hues out rather than piling them on one colour", () => {
    const moved = new Set<number>();
    let count = 0;
    for (let hue = 0; hue < 360; hue++) {
      if (!skipped(hue) || hue === 18 || hue === 330) continue;
      count++;
      moved.add(hues(hueGradient(hue))[0]);
    }
    expect(count).toBe(164);
    expect(moved.size).toBe(count);
  });

  it("draws the picker's Clay and Plum at their own hue, and the old Clay and Plum as the new", () => {
    expect(hues(hueGradient(45))[0]).toBe(45);
    expect(hues(hueGradient(315))[0]).toBe(315);
    expect(hueGradient(18)).toBe(hueGradient(45));
    expect(hueGradient(330)).toBe(hueGradient(315));
  });
});
