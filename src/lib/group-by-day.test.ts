import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { TripItem } from "./domain/types";
import { groupByDay } from "./group-by-day";

function item(id: string, startsAt?: string): TripItem {
  return {
    id,
    tripId: "t1",
    title: id,
    category: "activity",
    source: "manual",
    startsAt,
    confidence: 1,
    extractionMethod: "deterministic",
    createdAt: "2026-01-01T00:00:00Z",
  };
}

const ids = (days: [string, TripItem[]][]) => days.map(([day, items]) => [day, items.map((one) => one.id)]);

describe("grouping a trip by day", () => {
  const items = [
    item("dinner", "2026-06-02T19:00:00+09:00"),
    item("unscheduled"),
    item("flight", "2026-06-01T09:00:00+09:00"),
    item("lunch", "2026-06-02T12:30:00+09:00"),
  ];

  it("files each scheduled item under its own local date, earliest day and time first", () => {
    expect(ids(groupByDay(items))).toEqual([
      ["2026-06-01", ["flight"]],
      ["2026-06-02", ["lunch", "dinner"]],
    ]);
  });

  it("lists an extra day with nothing on it, in date order, without doubling a day that has items", () => {
    expect(ids(groupByDay(items, new Map([["2026-06-04", []], ["2026-06-02", []]]).keys()))).toEqual([
      ["2026-06-01", ["flight"]],
      ["2026-06-02", ["lunch", "dinner"]],
      ["2026-06-04", []],
    ]);
  });

  const SRC = path.dirname(fileURLToPath(import.meta.url));

  it.each(["components/timeline.tsx", "app/share/page.tsx"])("is the one copy, used by %s", (file) => {
    const source = readFileSync(path.join(SRC, "..", file), "utf8");

    expect(source).toContain('import { groupByDay } from "@/lib/group-by-day";');
    expect(source).not.toContain("function groupByDay(");
  });
});
