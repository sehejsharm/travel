import type { TripItem } from "@/lib/domain/types";
import { localDateKey } from "@/lib/rules";

/**
 * Scheduled items by the day they start on, earliest day first and each day in
 * time order. Extra days are listed even with nothing planned on them.
 */
export function groupByDay(
  items: TripItem[],
  extraDays: Iterable<string> = [],
): [string, TripItem[]][] {
  const byDay = new Map<string, TripItem[]>();

  for (const item of items) {
    if (!item.startsAt) continue;
    const key = localDateKey(item.startsAt);
    byDay.set(key, [...(byDay.get(key) ?? []), item]);
  }
  for (const day of extraDays) if (!byDay.has(day)) byDay.set(day, []);

  return [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, dayItems]) => [
      day,
      dayItems.sort((a, b) => Date.parse(a.startsAt!) - Date.parse(b.startsAt!)),
    ]);
}
