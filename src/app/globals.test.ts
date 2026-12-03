import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LineIcon } from "@/components/line-icon";

/*
 * The palette's promises, computed from globals.css itself: every text
 * colour at 7:1 (WCAG AAA) on everything it sits on, and every control edge
 * and the focus ring at 3:1. See-through colours are laid over what they sit
 * on, both exactly and rounded to whole 8-bit values as a screen stores them,
 * and the lower ratio counts.
 */
const css = readFileSync(new URL("./globals.css", import.meta.url), "utf8");

/** The body of the rule with exactly this selector, comments dropped. */
function rule(selector: string): string {
  const start = css.search(new RegExp(`^\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{`, "m"));
  expect(start, selector).toBeGreaterThanOrEqual(0);
  const open = css.indexOf("{", start);
  return css.slice(open + 1, css.indexOf("}", open)).replace(/\/\*[\s\S]*?\*\//g, "");
}

/** A rule's declarations, in order, with their spacing normalised. */
function declarations(body: string): [string, string][] {
  return body
    .split(";")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const colon = line.indexOf(":");
      return [line.slice(0, colon).trim(), line.slice(colon + 1).trim().replace(/\s+/g, " ")];
    });
}

const light = new Map(declarations(rule(":root")));
const darkMedia = declarations(rule(':root:not([data-theme="light"])'));
const darkChoice = declarations(rule(':root[data-theme="dark"]'));
const MODES = {
  light,
  dark: new Map([...light, ...darkMedia]),
};

type Rgba = [number, number, number, number];

/** A token's colour in a mode, following var() to the token it names. */
function colour(mode: Map<string, string>, token: string): Rgba {
  const value = mode.get(`--${token}`);
  if (value === undefined) throw new Error(`--${token} is not set`);
  const alias = value.match(/^var\(--([\w-]+)\)$/);
  if (alias) return colour(mode, alias[1]);
  const hex = value.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (hex) return [parseInt(hex[1], 16), parseInt(hex[2], 16), parseInt(hex[3], 16), 1];
  const rgba = value.match(/^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/);
  if (rgba) return [Number(rgba[1]), Number(rgba[2]), Number(rgba[3]), Number(rgba[4])];
  throw new Error(`--${token} is not a colour this test reads: ${value}`);
}

/** Layers laid one over the next, the first opaque; rounded to 8 bits at each step, or not. */
function stack(layers: Rgba[], round: boolean): Rgba {
  return layers.slice(1).reduce<Rgba>(
    (under, [r, g, b, a]) => {
      const mix = (top: number, bottom: number) => (round ? Math.round : Number)(top * a + bottom * (1 - a));
      return [mix(r, under[0]), mix(g, under[1]), mix(b, under[2]), 1];
    },
    layers[0],
  );
}

function luminance([r, g, b]: Rgba): number {
  const linear = (channel: number) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

/** The lower of the exact and the 8-bit contrast of the top layer against the ones under it. */
function contrast(top: Rgba, under: Rgba[]): number {
  return Math.min(
    ...[false, true].map((round) => {
      const back = stack(under, round);
      const front = stack([...under, top], round);
      const [hi, lo] = [luminance(front), luminance(back)].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    }),
  );
}

/** Each place text sits, as the layers that make it up. */
const PLACES: Record<string, string[]> = {
  page: ["bg"],
  card: ["surface"],
  "surface-2": ["surface-2"],
  // The timeline's band behind holidays and layovers: bg-surface-2/40.
  "band on a card": ["surface", "surface-2@0.4"],
  "band on the page": ["bg", "surface-2@0.4"],
};

/** Each layer as a colour: "surface-2@0.4" is surface-2 at 40%. */
function layers(mode: Map<string, string>, names: string[]): Rgba[] {
  return names.map((name) => {
    const [token, alpha] = name.split("@");
    const [r, g, b, a] = colour(mode, token);
    return [r, g, b, alpha ? Number(alpha) : a];
  });
}

/** Every pairing the palette promises, as [what, the layers under it, the least it may reach]. */
function pairings(): [string, string[], number][] {
  const pairs: [string, string[], number][] = [];
  for (const text of ["ink", "ink-soft"]) {
    for (const place of Object.values(PLACES)) pairs.push([text, place, 7]);
  }
  pairs.push(["accent-ink", ["accent"], 7]);
  // A chosen row: the primary's thin wash, with primary-hue and secondary text on it.
  for (const base of ["bg", "surface"]) {
    pairs.push(["accent-strong", [base, "accent-soft"], 7]);
    pairs.push(["ink-soft", [base, "accent-soft"], 7]);
    pairs.push(["ink", [base, "selection"], 7]);
  }
  for (const status of ["critical", "warning", "ok"]) {
    for (const place of Object.values(PLACES)) {
      pairs.push([status, place, 7]);
      pairs.push([status, [...place, `${status}-soft`], 7]);
    }
    // A status chip inside a chosen row, which sits on a card: on the page it falls just under 7:1.
    pairs.push([status, ["surface", "accent-soft", `${status}-soft`], 7]);
  }
  pairs.push(["booked-ink", ["booked"], 7]);
  // Non-text: a control's edge and the focus ring, at 3:1 (WCAG 1.4.11).
  for (const base of ["bg", "surface"]) {
    pairs.push(["field-edge", [base], 3]);
    pairs.push(["accent", [base], 3]);
  }
  return pairs;
}

describe.each(Object.entries(MODES))("the palette in %s mode", (_, mode) => {
  it("keeps every text pairing at 7:1 or more, and edges and the focus ring at 3:1", () => {
    const short: string[] = [];
    for (const [top, under, least] of pairings()) {
      const ratio = contrast(layers(mode, [top])[0], layers(mode, under));
      if (ratio < least) short.push(`${top} on ${under.join(" + ")}: ${ratio.toFixed(2)}`);
    }
    expect(short).toEqual([]);
  });

  it("keeps text at 7:1 on a sheet, which sits over the page and its dimming", () => {
    // sheet.tsx: the page under a 45% black backdrop, then the sheet's material.
    const sheet: Rgba[] = [colour(mode, "bg"), [0, 0, 0, 0.45], colour(mode, "material-thick")];
    const short = [
      ["ink", sheet],
      ["ink-soft", sheet],
      // The sheet's Cancel: a secondary button, primary-hue words on the thin wash.
      ["accent-strong", [...sheet, colour(mode, "accent-soft")]],
    ]
      .map(([text, under]) => [text, contrast(colour(mode, text as string), under as Rgba[])] as const)
      .filter(([, ratio]) => ratio < 7)
      .map(([text, ratio]) => `${text}: ${ratio.toFixed(2)}`);

    expect(short).toEqual([]);
  });

  it("highlights selected text so it stands out from the page and a card", () => {
    const token = rule("::selection").match(/background: var\(--([\w-]+)\)/)![1];
    for (const base of ["bg", "surface"]) {
      expect(contrast(colour(mode, token), [colour(mode, base)]), base).toBeGreaterThanOrEqual(1.3);
    }
  });

  it("draws a booked date's tile from tokens Tailwind can use", () => {
    for (const token of ["booked", "booked-ink", "booked-edge"]) {
      expect(mode.has(`--${token}`), token).toBe(true);
      expect(css).toContain(`--color-${token}: var(--${token});`);
    }
  });
});

describe("dark mode", () => {
  it("is the same whether the phone asks for it or the More screen does", () => {
    expect(darkChoice).toEqual(darkMedia);
  });

  it("tells the browser which scheme to draw its own controls in", () => {
    expect(light.get("color-scheme")).toBe("light");
    expect(new Map(darkMedia).get("color-scheme")).toBe("dark");
    expect(declarations(rule(':root[data-theme="light"]'))).toEqual([["color-scheme", "light"]]);
  });

  it("softens the hero's colour", () => {
    expect([light.get("--hero-chroma-start"), light.get("--hero-chroma-end")]).toEqual(["0.13", "0.12"]);
    expect([MODES.dark.get("--hero-chroma-start"), MODES.dark.get("--hero-chroma-end")]).toEqual(["0.09", "0.085"]);
  });
});

describe("the base rules", () => {
  it("rings focus in white on a coloured hero", () => {
    expect(declarations(rule(".hero-surface :focus-visible"))).toEqual([["outline-color", "white"]]);
  });

  it("clips anything too wide on the page and the body, without breaking the sticky bars", () => {
    for (const selector of ["html", "body"]) {
      expect(new Map(declarations(rule(selector))).get("overflow-x"), selector).toBe("clip");
    }
  });

  it("draws each status shape before the text, in the text's colour, as LineIcon draws it", () => {
    const shared = new Map(declarations(rule(".status-ok::before")));
    expect(shared.get("background-color")).toBe("currentColor");
    expect(shared.get("mask")).toBe("var(--status-shape) center / contain no-repeat");

    for (const [status, icon] of [
      ["critical", "stop"],
      ["warning", "warning"],
      ["ok", "tick"],
    ] as const) {
      const shape = new Map(declarations(rule(`.status-${status}`))).get("--status-shape")!;
      const css = shape.match(/d='[^']*'/g)?.map((d) => d.slice(3, -1));
      const svg = renderToStaticMarkup(createElement(LineIcon, { name: icon }));
      expect(css, status).toEqual([...svg.matchAll(/ d="([^"]*)"/g)].map((match) => match[1]));
      expect(shape, status).toContain("stroke-width='1.7' stroke-linecap='round' stroke-linejoin='round'");
    }
  });
});
