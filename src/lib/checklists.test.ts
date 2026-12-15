import { describe, expect, it } from "vitest";
import type { ChecklistEntry } from "./checklists";
import { generateTasks, pairFindings, readiness } from "./checklists";
import type { Flag, Trip } from "./domain/types";
import { runChecks } from "./rules";

function flag(patch: Partial<Flag> = {}): Flag {
  return {
    id: "f1",
    severity: "critical",
    category: "compliance",
    title: "Needs a visa",
    detail: "Apply ahead.",
    itemIds: [],
    ...patch,
  };
}

function entry(patch: Partial<ChecklistEntry> = {}): ChecklistEntry {
  return {
    id: "c1",
    tripId: "t1",
    kind: "task",
    label: "Needs a visa",
    done: false,
    createdAt: "2026-09-01T00:00:00Z",
    generatedFrom: "compliance check",
    ...patch,
  };
}

describe("readiness", () => {
  it("counts a trip with nothing to do as ready rather than zero", () => {
    expect(readiness([], []).share).toBe(1);
  });

  it("drops the to-fix count when the task for that check is ticked", () => {
    const flags = [flag()];
    const before = readiness(flags, [entry({ sourceFlagId: "f1" })]);
    const after = readiness(flags, [entry({ sourceFlagId: "f1", done: true })]);

    expect(before.criticalOpen).toBe(1);
    expect(after.criticalOpen).toBe(0);
    expect(after.criticalSettled).toBe(1);
    expect(after.share).toBeGreaterThan(before.share);
  });

  it("counts open warnings apart from criticals, and drops one when its task is ticked", () => {
    const flags = [flag({ severity: "warning" })];

    expect(readiness(flags, [entry({ sourceFlagId: "f1" })]).warningOpen).toBe(1);
    expect(readiness(flags, [entry({ sourceFlagId: "f1" })]).criticalOpen).toBe(0);
    expect(readiness(flags, [entry({ sourceFlagId: "f1", done: true })]).warningOpen).toBe(0);
  });

  it("settles an older entry that has no flag id, by its label", () => {
    const after = readiness([flag()], [entry({ sourceFlagId: undefined, done: true })]);
    expect(after.criticalOpen).toBe(0);
  });

  it("moves the ring when a packing box is ticked", () => {
    const packing = [
      entry({ id: "p1", kind: "packing", label: "Passport" }),
      entry({ id: "p2", kind: "packing", label: "Adapter" }),
    ];
    const before = readiness([], packing);
    const after = readiness([], [{ ...packing[0], done: true }, packing[1]]);

    expect(before.share).toBe(0);
    expect(after.share).toBe(0.5);
  });

  it("counts a task someone typed themselves, not just generated ones", () => {
    const own = entry({ id: "o1", label: "Book the dog sitter", generatedFrom: undefined });
    expect(readiness([], [own]).total).toBe(1);
    expect(readiness([], [{ ...own, done: true }]).share).toBe(1);
  });

  it("counts a task the kind of trip added, as the Pre-trip tasks list shows it", () => {
    const receipts = entry({ id: "o1", label: "Keep every receipt", generatedFrom: "business trip" });
    expect(readiness([], [receipts]).total).toBe(1);
    expect(readiness([], [{ ...receipts, done: true }]).share).toBe(1);
  });

  it("does not count a finding's task again as one of your own", () => {
    expect(readiness([flag()], [entry({ sourceFlagId: "f1" })]).total).toBe(1);
  });

  it("ignores info-level checks, which are not work", () => {
    expect(readiness([flag({ severity: "info" })], []).total).toBe(0);
  });

  it("splits its count into checks and packing, so each can be labelled on its own", () => {
    const progress = readiness(
      [flag(), flag({ id: "f2", severity: "warning", title: "Roaming" }), flag({ id: "f3", severity: "info" })],
      [
        entry({ sourceFlagId: "f1", done: true }),
        entry({ id: "p1", kind: "packing", label: "Passport", done: true }),
        entry({ id: "p2", kind: "packing", label: "Adapter" }),
        entry({ id: "p3", kind: "packing", label: "Umbrella" }),
      ],
    );

    expect(progress.checks).toEqual({ done: 1, total: 2 });
    expect(progress.packing).toEqual({ done: 1, total: 3 });
  });
});

describe("pairing findings with their tasks", () => {
  it("pairs by id when the title has changed, and only a ticked task settles", () => {
    const task = entry({ sourceFlagId: "f1", label: "Sehej needs a visa for Japan", done: true });
    const renamed = [flag({ title: "Sehaj needs a visa for Japan" })];

    expect(pairFindings(renamed, [task]).taskFor.get("f1")).toBe(task);
    expect(pairFindings(renamed, [task]).settled.has("f1")).toBe(true);
    expect(pairFindings(renamed, [{ ...task, done: false }]).settled.has("f1")).toBe(false);
  });

  it("pairs a task saved before tasks kept the id by its title", () => {
    const task = entry({ done: true });
    expect(pairFindings([flag()], [task]).taskFor.get("f1")).toBe(task);
  });

  it("never pairs a task that has an id by its title alone", () => {
    const pairing = pairFindings([flag()], [entry({ sourceFlagId: "f9", done: true })]);

    expect(pairing.taskFor.has("f1")).toBe(false);
    expect(pairing.settled.has("f1")).toBe(false);
  });

  it("settles findings by id only", () => {
    expect([...pairFindings([flag()], [entry({ done: true })]).settled]).toEqual(["f1"]);
  });

  it("leaves paired tasks out of your own tasks", () => {
    const own = entry({ id: "o1", label: "Book the dog sitter", generatedFrom: undefined });
    expect(pairFindings([flag()], [entry({ sourceFlagId: "f1" }), own]).ownTasks).toEqual([own]);
  });

  it("does not settle a finding that turned critical since its task was ticked", () => {
    const ticked = entry({ sourceFlagId: "f1", sourceSeverity: "warning", done: true });

    expect(pairFindings([flag()], [ticked]).settled.has("f1")).toBe(false);
    expect(pairFindings([flag({ severity: "warning" })], [ticked]).settled.has("f1")).toBe(true);
  });
});

describe("pre-trip tasks from findings", () => {
  it("makes a task for a warning outside compliance, money and conflicts, such as a holiday clash", () => {
    const clash = flag({
      id: "holiday:AE",
      severity: "warning",
      category: "prep",
      title: "New Year's Day falls on a day you have plans",
    });
    expect(generateTasks([clash])).toMatchObject([{ label: clash.title, sourceFlagId: "holiday:AE" }]);
  });
});

describe("a trip without dates", () => {
  const base: Trip = {
    id: "t1",
    name: "Someday",
    homeCountry: "IN",
    destinationCountries: ["JP"],
    startDate: "2026-10-14",
    endDate: "2026-10-22",
    travelers: [
      { id: "tr1", name: "Sehej", passportCountry: "IN", passportExpiry: "2026-10-18" },
    ],
  };

  it("stays quiet about anything that depends on when you travel", () => {
    const withDates = runChecks(base, [], new Date("2026-09-16"));
    const without = runChecks({ ...base, datesTbd: true }, [], new Date("2026-09-16"));

    expect(withDates.some((entry) => entry.category === "compliance")).toBe(true);
    expect(without.some((entry) => entry.category === "compliance")).toBe(false);
    expect(without.length).toBeLessThan(withDates.length);
  });

  // Table 5 of the review, the rows with dates skipped: every pair, asked or not.
  it.each([
    ["IN", "ID", false],
    ["IN", "JP", true],
    ["US", "GB", false],
    ["IN", "AE", false],
    ["FR", "JP", true],
    ["US", "JP", false],
    ["JP", "JP", false],
    ["", "JP", false],
  ])("says nothing about entry for a %s passport to %s (visa help asked: %s)", (passport, destination, asked) => {
    const flags = runChecks(
      {
        ...base,
        datesTbd: true,
        destinationCountries: [destination],
        travelers: [
          { id: "tr1", name: "Sehej", passportCountry: passport, passportExpiry: "2031-05-01", needsVisaHelp: asked },
        ],
      },
      [],
      new Date("2026-09-16"),
    );

    expect(flags.filter((entry) => entry.category === "compliance")).toEqual([]);
  });
});
