import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DateTile } from "./date-tile";

function render(booked?: boolean): string {
  return renderToStaticMarkup(createElement(DateTile, { day: "2026-12-14", booked }));
}

/** The tile's own classes, then each line's: the weekday's, the number's. */
function classes(html: string): string[] {
  return [...html.matchAll(/class="([^"]*)"/g)].map((match) => match[1]);
}

describe("the date tile", () => {
  it("shows the weekday over the day's number", () => {
    expect(render().replace(/<[^>]+>/g, " ").trim().split(/\s+/)).toEqual(["Mon", "14"]);
  });

  it("is plain on a day with nothing booked", () => {
    const [tile, weekday] = classes(render());

    expect(tile).toContain("border-line");
    expect(tile).toContain("bg-surface");
    expect(tile).not.toContain("booked");
    expect(weekday).toContain("text-ink-soft");
  });

  it("is drawn in the booked tokens, weekday and all, on a booked day", () => {
    const [tile, weekday] = classes(render(true));

    expect(tile.split(" ")).toEqual(
      expect.arrayContaining(["h-11", "w-11", "border-2", "border-booked-edge", "bg-booked", "text-booked-ink"]),
    );
    expect(tile).not.toContain("bg-surface");
    // The weekday takes the tile's colour rather than the faded grey.
    expect(weekday).not.toContain("text-ink");
  });
});
