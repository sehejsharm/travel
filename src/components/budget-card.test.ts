import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { BudgetRollup } from "@/lib/rules";
import { BudgetCard } from "./budget-card";

/* The budget card as static HTML. */
const rollup: BudgetRollup = {
  currency: "INR",
  planned: 8232.89,
  actual: 193779.86,
  total: 202012.75,
  target: 150000,
  lines: [],
  unpricedCount: 0,
  unconvertedCount: 0,
};

function render(given: BudgetRollup): string {
  return renderToStaticMarkup(createElement(BudgetCard, { rollup: given }));
}

describe("the budget card", () => {
  it("lands the headline on the exact total, at the currency's precision", () => {
    const html = render(rollup);

    expect(html).toContain("₹202,012.75");
    expect(html).not.toContain("₹202,013.00");
    expect(html).toContain("₹52,012.75 over");
  });

  it("marks the plan on the bar and draws the spend past it in amber, not red", () => {
    const html = render(rollup);

    // Booked fills the bar up to the plan, and the overspend runs from there.
    expect(html).toMatch(/class="origin-left bg-ok[^"]*" style="width:74\.25/);
    expect(html).toMatch(/class="origin-left bg-warning[^"]*" style="width:25\.74/);
    expect(html).toMatch(/bg-ink" style="left:74\.25/);
    expect(html).not.toContain("critical");
  });

  it("keeps the total in ink and says over in the warning chip", () => {
    const html = render(rollup);

    expect(html).toContain('<p class="mt-1 text-title-1 tabular">₹202,012.75</p>');
    expect(html).toMatch(/bg-warning-soft text-warning[^>]*>₹52,012.75 over</);
  });

  it("draws neither under the plan", () => {
    const html = render({ ...rollup, target: 250000 });

    expect(html).not.toContain("bg-warning");
    expect(html).not.toContain("bg-ink");
  });

  it("stripes the estimate and leaves real gaps, the rest of the plan a part of its own", () => {
    const html = render({ ...rollup, target: 250000 });

    // The track itself has no colour, so the 2px gaps are empty space.
    expect(html).toMatch(/<div class="relative mt-4 flex h-2 gap-0\.5 overflow-hidden rounded-full">/);
    expect(html).toMatch(/class="origin-left bg-ok[^"]*" style="width:77\.51/);
    expect(html).toMatch(
      /style="width:3\.29[^"]*;background-image:repeating-linear-gradient\(135deg, var\(--ink-soft\) 0 2px, transparent 2px 5px\)"/,
    );
    expect(html).toMatch(/<div class="bg-surface-2" style="width:19\.19/);
    expect(html).not.toContain("bg-accent");
    // The legend names the parts in words, booked in the colour of done.
    expect(html).toContain('<span class="text-ok">booked</span>');
    expect(html).toContain('<span class="text-ink-soft">estimated</span>');
  });

  it("says in words which day's exchange rates it used", () => {
    const html = render(rollup);

    expect(html).toContain("Exchange rates from 1 Aug 2026");
    expect(html).not.toContain("2026-08-01");
  });

  it("leaves out a part with nothing in it, so no gap doubles up", () => {
    const html = render(rollup);

    // Over the plan, the estimate and the rest of the plan are both empty.
    expect(html).not.toContain("repeating-linear-gradient");
    expect(html).not.toContain("bg-surface-2");
    expect(render({ ...rollup, planned: 0, actual: 0, total: 0, target: undefined })).toMatch(
      /<div class="bg-surface-2" style="width:100%"><\/div><\/div>/,
    );
  });
});
