/**
 * Helpers the holiday rule tests share. The name does not end in .test.ts,
 * so vitest never runs this file as a test of its own.
 */

type EntriesOf = (year: number) => { date: string; name: string; kind: string }[];

/** [name, ...dates]: published dates, each of which the rule must give. */
export type Table = [name: string, ...dates: string[]][];

/** The kinds that give a day off work. */
export const DAYS_OFF = new Set(["public", "bank", "optional"]);

/** Mismatches as "name: wanted …, got …", so a failure says what moved. */
export function mismatches(entriesOf: EntriesOf, table: Table): string[] {
  const out: string[] = [];
  for (const [name, ...dates] of table) {
    for (const date of dates) {
      const got = entriesOf(Number(date.slice(0, 4)))
        .filter((entry) => entry.name === name)
        .map((entry) => entry.date);
      if (!got.includes(date)) out.push(`${name}: wanted ${date}, got ${got.join(" and ") || "nothing"}`);
    }
  }
  return out;
}

/** Every date a name has in a year, sorted. */
export function datesOf(entriesOf: EntriesOf, name: string, year: number): string[] {
  return entriesOf(year)
    .filter((entry) => entry.name === name)
    .map((entry) => entry.date)
    .sort();
}

/** Every day off a name, or any name matching a pattern, has in a year, sorted. */
export function daysOffOf(entriesOf: EntriesOf, name: string | RegExp, year: number, kinds = DAYS_OFF): string[] {
  return entriesOf(year)
    .filter((entry) => (typeof name === "string" ? entry.name === name : name.test(entry.name)) && kinds.has(entry.kind))
    .map((entry) => entry.date)
    .sort();
}
