import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { Trip } from "./domain/types";
import { buildRecap } from "./recap";

const trip: Trip = {
  id: "t1",
  name: "Tokyo",
  homeCountry: "GB",
  destinationCountries: ["JP"],
  startDate: "2026-10-14",
  endDate: "2026-10-22",
  travelers: [],
};

const nights = (patch: Partial<Trip>) => buildRecap({ ...trip, ...patch }, [], new Date("2026-11-01")).nights;

describe("the recap's night count", () => {
  it("counts the nights between leaving and coming back", () => {
    expect(nights({})).toBe(8);
  });

  it("is never below none", () => {
    expect(nights({ endDate: "2026-10-14" })).toBe(0);
    expect(nights({ endDate: "2026-10-10" })).toBe(0);
  });
});

describe("night counts", () => {
  const SRC = path.dirname(fileURLToPath(import.meta.url));

  it.each(["lib/recap.ts", "lib/checklists.ts", "components/trip-form.tsx"])(
    "are worked out with the checks' daysBetween, not a copy of it: %s",
    (file) => {
      const source = readFileSync(path.join(SRC, "..", file), "utf8");

      expect(source).toContain("daysBetween(");
      expect(source).not.toContain("86_400_000");
    },
  );
});
