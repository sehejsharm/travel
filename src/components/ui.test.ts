import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Chip, ScreenHeader, type Tone } from "./ui";

function header(props: Parameters<typeof ScreenHeader>[0]): string {
  return renderToStaticMarkup(createElement(ScreenHeader, props));
}

describe("ScreenHeader's way back", () => {
  it("sits above the title at the leading edge, not in the title row", () => {
    const html = header({ eyebrow: "Divert from group", title: "Break off for a bit", back: { label: "Trip", href: "/" } });

    // The first thing in the header, before the eyebrow and the title.
    expect(html).toMatch(/^<header[^>]*><a [^>]*href="\/"[^>]*>[\s\S]*?Trip<\/a><p/);
    expect(html.indexOf("Trip</a>")).toBeLessThan(html.indexOf("Divert from group"));
    expect(html.indexOf("Trip</a>")).toBeLessThan(html.indexOf("<h1"));
  });

  it("can be a button, for a way back that is not a route", () => {
    const html = header({ eyebrow: "Diverted", title: "Change your plans", back: { label: "Back", onClick: () => undefined } });
    expect(html).toMatch(/<header[^>]*><button type="button"[^>]*>[\s\S]*?Back<\/button>/);
  });

  it("keeps the action at the end of the title row", () => {
    const html = header({ eyebrow: "Checks", title: "Checks", action: createElement("span", null, "Edit") });
    expect(html).toMatch(/<h1[^>]*>Checks<\/h1><span>Edit<\/span>/);
    expect(html).not.toContain("<a ");
  });
});

describe("ScreenHeader's eyebrow", () => {
  it("is secondary text over a hairline rule, not the primary: it is not something to tap", () => {
    const html = header({ eyebrow: "Checks", title: "Checks" });
    expect(html).toMatch(/<p class="[^"]*text-ink-soft[^"]*"><span aria-hidden="true" class="[^"]*bg-line[^"]*"><\/span>Checks<\/p>/);
    expect(html).not.toMatch(/text-accent|bg-accent/);
  });
});

describe("Chip tones", () => {
  const chip = (tone: Tone) =>
    renderToStaticMarkup(createElement(Chip, { tone } as ComponentProps<typeof Chip>, "Words"));

  it("draws the accent as an outline with no wash, for the chosen option only, the size of its neighbours", () => {
    expect(chip("accent")).toContain("ring-1 ring-inset ring-accent text-accent-strong");
    expect(chip("accent")).not.toContain("bg-accent");
    // A border would make it 2px taller and wider than the chips beside it.
    expect(chip("accent")).not.toMatch(/\bborder\b/);
  });

  it("puts each status's shape before its words, after the tone's own classes", () => {
    expect(chip("critical")).toMatch(/bg-critical-soft text-critical status-critical[^>]*>Words</);
    expect(chip("warning")).toMatch(/bg-warning-soft text-warning status-warning[^>]*>Words</);
    expect(chip("ok")).toMatch(/bg-ok-soft text-ok status-ok[^>]*>Words</);
  });

  it("leaves a neutral chip plain", () => {
    expect(chip("neutral")).toContain("bg-surface-2 text-ink-soft");
    expect(chip("neutral")).not.toContain("status-");
  });
});
