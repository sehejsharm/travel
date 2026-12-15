import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pairFindings, readiness, type ChecklistEntry } from "../checklists";
import type { CostStatus } from "../domain/types";
import type { ItemDraft } from "../extract/types";
import { primeHolidays } from "../reference/holidays";
import { runChecks } from "../rules";
import {
  addChecklistEntry,
  addItem,
  createTrip,
  emptyState,
  getSnapshot,
  removeItem,
  replaceState,
  setChecklistAssignee,
  setChecklistDone,
  tripItems,
  updateItem,
  updateTraveler,
  updateTrip,
} from "./state";

/**
 * The packing list and pre-trip tasks are rebuilt from the trip on every
 * write. These move a trip's dates and check that the list follows, rather
 * than keeping the old line beside the new one.
 */

function tokyo(): string {
  return createTrip({
    name: "Tokyo",
    homeCountry: "IN",
    destinationCountries: ["JP"],
    startDate: "2026-10-14",
    endDate: "2026-10-22",
    travelers: [{ name: "Sehej" }, { name: "Aanya" }],
  });
}

const packing = (tripId: string) =>
  getSnapshot().checklist.filter((entry) => entry.tripId === tripId && entry.kind === "packing");

const layers = (tripId: string) =>
  packing(tripId).filter((entry) => entry.label.startsWith("Layers for"));

/** Moved to late November, when Tokyo's seasonal range is a different one. */
const LATER = { startDate: "2026-11-28", endDate: "2026-12-06" };

beforeEach(() => {
  replaceState(emptyState());
});

describe("generated checklist entries after the trip changes", () => {
  it("replaces an untouched line whose basis moved, instead of keeping both", () => {
    const tripId = tokyo();
    const [before] = layers(tripId);
    expect(layers(tripId)).toHaveLength(1);

    updateTrip(tripId, LATER);

    const after = layers(tripId);
    expect(after).toHaveLength(1);
    expect(after[0].label).not.toBe(before.label);
    // Both spans are 8 nights, so that line is still the one it was.
    expect(packing(tripId).filter((entry) => entry.label.startsWith("Clothes for"))).toHaveLength(1);
  });

  it("drops the old trip length once the dates make a different one", () => {
    const tripId = tokyo();
    updateTrip(tripId, { endDate: "2026-10-18" });

    expect(
      packing(tripId)
        .filter((entry) => entry.label.startsWith("Clothes for"))
        .map((entry) => entry.label),
    ).toEqual(["Clothes for 4 nights"]);
  });

  it("packs for at least one night, even for a trip back the same day", () => {
    const tripId = tokyo();
    updateTrip(tripId, { endDate: "2026-10-14" });

    expect(packing(tripId).filter((entry) => entry.label.startsWith("Clothes for")).map((entry) => entry.label)).toEqual([
      "Clothes for 1 night",
    ]);
  });

  it("keeps a line someone ticked or took on, beside the new one", () => {
    const tripId = tokyo();
    const [ticked] = layers(tripId);
    setChecklistDone(ticked.id, true);
    const clothes = packing(tripId).find((entry) => entry.label.startsWith("Clothes for"))!;
    const traveler = getSnapshot().trips[0].travelers[0];
    setChecklistAssignee(clothes.id, traveler.id);

    updateTrip(tripId, { ...LATER, endDate: "2026-12-02" });

    expect(layers(tripId).map((entry) => entry.id)).toContain(ticked.id);
    expect(layers(tripId)).toHaveLength(2);
    expect(packing(tripId).find((entry) => entry.id === clothes.id)).toMatchObject({
      assigneeId: traveler.id,
    });
  });

  it("never removes a line a person typed", () => {
    const tripId = tokyo();
    addChecklistEntry(tripId, "packing", "Layers for the plane");

    updateTrip(tripId, LATER);

    expect(packing(tripId).map((entry) => entry.label)).toContain("Layers for the plane");
  });

  it("leaves another trip's list alone", () => {
    const first = tokyo();
    const firstList = packing(first);
    createTrip({
      name: "London",
      homeCountry: "IN",
      destinationCountries: ["GB"],
      startDate: "2026-07-01",
      endDate: "2026-07-05",
    });

    expect(packing(first)).toEqual(firstList);
  });
});

/*
 * A finding's task is the same task however the finding is worded, so it is
 * found again by the finding's id. The compliance checks read today's date,
 * so these fix it and use trips that are still to come.
 */
describe("finding tasks", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-14T12:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const tasks = (tripId: string) =>
    getSnapshot().checklist.filter((entry) => entry.tripId === tripId && entry.kind === "task");

  const view = (tripId: string) => {
    const state = getSnapshot();
    const trip = state.trips.find((candidate) => candidate.id === tripId)!;
    const flags = runChecks(trip, tripItems(state, tripId), new Date());
    const checklist = state.checklist.filter((entry) => entry.tripId === tripId);
    return { trip, flags, checklist, progress: readiness(flags, checklist) };
  };

  const spend = (tripId: string, amount: number, costStatus: CostStatus = "actual") =>
    file(tripId, {
      title: `Booking for ${amount}`,
      category: "booking",
      source: "manual",
      cost: { amount, currency: "GBP" },
      costStatus,
    });

  const file = (tripId: string, draft: ItemDraft) =>
    addItem(tripId, draft, { confidence: 1, extractionMethod: "deterministic" });

  function japan(passportCountry = "IN"): string {
    return createTrip({
      name: "Tokyo",
      homeCountry: "IN",
      destinationCountries: ["JP"],
      startDate: "2027-02-10",
      endDate: "2027-02-18",
      travelers: [{ name: "Sehej", passportCountry, passportExpiry: "2035-01-01" }],
    });
  }

  it("saves every finding's id on its task", () => {
    const tripId = japan();
    const findings = view(tripId).flags.filter((flag) => flag.severity !== "info");

    expect(findings.length).toBeGreaterThan(0);
    expect(findings.map((flag) => tasks(tripId).find((task) => task.sourceFlagId === flag.id)?.label)).toEqual(
      findings.map((flag) => flag.title),
    );
  });

  it("gives two travellers with one finding title a task each", () => {
    const tripId = createTrip({
      name: "Singapore",
      homeCountry: "IN",
      destinationCountries: ["SG"],
      startDate: "2027-02-10",
      endDate: "2027-02-14",
      travelers: [
        { name: "Sehej", passportCountry: "IN", passportExpiry: "2035-01-01" },
        { name: "Aanya", passportCountry: "IN", passportExpiry: "2035-01-01" },
      ],
    });
    const travelers = view(tripId).trip.travelers;

    expect(
      tasks(tripId)
        .filter((task) => task.label === "Singapore: SG Arrival Card within 3 days of arrival")
        .map((task) => task.sourceFlagId),
    ).toEqual(travelers.map((traveler) => `authorisation:${traveler.id}:SG`));
  });

  it("adopts a ticked task saved before tasks kept the id, rather than adding a second", () => {
    const legacy: ChecklistEntry = {
      id: "chk-legacy",
      tripId: "trip-legacy",
      kind: "task",
      label: "Sehej needs a visa for Japan",
      generatedFrom: "compliance check",
      done: true,
      createdAt: "2026-11-01T00:00:00Z",
    };
    replaceState({
      trips: [
        {
          id: "trip-legacy",
          name: "Tokyo",
          homeCountry: "IN",
          destinationCountries: ["JP"],
          startDate: "2027-02-10",
          endDate: "2027-02-18",
          travelers: [{ id: "tr1", name: "Sehej", passportCountry: "IN", passportExpiry: "2035-01-01" }],
        },
      ],
      activeTripId: "trip-legacy",
      items: [],
      checklist: [legacy],
      advice: [],
    });

    expect(tasks("trip-legacy").filter((task) => task.label === legacy.label)).toMatchObject([
      { id: "chk-legacy", done: true, sourceFlagId: "visa:tr1:JP" },
    ]);
  });

  it("keeps a visa task ticked when its traveller is renamed", () => {
    const tripId = japan();
    const traveler = view(tripId).trip.travelers[0];
    const visa = tasks(tripId).find((task) => task.label === "Sehej needs a visa for Japan")!;
    setChecklistDone(visa.id, true);

    updateTraveler(tripId, traveler.id, { name: "Sehaj" });

    expect(
      tasks(tripId).filter(
        (task) => task.sourceFlagId === `visa:${traveler.id}:JP` || task.label.endsWith("needs a visa for Japan"),
      ),
    ).toMatchObject([{ id: visa.id, done: true, label: "Sehaj needs a visa for Japan" }]);
    expect(view(tripId).progress.criticalOpen).toBe(0);
  });

  it("opens a ticked visa finding again when it turns critical under the same id", () => {
    const tripId = japan("BR");
    const traveler = view(tripId).trip.travelers[0];
    const unknown = tasks(tripId).find((task) => task.label === "Entry rules for Japan are not in the dataset")!;
    setChecklistDone(unknown.id, true);

    updateTraveler(tripId, traveler.id, { passportCountry: "IN" });

    expect(tasks(tripId).find((task) => task.id === unknown.id)).toBeUndefined();
    expect(tasks(tripId).filter((task) => task.sourceFlagId === `visa:${traveler.id}:JP`)).toMatchObject([
      { done: false, label: "Sehej needs a visa for Japan" },
    ]);
    expect(view(tripId).progress.criticalOpen).toBe(1);
  });

  it("lets an unticked visa task follow its finding's severity, so a tick then holds", () => {
    const tripId = japan("BR");
    const traveler = view(tripId).trip.travelers[0];
    const task = tasks(tripId).find((entry) => entry.label === "Entry rules for Japan are not in the dataset")!;

    updateTraveler(tripId, traveler.id, { passportCountry: "IN" });
    expect(tasks(tripId).find((entry) => entry.id === task.id)?.label).toBe("Sehej needs a visa for Japan");
    setChecklistDone(task.id, true);

    expect(tasks(tripId).find((entry) => entry.id === task.id)?.done).toBe(true);
    expect(view(tripId).progress.criticalOpen).toBe(0);
  });

  describe("the budget finding", () => {
    const budgetTrip = (budgetAmount: number) =>
      createTrip({
        name: "Paris",
        homeCountry: "GB",
        destinationCountries: ["FR"],
        startDate: "2027-03-01",
        endDate: "2027-03-05",
        budgetAmount,
        budgetCurrency: "GBP",
        travelers: [{ name: "Sehej" }],
      });

    const budget = (tripId: string) =>
      tasks(tripId).filter((task) => task.label.startsWith("Filed spend is over budget"));

    it("opens again when the overspend grows past its ticked amount", () => {
      const tripId = budgetTrip(100);
      const traveler = view(tripId).trip.travelers[0];

      spend(tripId, 150);
      const [fifty] = budget(tripId);
      expect(fifty.label).toBe("Filed spend is over budget by £50.00");
      setChecklistDone(fifty.id, true);
      setChecklistAssignee(fifty.id, traveler.id);

      // The old tick is retired, and whoever had the job keeps it.
      const extra = spend(tripId, 30);
      expect(budget(tripId)).toMatchObject([
        {
          done: false,
          label: "Filed spend is over budget by £80.00",
          sourceFlagId: "budget:over",
          assigneeId: traveler.id,
        },
      ]);
      expect(budget(tripId)[0].id).not.toBe(fifty.id);
      expect(view(tripId).progress.warningOpen).toBe(1);

      // Ticked at £80, it stays settled as the overspend falls, and says by how much.
      setChecklistDone(budget(tripId)[0].id, true);
      removeItem(extra.id);
      expect(budget(tripId)).toMatchObject([{ done: true, label: "Filed spend is over budget by £50.00" }]);
      expect(pairFindings(view(tripId).flags, view(tripId).checklist).settled.has("budget:over")).toBe(true);

      // Growth past the amount the label now shows opens it again.
      spend(tripId, 10);
      expect(budget(tripId)).toMatchObject([{ done: false, label: "Filed spend is over budget by £60.00" }]);
    });

    it("stays settled when marking a booking paid only changes the order of the sum", () => {
      const tripId = budgetTrip(50);
      spend(tripId, 12.1, "estimated");
      spend(tripId, 45.2);
      const deposit = spend(tripId, 0.7, "estimated");
      const [eight] = budget(tripId);
      expect(eight.label).toBe("Filed spend is over budget by £8.00");
      setChecklistDone(eight.id, true);

      updateItem(deposit.id, { costStatus: "actual" });

      expect(budget(tripId)).toMatchObject([{ id: eight.id, done: true }]);
    });

    it("follows the overspend while unticked, so a tick at the new amount holds", () => {
      const tripId = budgetTrip(100);
      spend(tripId, 150);
      const [task] = budget(tripId);

      spend(tripId, 30);
      expect(budget(tripId)).toMatchObject([{ id: task.id, label: "Filed spend is over budget by £80.00" }]);
      setChecklistDone(task.id, true);

      expect(budget(tripId)).toMatchObject([{ id: task.id, done: true }]);
    });

    it("stays with its own task when an older task's title comes round again", () => {
      const tripId = budgetTrip(100);
      spend(tripId, 150);
      const extra = spend(tripId, 30);
      // Ticked before tasks kept their finding's id, at an overspend since gone.
      const legacy: ChecklistEntry = {
        id: "chk-legacy",
        tripId,
        kind: "task",
        label: "Filed spend is over budget by £50.00",
        generatedFrom: "money check",
        done: true,
        createdAt: "2026-11-01T00:00:00Z",
      };
      replaceState({ ...getSnapshot(), checklist: [legacy, ...getSnapshot().checklist] });
      const paired = () => budget(tripId).filter((task) => task.sourceFlagId === "budget:over");
      const [eighty] = paired();
      setChecklistDone(eighty.id, true);

      removeItem(extra.id);
      expect(paired()).toMatchObject([{ id: eighty.id, done: true, label: "Filed spend is over budget by £50.00" }]);

      // Grown past that, it opens again and stays open on the next write.
      spend(tripId, 10);
      updateTrip(tripId, { name: "Paris in spring" });
      expect(paired()).toMatchObject([{ done: false, label: "Filed spend is over budget by £60.00" }]);
      expect(view(tripId).progress.warningOpen).toBe(1);
    });
  });

  describe("a lodging gap ticked at two nights", () => {
    function paris() {
      const tripId = createTrip({
        name: "Paris",
        homeCountry: "GB",
        destinationCountries: ["FR"],
        startDate: "2027-03-01",
        endDate: "2027-03-05",
      });
      // Covers the nights of 1 and 2 March, leaving the 3rd and 4th.
      const stay = file(tripId, {
        title: "Hotel",
        category: "booking",
        bookingKind: "lodging",
        source: "manual",
        startsAt: "2027-03-01T15:00:00",
        endsAt: "2027-03-03T10:00:00",
      });
      const gap = () => tasks(tripId).filter((task) => task.label.includes("with nowhere booked"));
      const [two] = gap();
      expect(two.label).toBe("2 nights with nowhere booked");
      setChecklistDone(two.id, true);
      return { stay, gap, two };
    }

    it("opens again when a third night goes uncovered", () => {
      const { stay, gap, two } = paris();
      updateItem(stay.id, { endsAt: "2027-03-02T10:00:00" });

      expect(gap()).toMatchObject([{ done: false, label: "3 nights with nowhere booked" }]);
      expect(gap()[0].id).not.toBe(two.id);
    });

    it("stays settled when one of the nights is booked", () => {
      const { stay, gap, two } = paris();
      updateItem(stay.id, { endsAt: "2027-03-04T10:00:00" });

      expect(gap()).toMatchObject([{ id: two.id, done: true, label: "1 night with nowhere booked" }]);
    });
  });

  it("gives a holiday clash a task as soon as the country's calendar arrives", () => {
    const tripId = createTrip({
      name: "Dubai",
      homeCountry: "IN",
      destinationCountries: ["AE"],
      startDate: "2026-12-30",
      endDate: "2027-01-03",
    });
    file(tripId, { title: "Desert drive", category: "activity", source: "manual", startsAt: "2027-01-01T10:00:00" });
    expect(tasks(tripId).some((task) => task.sourceFlagId === "holiday:AE")).toBe(false);

    // Nothing else is written: the calendar arriving is enough.
    primeHolidays("AE", { from: 2027, to: 2027, entries: [["2027-01-01", "public", "New Year's Day", ""]] });

    const clash = tasks(tripId).find((task) => task.sourceFlagId === "holiday:AE");
    expect(clash).toMatchObject({ done: false, label: "New Year's Day falls on a day you have plans" });

    setChecklistDone(clash!.id, true);
    expect(pairFindings(view(tripId).flags, view(tripId).checklist).settled.has("holiday:AE")).toBe(true);
  });
});
