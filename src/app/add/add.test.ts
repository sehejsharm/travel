import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { CaptureImage } from "@/lib/capture";
import type { Trip } from "@/lib/domain/types";
import type { ExtractionResult } from "@/lib/extract/types";
import type { AppState } from "@/lib/store/state";
import type { TripView } from "@/lib/store/use-store";

/*
 * The Add screen as static HTML, with the trip view stubbed so it renders as
 * if hydrated. What the address carries stands in for a share arriving, and
 * the screen's four states that start empty (the image, what was read, what
 * was filed and the error, in that order) start where a test seeds them.
 */
const address = { search: "" };
vi.mock("@/lib/store/use-store", async (original) => ({
  ...(await original<typeof import("@/lib/store/use-store")>()),
  useTripView: (): TripView => {
    const trip: Trip = {
      id: "t1",
      name: "Japan",
      homeCountry: "IN",
      startDate: "2026-12-01",
      endDate: "2026-12-07",
      travelers: [],
    };
    const state = { trips: [trip], activeTripId: trip.id, items: [], checklist: [], advice: [] } as unknown as AppState;
    return { state, trip, items: [], checklist: [], flags: [], hydrated: true, empty: false };
  },
}));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(address.search) }));

const seed: { image?: CaptureImage; result?: ExtractionResult; error?: string } = {};
// Counted afresh for each render, so a child's own empty state never takes a seed.
let empty = 0;
vi.mock("react", async (original) => {
  const react = await original<typeof import("react")>();
  return {
    ...react,
    useState: <S>(initial: S) => {
      if (initial !== null) return react.useState(initial);
      const seeded = [seed.image, seed.result, undefined, seed.error][empty++];
      return react.useState((seeded ?? null) as S);
    },
  };
});

const Add = (await import("./page")).default;

function show(search = "", seeded: typeof seed = {}): string {
  address.search = search;
  seed.image = seeded.image;
  seed.result = seeded.result;
  seed.error = seeded.error;
  empty = 0;
  return renderToStaticMarkup(createElement(Add));
}

/** What the pattern pass makes of a flight email, sure enough to file. */
const READ: ExtractionResult = {
  draft: {
    title: "AI 142 DEL to HND",
    category: "booking",
    bookingKind: "flight",
    source: "gmail",
    place: { name: "Delhi (DEL)", point: { lat: 28.56, lng: 77.1 } },
    startsAt: "2026-12-14T19:55:00+05:30",
    cost: { amount: 52400, currency: "INR" },
  },
  confidence: 0.85,
  method: "deterministic",
  foundFields: ["dates", "cost"],
};

/** The preview card alone, from its heading to the file button. */
function preview(html: string): string {
  const start = html.indexOf(">Preview<");
  expect(start).toBeGreaterThan(-1);
  return html.slice(start, html.indexOf("File it"));
}

describe("the Add screen", () => {
  it("names the way in that opens a form for what it opens, apart from the box that reads typing", () => {
    const html = show();

    expect(html).toMatch(/<button[^>]*aria-pressed="false"[^>]*>.*?<\/svg>Fill in by hand<\/button>/);
    expect(html).not.toContain("Type it in");
  });

  it("labels the box where it can be seen, not only for a screen reader", () => {
    const html = show();

    expect(html).toMatch(/<label[^>]*><span[^>]*>Or paste a link, an email, or a note<\/span><textarea/);
    expect(html).not.toContain('aria-label="Content to extract"');
  });

  it("says what the box was read as only once there is something in it", () => {
    // Empty, it used to read "Manual", the source of nothing, which looked like a mode.
    expect(show()).not.toMatch(/<span[^>]*rounded-badge[^>]*>Manual<\/span>/);

    const shared = show(`?url=${encodeURIComponent("https://www.instagram.com/reel/C9xAbc123/")}`);
    expect(shared).toMatch(/<span[^>]*rounded-badge[^>]*>Reel<\/span>/);
  });

  it("draws the read-as chip in the quiet tone, a screenshot included", () => {
    const html = show("", {
      image: { data: "", mediaType: "image/jpeg", previewUrl: "data:,", name: "booking.jpg" },
    });

    const chip = html.match(/<span class="([^"]*rounded-badge[^"]*)">Screenshot<\/span>/);
    expect(chip?.[1]).toBeDefined();
    expect(chip?.[1]).not.toContain("accent");
  });

  it("shows a failed read with the stop shape as well as in red", () => {
    const html = show("", { error: "Our server didn’t answer. Try again in a minute." });

    expect(html).toMatch(
      /<div class="[^"]*\bstatus-critical\b[^"]*">Our server didn’t answer\. Try again in a minute\.<\/div>/,
    );
  });

  it("previews what was read in plain words, as the timeline shows it", () => {
    const card = preview(show("", { result: READ }));

    expect(card).toContain("Bookings");
    expect(card).toContain(">Delhi (DEL)<");
    expect(card).toContain(">Mon 14 Dec · 19:55<");
    expect(card).toContain("₹52,400.00");
    // Empty is said in a word, in the ordinary face.
    expect(card).toMatch(/>Confirmation<\/dt><dd class="[^"]*">None<\/dd>/);
    expect(card).not.toMatch(/<dd class="[^"]*font-mono[^"]*">None</);
    expect(card).not.toContain("—");
    // How it was read is not the traveller's business.
    const machineWords = ["Pattern pass", "Model pass", "confidence", "grounded", "no coordinates", "booking · flight"];
    for (const machine of machineWords) {
      expect(card).not.toContain(machine);
    }
    expect(card).not.toMatch(/\d+%/);
  });

  it("shows a date the model wrote some other way as written, not as an invalid date", () => {
    const card = preview(show("", { result: { ...READ, draft: { ...READ.draft, startsAt: "14 Dec 2026" } } }));

    expect(card).toContain(">14 Dec 2026<");
    expect(card).not.toContain("Invalid Date");
  });

  it("says to check a thin reading in words, and says nothing of a sure one", () => {
    const heads = "Check these before filing: some details may be missing or misread.";

    const thin = preview(show("", { result: { ...READ, confidence: 0.35 } }));
    expect(thin).toMatch(
      new RegExp(`<p class="[^"]*\\btext-warning\\b[^"]*\\bstatus-warning\\b[^"]*">${heads}</p>`),
    );

    expect(preview(show("", { result: READ }))).not.toContain(heads);
  });

  it("keeps why it was read the way it was off the card", () => {
    const escalationReason = "Pattern pass found only cost. No API key set, so nothing was escalated.";
    const card = preview(show("", { result: { ...READ, confidence: 0.35, escalationReason } }));

    expect(card).not.toContain("API key");
  });

  it("draws a link card in the neutral surface, with no teal anywhere", () => {
    const link = { platform: "Instagram", url: "https://www.instagram.com/reel/C9xAbc123/", metadataFetched: false };
    const html = show("", { result: { ...READ, link } });

    expect(html).toMatch(
      /<div class="[^"]*\bbg-surface-2\b[^"]*"><p class="[^"]*\btext-ink\b[^"]*">Instagram link<\/p>/,
    );
    expect(html).not.toContain("teal");
  });
});
