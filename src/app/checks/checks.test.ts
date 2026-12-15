import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChecklistEntry } from "@/lib/checklists";
import type { Flag, Trip } from "@/lib/domain/types";
import type { AppState } from "@/lib/store/state";
import type { TripView } from "@/lib/store/use-store";

/*
 * Checks as static HTML, with the trip view stubbed so it renders as if
 * hydrated: two travellers, findings of each severity, one critical ticked off
 * and one still open. The address carries whatever filter a test asks for, and
 * a checklist's typed entry and person filter, its two string states, start
 * where a test seeds them.
 */
// `opening` is what the screen saw as it first drew, when a test needs the store to change after that.
const view: { current?: TripView; opening?: TripView[] } = {};
vi.mock("@/lib/store/use-store", async (original) => ({
  ...(await original<typeof import("@/lib/store/use-store")>()),
  useTripView: () => view.opening?.shift() ?? view.current!,
}));

const address = { search: "" };
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(address.search),
}));

const seed = { draft: "", whose: "everyone" };
vi.mock("react", async (original) => {
  const react = await original<typeof import("react")>();
  return {
    ...react,
    useState: <S>(initial: S) =>
      react.useState((initial === "" ? seed.draft : initial === "everyone" ? seed.whose : initial) as S),
  };
});

const Checks = (await import("./page")).default;

const trip: Trip = {
  id: "t1",
  name: "Tokyo",
  homeCountry: "IN",
  destinationCountries: ["JP"],
  startDate: "2026-10-14",
  endDate: "2026-10-22",
  travelers: [
    { id: "a", name: "Sehej", passportCountry: "IN", passportExpiry: "" },
    { id: "b", name: "Aanya", passportCountry: "IN", passportExpiry: "" },
  ],
};

const flags: Flag[] = [
  { id: "f1", severity: "critical", category: "compliance", title: "Needs a visa", detail: "Apply ahead.", itemIds: [] },
  { id: "f4", severity: "critical", category: "conflict", title: "Two hotels on one night", detail: "Cancel one.", itemIds: [] },
  { id: "f2", severity: "warning", category: "money", title: "Roaming is dear", detail: "Get an eSIM.", itemIds: [] },
  { id: "f3", severity: "info", category: "prep", title: "Sockets differ", detail: "Type A, B.", itemIds: [] },
];

function entry(patch: Partial<ChecklistEntry>): ChecklistEntry {
  return { id: "c", tripId: "t1", kind: "task", label: "", done: false, createdAt: "2026-09-01T00:00:00Z", ...patch };
}

// The roaming task carries no flag id, saved before tasks kept their finding's id: its title is what ties it to its finding.
const checklist = [
  entry({ id: "c1", label: "Needs a visa", sourceFlagId: "f1", generatedFrom: "compliance check", done: true }),
  entry({ id: "c2", label: "Roaming is dear", generatedFrom: "money check" }),
  entry({ id: "c3", label: "Book the airport taxi" }),
  entry({ id: "p1", kind: "packing", label: "Passport", generatedFrom: "every trip" }),
  entry({ id: "p2", kind: "packing", label: "Phone charger", generatedFrom: "every trip" }),
];

function viewOf(entries: ChecklistEntry[]): TripView {
  const state = { trips: [trip], activeTripId: trip.id, items: [], checklist: entries, advice: [] } as unknown as AppState;
  return { state, trip, items: [], checklist: entries, flags, hydrated: true, empty: false };
}

function show(search = "", entries: ChecklistEntry[] = checklist): string {
  address.search = search;
  view.current = viewOf(entries);
  return renderToStaticMarkup(createElement(Checks));
}

/** One finding's card, from its opening tag to its title. */
function card(html: string, title: string): string {
  const end = html.indexOf(`${title}</h4>`);
  return html.slice(html.lastIndexOf("<li", end), end);
}

/** One finding's whole row. */
function row(html: string, title: string): string {
  const start = html.lastIndexOf("<li", html.indexOf(`${title}</h4>`));
  return html.slice(start, html.indexOf("</li>", start));
}

/** One checklist panel, from its title to the end of its card. */
function panel(html: string, title: string): string {
  const start = html.indexOf(`${title}</h2>`);
  return html.slice(start, html.indexOf("</section>", start));
}

afterEach(() => {
  seed.draft = "";
  seed.whose = "everyone";
  view.opening = undefined;
});

describe("the Checks screen", () => {
  it("names what each header counter counts, on its own line", () => {
    const html = show();

    expect(html).toContain("<span>1 of 3 checks handled</span><span>0 of 2 packed</span>");
    expect(html).not.toMatch(/\d+\/\d+ done/);
  });

  it("groups the findings under their severity, with no side rail and no pulsing dot", () => {
    const html = show();
    const headings = [...html.matchAll(/<h3 class="section-label[^"]*">([^<]*)<span class="tabular">(\d+)</g)].map(
      (match) => `${match[1]}${match[2]}`,
    );

    // Good to know is folded under its own name rather than set under a heading.
    expect(headings).toEqual(["Fix before you fly 2", "Worth a look 1"]);
    expect(html).toMatch(/aria-expanded="false"[^>]*>.*?Good to know<\/span>.*?1 finding</);
    expect(html).not.toContain("w-1 shrink-0");
    expect(html).not.toContain("animate-pulse-dot");
  });

  it("draws an open Good to know finding neutral, keeping ok for one that is done", () => {
    // Asked for in the address, Good to know is the one group and lies open.
    const info = show("?filter=info");
    expect(card(info, "Sockets differ")).toContain("bg-surface-2 text-ink-soft");
    expect(card(info, "Sockets differ")).not.toContain("bg-ok-soft");

    // The ticked visa task settles its finding, which then reads as done.
    expect(card(show(), "Needs a visa")).toContain("bg-ok-soft text-ok");
  });

  it("keeps a finding ticked while the screen is open where it was, so the next tap lands where it aims", () => {
    const critical = (html: string) =>
      ["Needs a visa", "Two hotels on one night"].sort((a, b) => html.indexOf(`${a}</h4>`) - html.indexOf(`${b}</h4>`));
    const unticked = checklist.map((each) => ({ ...each, done: false }));

    // Handled when the screen opened: it sits below the open critical finding.
    expect(critical(show())).toEqual(["Two hotels on one night", "Needs a visa"]);

    // Ticked after the screen opened: it reads as done, but stays first until the screen opens again.
    view.opening = [viewOf(unticked)];
    const html = show();
    expect(critical(html)).toEqual(["Needs a visa", "Two hotels on one night"]);
    expect(row(html, "Needs a visa")).toMatch(/>Done<\/span>/);
  });

  it("shows a handled finding at full strength, as Done with its title struck through", () => {
    const done = row(show(), "Needs a visa");

    expect(done).toMatch(/<span class="[^"]*bg-ok-soft text-ok[^"]*">Done<\/span>/);
    expect(done).toContain('class="text-headline text-ink-soft line-through"');
    expect(done).not.toContain("opacity-60");
    expect(done).not.toContain("transition-opacity");
  });

  it("names each kind of finding in plain words", () => {
    // Nothing ticked, so every chip names its kind rather than Done.
    const open = checklist.map((each) => ({ ...each, done: false }));
    const chip = (html: string, title: string) => card(html, title).match(/<span class="[^"]*">([^<]+)<\/span>/)?.[1];

    expect(chip(show("", open), "Needs a visa")).toBe("Papers");
    expect(chip(show("", open), "Two hotels on one night")).toBe("Clash");
    expect(chip(show("", open), "Roaming is dear")).toBe("Money");
    expect(chip(show("?filter=info", open), "Sockets differ")).toBe("Before you go");
  });

  it("sets each severity's findings as rows of one card, not a card each", () => {
    const html = show();
    const lists = [...html.matchAll(/<div class="[^"]*rounded-card[^"]*"><ul class="([^"]*)">([\s\S]*?)<\/ul><\/div>/g)];

    expect(lists).toHaveLength(2);
    for (const [, className] of lists) expect(className).toContain("divide-y divide-line");
    expect(lists[0][2].match(/<li /g)).toHaveLength(2);
    expect(row(html, "Two hotels on one night")).not.toContain("raised");
    expect(row(html, "Two hotels on one night")).not.toContain("rounded-card");
  });

  it("puts a finding's own tick box on its row, and leaves Pre-trip tasks to the rest", () => {
    const html = show();

    expect(row(html, "Roaming is dear")).toMatch(/<input type="checkbox"[^>]*aria-label="Roaming is dear"/);
    expect(row(html, "Needs a visa")).toMatch(/<input type="checkbox" aria-label="Needs a visa"[^>]*checked=""/);

    const tasks = panel(html, "Pre-trip tasks");
    expect(tasks).toContain("Book the airport taxi");
    expect(tasks).not.toContain("Roaming is dear");
    expect(tasks).not.toContain("Needs a visa");
    expect(tasks).toContain("Your own tasks, and ones your kind of trip needs. Findings below have their own tick boxes.");
  });

  it("folds Good to know away until it is opened", () => {
    const html = show();

    expect(html).not.toContain("Sockets differ");
    expect(html).toMatch(/<button type="button" aria-expanded="false"/);
    // Its findings' h4s still sit under an h3, for heading navigation.
    expect(html).toMatch(/<h3 class="sr-only">Good to know<\/h3><div[^>]*><button type="button" aria-expanded="false"/);
  });

  it("refuses a task typed twice when its twin is a finding below", () => {
    seed.draft = "roaming is dear";
    const tasks = panel(show(), "Pre-trip tasks");

    expect(tasks).toMatch(/<p id="[^"]*-error" class="[^"]*status-critical">Roaming is dear is already a finding below<\/p>/);
  });

  it("says Pre-trip tasks has none of its own, not that nothing is outstanding", () => {
    const tasks = panel(show("", checklist.filter((each) => each.id !== "c3")), "Pre-trip tasks");

    expect(tasks).toContain("None of your own yet. Add one below.");
    expect(tasks).not.toContain("Nothing outstanding.");
  });

  it("shows a trip-purpose task's detail and where it came from, as nothing else on the screen does", () => {
    const receipts = entry({
      id: "c4",
      label: "Keep every receipt",
      detail: "Photograph each one as you go.",
      generatedFrom: "business trip",
    });
    const tasks = panel(show("", [...checklist, receipts]), "Pre-trip tasks");

    expect(tasks).toContain("Photograph each one as you go.");
    expect(tasks).toContain(">Business trip</span>");
  });

  it("keeps the name on a done finding that was someone's job", () => {
    const assigned = checklist.map((each) => (each.id === "c1" ? { ...each, assigneeId: "b" } : each));

    expect(row(show("", assigned), "Needs a visa")).toContain('<span class="text-caption text-ink-soft">Aanya</span>');
  });

  it("keeps Whose job behind an Assign button until it is asked or answered", () => {
    const html = show();

    expect(html).not.toContain('aria-label="Whose job:');
    expect(row(html, "Roaming is dear")).toMatch(/<button type="button" aria-label="Assign: Roaming is dear"[^>]*>Assign</);
    // Leading its row, Assign pulls its text in line with the task's.
    expect(panel(html, "Pre-trip tasks")).toMatch(/aria-label="Assign: Book the airport taxi" class="[^"]*first:-ml-3/);

    // A task with a person already has its picker out, on a finding's row and in a list.
    const assigned = show(
      "",
      checklist.map((each) => (each.id === "c2" || each.id === "c3" ? { ...each, assigneeId: "b" } : each)),
    );
    expect(row(assigned, "Roaming is dear")).toContain('aria-label="Whose job: Roaming is dear"');
    expect(row(assigned, "Roaming is dear")).not.toContain(">Assign<");
    expect(panel(assigned, "Pre-trip tasks")).toContain('aria-label="Whose job: Book the airport taxi"');
  });

  it("shows the pickers at once when a list is split by person", () => {
    seed.whose = "nobody";
    const tasks = panel(show(), "Pre-trip tasks");

    expect(tasks).toContain('aria-label="Whose job: Book the airport taxi"');
    expect(tasks).not.toContain(">Assign<");
  });

  it("calls the blocker filter what the heading calls it", () => {
    const html = show();

    expect(html).toMatch(/<button type="button" aria-pressed="false"[^>]*>Fix before you fly<span/);
    expect(html).not.toContain("Fix first");
  });

  it("reads the filter from the address on arrival", () => {
    const html = show("?filter=critical");

    expect(html).toMatch(/aria-pressed="true"[^>]*>Fix before you fly</);
    expect(html).toContain("Needs a visa</h4>");
    expect(html).toContain("Two hotels on one night</h4>");
    expect(html).not.toContain("Roaming is dear</h4>");
    expect(html).not.toContain("Sockets differ");
    expect(html).not.toContain(">Good to know</span>");
  });

  it("names the screen in its title, with the trip above it", () => {
    const html = show();
    const header = html.slice(html.indexOf("<header"), html.indexOf("</header>"));

    expect(header).toMatch(/<h1[^>]*>Checks<\/h1>/);
    expect(header.indexOf("Tokyo")).toBeGreaterThan(-1);
    expect(header.indexOf("Tokyo")).toBeLessThan(header.indexOf("<h1"));
    expect(html).not.toContain("What needs attention");
  });

  it("sets a task above its Whose job control, at body size", () => {
    expect(panel(show(), "Pre-trip tasks")).toMatch(/<p class="text-body[^"]*">Book the airport taxi<\/p>/);
  });

  it("ticks and fills progress in the success colour, with the count in words beside it", () => {
    const html = show();

    expect(row(html, "Needs a visa")).toContain("border-ok bg-ok");
    expect(html).toContain("peer-hover:border-ok");
    expect(html).not.toMatch(/border-teal|bg-teal/);
    expect(html).toContain("rounded-full bg-ok transition-transform");
    expect(html).not.toContain("rounded-full bg-accent");
    expect(panel(html, "Packing list")).toContain(">0 of 2</span>");
    expect(panel(html, "Pre-trip tasks")).toContain(">0 of 1</span>");
  });

  it("marks a list's typing error with the blocker shape", () => {
    // Passport is already on the packing list.
    seed.draft = "Passport";
    const packing = panel(show(), "Packing list");

    expect(packing).toMatch(/<p id="[^"]*-error" class="[^"]*text-critical status-critical"/);
  });

  it("offers the traveller filter as one radio group that wraps instead of cutting a name off", () => {
    const html = show();
    const groups = [...html.matchAll(/<div role="radiogroup"[^>]*class="([^"]*)"/g)];

    expect(groups).toHaveLength(2);
    for (const [, className] of groups) {
      expect(className).toContain("flex-wrap");
      expect(className).not.toContain("overflow-x-auto");
    }
    expect(html).toContain('aria-label="Show pre-trip tasks for"');
    expect(html).toMatch(/<button type="button" role="radio"[^>]*aria-checked="true"[^>]*>Everyone</);
    expect(html).toMatch(/role="radio"[^>]*aria-checked="false"[^>]*>Nobody yet</);
    expect(html).not.toMatch(/aria-pressed="(true|false)"[^>]*>(Everyone|Nobody yet)</);
  });

  it("keeps both panels inside a zero-minimum track, each its own height, so neither runs past the screen", () => {
    expect(show()).toContain('class="grid grid-cols-1 items-start gap-4 lg:grid-cols-2"');
  });

  it("edges an unticked box in the field-edge token", () => {
    const html = show();

    expect(html).toContain("border-field-edge bg-surface");
    expect(html).not.toContain("border-line-strong bg-surface");
  });
});

describe("the reference data note", () => {
  beforeEach(() => {
    // 119 days after the data was checked on 1 Aug 2026, so past the 90 at which it is stale.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-28T12:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("says when the data was checked in words, and marks it stale with the warning shape", () => {
    const html = show();

    expect(html).toMatch(/<span class="[^"]*text-warning status-warning[^"]*">Checked 1 Aug 2026, about 4 months ago<\/span>/);
    expect(html).toMatch(/<p class="[^"]*text-warning status-warning">This data is more than 90 days old/);
  });
});
