import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

/* Drawn as a marker, so a test can see where the screen puts it; its own test draws the real one. */
vi.mock("./recovery-notice", () => ({ RecoveryNotice: () => createElement("aside", null, "Recovery notice") }));

const { FirstRun } = await import("./first-run");

/* The first screen anyone sees, as static HTML. */
const html = renderToStaticMarkup(createElement(FirstRun));

describe("the first-run screen", () => {
  it("puts the notice about trips that could not be opened first, above the hero", () => {
    expect(html).toMatch(/^<div class="[^"]*"><aside>Recovery notice<\/aside><section class="hero-surface /);
  });

  it("leads with what the app does that others do not", () => {
    expect(html).toMatch(/<h1[^>]*>Your bookings, filed and checked\.<\/h1>/);
  });

  it("offers the sample trip right under Create your first trip, inside the hero", () => {
    expect(html).toMatch(
      /Create your first trip<\/a><button type="button" class="[^"]*\bmin-h-11\b[^"]*">or look around a sample trip first<\/button><\/div><\/section>/,
    );
  });

  it("draws its one action white with a dark label on the coloured hero", () => {
    const classes = html.match(/<a class="([^"]*)" href="\/trip\/new">Create your first trip</)?.[1].split(" ");

    expect(classes).toEqual(expect.arrayContaining(["bg-white", "text-black/90", "min-h-12", "rounded-control"]));
    expect(classes).not.toContain("bg-accent");
  });

  it("takes the primary's hue, marks itself as a coloured surface and keeps its text full white", () => {
    // Matched on the hue alone, so the gradient's lightness and chroma can move.
    expect(html).toMatch(/oklch\((?:[^()]|\([^()]*\))*\b190\)/);
    expect(html).toMatch(/<section class="[^"]*\bhero-surface\b/);
    expect(html).not.toContain("text-white/80");
  });

  it("numbers its three lines in plain secondary text, not the action colour", () => {
    const numbers = [...html.matchAll(/<span class="([^"]*)">(\d)<\/span>/g)];

    expect(numbers.map((match) => match[2])).toEqual(["1", "2", "3"]);
    for (const [, classes] of numbers) {
      expect(classes.split(" ")).toEqual(expect.arrayContaining(["bg-surface-2", "text-ink-soft"]));
    }
  });
});
