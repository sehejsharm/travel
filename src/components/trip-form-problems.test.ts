import { describe, expect, it } from "vitest";
import type { TripLeg } from "@/lib/domain/types";
import { tripFormProblems, type Kind, type TripFormFields } from "./trip-form-problems";

/*
 * Table 7 of the review: the trip form's checks, pairwise. Each row is one
 * form a person could fill in; its result is the first problem the cursor
 * goes to, or A when the button is greyed out, or J when the trip saves.
 */

const START = "2026-10-14";

const WHERE = {
  None: { destinations: [], destinationQuery: "" },
  One: { destinations: ["JP"], destinationQuery: "" },
  Two: { destinations: ["JP", "TH"], destinationQuery: "" },
  TypedNotPicked: { destinations: [], destinationQuery: "Kyo" },
};
const NAME = { Blank: "", Typed: "Autumn" };
const START_DAY = { Valid: START, Partial: "" };
const END_DAY = { After: "2026-10-22", SameDay: START, Before: "2026-10-10" };
const PEOPLE = {
  NA: { travelers: [], travelerName: "" },
  None: { travelers: [], travelerName: "" },
  Added: { travelers: [{ name: "Sehej" }], travelerName: "" },
  PendingName: { travelers: [], travelerName: "Asha" },
  // The year typed short, which a date field reads as 0026.
  BadExpiry: { travelers: [{ name: "Sehej", passportExpiry: "0026-05-01" }], travelerName: "" },
};
const LEGS: Record<string, TripLeg[]> = {
  None: [],
  Inside: [{ id: "l1", countryCode: "TH", startDate: START, endDate: START }],
  // Starts after every end the table uses.
  Outside: [{ id: "l1", countryCode: "TH", startDate: "2026-10-25", endDate: "2026-10-26" }],
};
const BUDGET = { Empty: "", Valid: "50000", Text: "abc", Zero: "0" };

/** A, the greyed-out button; B to I, the first problem; J, saved. */
const RESULT: Record<string, Kind | "blank" | "saved"> = {
  A: "blank",
  B: "destination",
  C: "start",
  D: "end",
  E: "traveler-name",
  F: "traveler-expiry",
  G: "leg",
  I: "budget-amount",
  J: "saved",
};

// Mode Where Name Dates Start End People Legs Budget = Result, as table 7 has them.
const TABLE = `
 1 New  None           Blank Known   Valid   SameDay None        None    Valid A
 2 New  TypedNotPicked Typed Skipped Valid   After   BadExpiry   None    Valid B
 3 New  Two            Blank Known   Partial SameDay BadExpiry   Outside Zero  C
 4 Edit Two            Blank Known   Valid   Before  NA          Inside  Text  D
 5 New  None           Typed Skipped Partial Before  BadExpiry   None    Empty F
 6 New  Two            Typed Known   Partial Before  PendingName Outside Valid C
 7 New  Two            Typed Known   Partial SameDay Added       Inside  Valid C
 8 New  TypedNotPicked Blank Skipped Partial SameDay Added       None    Text  B
 9 New  One            Blank Known   Valid   After   Added       None    Empty J
10 New  One            Typed Skipped Partial After   None        None    Zero  I
11 Edit Two            Typed Known   Valid   SameDay NA          Outside Empty G
12 New  Two            Blank Known   Valid   After   None        Outside Text  G
13 New  TypedNotPicked Blank Skipped Valid   Before  PendingName None    Zero  B
14 New  None           Typed Skipped Partial After   Added       None    Zero  I
15 Edit TypedNotPicked Typed Skipped Partial After   NA          None    Zero  B
16 New  None           Typed Skipped Partial SameDay PendingName None    Text  E
17 New  One            Blank Known   Partial Before  PendingName None    Valid C
18 New  Two            Typed Known   Valid   After   BadExpiry   Inside  Text  F
19 Edit One            Typed Known   Valid   SameDay NA          None    Valid J
20 New  Two            Typed Known   Partial After   PendingName Inside  Empty C
21 New  One            Typed Skipped Partial SameDay BadExpiry   None    Text  F
22 Edit None           Typed Skipped Valid   Before  NA          None    Zero  I
23 New  Two            Blank Known   Valid   Before  None        Inside  Empty D
24 New  TypedNotPicked Blank Known   Partial SameDay None        None    Empty B
25 New  Two            Blank Skipped Partial Before  Added       None    Zero  I
26 New  Two            Typed Known   Valid   After   Added       Inside  Zero  I
27 New  Two            Blank Known   Valid   SameDay Added       Outside Valid G
`;

const rows = TABLE.trim()
  .split("\n")
  .map((line) => {
    const [row, mode, where, name, dates, start, end, people, legs, budget, result] = line.trim().split(/\s+/);
    const fields: TripFormFields = {
      mode: mode === "Edit" ? "edit" : "new",
      ...WHERE[where as keyof typeof WHERE],
      name: NAME[name as keyof typeof NAME],
      datesTbd: dates === "Skipped",
      startDate: START_DAY[start as keyof typeof START_DAY],
      endDate: END_DAY[end as keyof typeof END_DAY],
      ...PEOPLE[people as keyof typeof PEOPLE],
      legs: LEGS[legs],
      budgetAmount: BUDGET[budget as keyof typeof BUDGET],
      budgetCurrency: "INR",
    };
    return { row: Number(row), line: line.trim(), fields, expected: RESULT[result] };
  });

describe("the trip form's checks, table 7", () => {
  it("has all 27 rows", () => {
    expect(rows.map(({ row }) => row)).toEqual(Array.from({ length: 27 }, (_, index) => index + 1));
  });

  it.each(rows)("row $line", ({ fields, expected }) => {
    const { blank, problems } = tripFormProblems(fields);

    if (expected === "blank") {
      expect(blank).toBe(true);
    } else if (expected === "saved") {
      expect(blank).toBe(false);
      expect(problems).toEqual([]);
    } else {
      expect(blank).toBe(false);
      expect(problems[0]).toBe(expected);
    }
  });

  it("is blank when editing a trip with no name and no destination, whatever else is filled in", () => {
    const { blank } = tripFormProblems({
      mode: "edit",
      name: " ",
      destinations: [],
      destinationQuery: "",
      startDate: START,
      endDate: "2026-10-22",
      datesTbd: false,
      travelerName: "",
      travelers: [],
      legs: [],
      budgetAmount: "50000",
      budgetCurrency: "INR",
    });

    expect(blank).toBe(true);
  });

  it("lists every problem in the order they are on screen", () => {
    // Row 3: the leaving date, the expiry and the budget are wrong at once; the leg cannot be
    // judged while the leaving date is half typed, so it is not listed.
    expect(tripFormProblems(rows[2].fields).problems).toEqual(["start", "traveler-expiry", "budget-amount"]);
    // Row 12, with dates the leg can be judged against.
    expect(tripFormProblems(rows[11].fields).problems).toEqual(["leg", "budget-amount"]);
  });
});
