import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// The server assumes reduced motion and draws nothing; the burst is what is under test.
vi.mock("@/lib/use-motion", () => ({ useReducedMotion: () => false }));

const { Celebrate } = await import("./celebrate");

describe("the trip-created burst", () => {
  it("uses the primary, success and warning, not the logo's copper or the retired teal", () => {
    const html = renderToStaticMarkup(createElement(Celebrate, { at: { x: 10, y: 10 }, onDone: () => {} }));
    const colours = new Set([...html.matchAll(/background:([^;"]+)/g)].map((match) => match[1]));
    expect([...colours].sort()).toEqual(["var(--accent)", "var(--ok)", "var(--warning)"]);
  });
});
