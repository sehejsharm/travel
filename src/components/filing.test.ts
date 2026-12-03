import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { TripItem } from "@/lib/domain/types";
import { DuplicateChoice, FiledNotice } from "./filing";

const filed: TripItem = {
  id: "i1",
  tripId: "t1",
  title: "Hotel Gracery",
  category: "booking",
  source: "gmail",
  confidence: 0.9,
  extractionMethod: "deterministic",
  createdAt: "2026-11-01T00:00:00Z",
};

describe("the end of adding something", () => {
  it("marks a likely repeat with the warning shape, not by its amber border alone", () => {
    const html = renderToStaticMarkup(
      createElement(DuplicateChoice, {
        draft: { title: "Hotel Gracery", category: "booking", source: "gmail" },
        matches: [{ item: filed, score: 0.9, reason: "Same confirmation number" }],
        onMerge: () => {},
        onKeepBoth: () => {},
        onCancel: () => {},
      }),
    );

    expect(html).toMatch(
      /<p[^>]*class="[^"]*\bstatus-warning\b[^"]*\bbefore:text-warning\b[^"]*"[^>]*>You may already have this<\/p>/,
    );
  });

  it("marks a filed item with the done shape", () => {
    const html = renderToStaticMarkup(createElement(FiledNotice, { label: "Hotel Gracery" }));

    expect(html).toMatch(/<div[^>]*class="[^"]*\bstatus-ok\b[^"]*\bbefore:text-ok\b[^"]*"[^>]*>Filed /);
  });
});
