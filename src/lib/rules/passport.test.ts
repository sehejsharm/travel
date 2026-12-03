import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Flag, Trip } from "../domain/types";
import { entryRequirements } from "./compliance";

/**
 * Table 8 of the review: is the passport valid long enough. Thailand wants six
 * months beyond the trip for a British passport, Japan none for an American
 * one, and with no passport country only the trip itself has to be outlasted.
 * A day-first trip end (22/12/2026) only arrives in a hand-edited backup.
 */

type Rule = "GB-TH" | "US-JP" | "NoPassport";

const NOW = new Date("2026-07-01T12:00:00Z");

function check(rule: Rule, endDate: string, passportExpiry: string): Flag[] {
  const [passportCountry, destination] = rule === "NoPassport" ? ["", "JP"] : rule.split("-");
  const trip: Trip = {
    id: "t1",
    name: "Away",
    homeCountry: "IN",
    destinationCountries: [destination],
    startDate: "2026-08-20",
    endDate,
    travelers: [{ id: "tr1", name: "Sehej", passportCountry, passportExpiry }],
  };
  return entryRequirements({ trip, items: [], now: NOW });
}

/** Just the passport findings, as "severity kind", in a stable order. */
function passportFindings(flags: Flag[]): string[] {
  return flags
    .filter((flag) => flag.id.startsWith("passport"))
    .map((flag) => {
      const kind = flag.id.startsWith("passport-country-missing")
        ? "add country"
        : flag.id.startsWith("passport-expiry-missing")
          ? "add expiry"
          : "too soon";
      return `${flag.severity} ${kind}`;
    })
    .sort();
}

const ROWS: [row: number, rule: Rule, end: string, expiry: string, found: string[]][] = [
  [1, "GB-TH", "2026-08-31", "2027-02-28", []],
  [2, "GB-TH", "22/12/2026", "2026-12-22", []],
  [3, "GB-TH", "22/12/2026", "2030-01-01", []],
  [4, "US-JP", "22/12/2026", "2027-06-22", []],
  [5, "NoPassport", "22/12/2026", "2026-12-22", ["info add country"]],
  [6, "GB-TH", "22/12/2026", "2026-12-21", []],
  [7, "NoPassport", "2026-12-22", "2027-06-22", ["info add country"]],
  [8, "US-JP", "2026-08-31", "2030-01-01", []],
  [9, "GB-TH", "2026-12-22", "", ["info add expiry"]],
  [10, "US-JP", "2026-12-22", "", ["info add expiry"]],
  [11, "GB-TH", "2026-12-22", "2026-12-22", ["critical too soon"]],
  [12, "US-JP", "2026-08-31", "2026-08-30", ["critical too soon"]],
  [13, "US-JP", "2026-08-31", "2027-02-28", []],
  [14, "GB-TH", "2026-12-22", "2026-12-21", ["critical too soon"]],
  [15, "NoPassport", "2026-12-22", "2030-01-01", ["info add country"]],
  [16, "NoPassport", "2026-08-31", "", ["info add country", "info add expiry"]],
  [17, "US-JP", "2026-08-31", "2026-08-31", []],
  [18, "NoPassport", "2026-12-22", "2026-12-21", ["critical too soon", "info add country"]],
  [19, "NoPassport", "2026-12-22", "2026-12-22", ["info add country"]],
  [20, "GB-TH", "2026-12-22", "2030-01-01", []],
  [21, "GB-TH", "2026-12-22", "31/02/2027x", ["info add expiry"]],
  [22, "GB-TH", "22/12/2026", "", ["info add expiry"]],
  [23, "US-JP", "2026-08-31", "31/02/2027x", ["info add expiry"]],
  [24, "NoPassport", "2026-08-31", "31/02/2027x", ["info add country", "info add expiry"]],
];

describe("is the passport valid long enough", () => {
  it.each(ROWS)("row %i: %s, trip ends %s, passport expires %s", (_row, rule, end, expiry, found) => {
    const flags = check(rule, end, expiry);

    expect(passportFindings(flags)).toEqual(found);
    for (const flag of flags) expect(`${flag.title} ${flag.detail}`).not.toContain("Invalid Date");
  });

  it("names the day six months on, and the day the passport expires", () => {
    const [flag] = check("GB-TH", "2026-12-22", "2026-12-22");
    expect(flag.detail).toBe(
      "Thailand wants 6 months of validity beyond your stay: that means valid until Tue 22 Jun, but this passport expires Tue 22 Dec.",
    );
  });

  it("names the trip's end when the passport runs out before it", () => {
    const [flag] = check("US-JP", "2026-08-31", "2026-08-30");
    expect(flag.detail).toBe("The passport expires Sun 30 Aug, before the trip ends on Mon 31 Aug.");
  });

  it("reads six months after 31 August as the end of February, leap years included", () => {
    expect(check("GB-TH", "2027-08-31", "2028-02-29")).toEqual([]);
    expect(check("GB-TH", "2027-08-31", "2028-02-28")[0].detail).toContain("valid until Tue 29 Feb");
  });
});

/** The review's time-zone table: the same passport, judged on phones set to five zones. */
const ZONES: [zone: string, julyOffset: number][] = [
  ["UTC", 0],
  ["Asia/Kolkata", -330],
  ["Europe/London", -60],
  ["America/New_York", 240],
  ["Pacific/Auckland", -720],
];

describe.each(ZONES)("on a phone set to %s", (zone, julyOffset) => {
  const before = process.env.TZ;

  beforeEach(() => {
    process.env.TZ = zone;
  });

  afterEach(() => {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  });

  it("is really in that zone", () => {
    expect(new Date("2026-07-01T12:00:00Z").getTimezoneOffset()).toBe(julyOffset);
  });

  it("needs the passport valid until 22 June for a trip ending 22 December", () => {
    expect(check("GB-TH", "2026-12-22", "2027-06-21")[0].detail).toContain(
      "valid until Tue 22 Jun, but this passport expires Mon 21 Jun",
    );
    expect(check("GB-TH", "2026-12-22", "2027-06-22")).toEqual([]);
  });

  it("needs it valid until 28 February for a trip ending 31 August", () => {
    expect(check("GB-TH", "2026-08-31", "2027-02-27")[0].detail).toContain("valid until Sun 28 Feb");
    expect(check("GB-TH", "2026-08-31", "2027-03-03")).toEqual([]);
  });

  it("asks for an expiry written another way instead of guessing its day", () => {
    expect(passportFindings(check("GB-TH", "2026-12-22", "22 Jun 2027"))).toEqual(["info add expiry"]);
  });
});
