import type { Flag, FlagSeverity, Trip, TripItem } from "./domain/types";
import { weatherFor } from "./reference/climate";
import { getCountry } from "./reference/countries";
import { affected, daysBetween, destinationCountries, nameList, originGroups } from "./rules/shared";
import { getPurpose } from "./trip-purpose";

export type ChecklistKind = "packing" | "task";

export interface ChecklistEntry {
  id: string;
  tripId: string;
  kind: ChecklistKind;
  label: string;
  detail?: string;
  /** Set where the entry was generated rather than typed by a person. */
  generatedFrom?: string;
  /** The check this came from, so ticking it can settle that check. */
  sourceFlagId?: string;
  /** How much of that check there was when it was ticked, so more opens it again. */
  sourceAmount?: number;
  /** How serious that check was when it was ticked, so a worse one opens it again. */
  sourceSeverity?: FlagSeverity;
  assigneeId?: string;
  done: boolean;
  createdAt: string;
}

export type GeneratedEntry = Pick<
  ChecklistEntry,
  "label" | "detail" | "generatedFrom" | "sourceFlagId" | "sourceAmount" | "sourceSeverity"
>;

const BASE_PACKING: GeneratedEntry[] = [
  { label: "Passport", generatedFrom: "every trip" },
  { label: "Phone charger", generatedFrom: "every trip" },
  { label: "Card that works abroad", generatedFrom: "every trip" },
];

/**
 * Builds the packing list from the trip itself — the weather where you are
 * going, the sockets there, how long you are away, and what you have filed to
 * do — rather than from a generic template.
 */
export function generatePacking(trip: Trip, items: TripItem[]): GeneratedEntry[] {
  const entries = [...BASE_PACKING];
  const origins = originGroups(trip);
  const nights = Math.max(1, Math.round(daysBetween(trip.startDate, trip.endDate)));

  entries.push({
    label: `Clothes for ${nights} night${nights === 1 ? "" : "s"}`,
    detail: "Laundry once is usually lighter than packing for every day.",
    generatedFrom: "trip length",
  });

  for (const code of destinationCountries(trip, items)) {
    const country = getCountry(code);
    if (!country) continue;

    const weather = weatherFor(code, trip.startDate, trip.endDate);
    if (weather) {
      entries.push({
        label: `Layers for ${weather.lowC}–${weather.highC}°C`,
        detail: `Seasonal normals for ${weather.referenceCity} across your dates.`,
        generatedFrom: `${country.name} climate`,
      });

      if (weather.lowC <= 10) {
        entries.push({
          label: "Warm layer",
          detail: `Nights drop to about ${weather.lowC}°C in ${country.name}.`,
          generatedFrom: `${country.name} climate`,
        });
      }
      if (weather.highC >= 28) {
        entries.push({
          label: "Sun protection",
          detail: `Days reach about ${weather.highC}°C in ${country.name}.`,
          generatedFrom: `${country.name} climate`,
        });
      }
      if (weather.wet) {
        entries.push({
          label: "Rain jacket or umbrella",
          detail: `You are travelling in ${country.name}'s wet season.`,
          generatedFrom: `${country.name} climate`,
        });
      }
    }

    // Whose plugs fit depends on where each person set off from — but the
    // adapter itself usually does not, so this packs one line unless the
    // answer genuinely differs across the party.
    const needsAdapter = affected(origins, (group) => {
      const from = getCountry(group.countryCode);
      return Boolean(from) && !country.plugTypes.some((type) => from!.plugTypes.includes(type));
    });

    if (needsAdapter) {
      const froms = needsAdapter.groups
        .map((group) => getCountry(group.countryCode))
        .filter((from): from is NonNullable<typeof from> => Boolean(from));

      entries.push({
        label: needsAdapter.everyone
          ? `Type ${country.plugTypes.join("/")} plug adapter`
          : `Type ${country.plugTypes.join("/")} plug adapter for ${nameList(needsAdapter.travelers)}`,
        detail: `${country.name} sockets will not take ${froms
          .map((from) => `Type ${from.plugTypes.join(", ")}${origins.length > 1 ? ` (${from.name})` : ""}`)
          .join(" or ")} plugs.`,
        generatedFrom: `${country.name} sockets`,
      });
    }

    if (country.cashPreference === "cash-heavy") {
      entries.push({
        label: `Cash in ${country.currency}`,
        detail: `Plenty of places in ${country.name} take nothing else.`,
        generatedFrom: `${country.name} payments`,
      });
    }
  }

  const walking = items.filter(
    (item) => item.category === "place" || item.category === "activity",
  ).length;
  if (walking >= 5) {
    entries.push({
      label: "Shoes you can walk all day in",
      detail: `${walking} places and activities are filed for this trip.`,
      generatedFrom: "your filed items",
    });
  }

  return dedupe(entries);
}

/**
 * Pre-trip tasks come from the checks — anything that needs doing before
 * departure becomes something you can tick off, instead of a warning you read
 * once and forget.
 */
/**
 * Tasks a kind of trip always seems to need, regardless of what the checks
 * found. Business travel is the clear case: nothing in the plan tells you to
 * keep receipts, but every business traveller has to.
 */
export function purposeTasks(trip: Trip): GeneratedEntry[] {
  return (getPurpose(trip.purpose)?.tasks ?? []).map((task) => ({
    label: task.label,
    detail: task.detail,
    generatedFrom: `${getPurpose(trip.purpose)?.label.toLowerCase()} trip`,
  }));
}

export function generateTasks(flags: Flag[]): GeneratedEntry[] {
  return dedupe(
    flags.filter(needsAction).map((flag) => ({
      label: flag.title,
      detail: flag.detail,
      generatedFrom: `${flag.category} check`,
      sourceFlagId: flag.id,
      sourceAmount: flag.amount,
      sourceSeverity: flag.severity,
    })),
    // By id, not title: two travellers' "Singapore: SG Arrival Card" are two
    // findings, and each needs its own tick box.
    (entry) => entry.sourceFlagId!,
  );
}

function dedupe(
  entries: GeneratedEntry[],
  key: (entry: GeneratedEntry) => string = (entry) => entry.label,
): GeneratedEntry[] {
  const seen = new Set<string>();
  return entries.filter((entry) => {
    if (seen.has(key(entry))) return false;
    seen.add(key(entry));
    return true;
  });
}

/* ------------------------------------------- findings and their tasks */

/** The one meaning of "needs action": every finding above info is work, and has a task. */
function needsAction(flag: Flag): boolean {
  return flag.severity !== "info";
}

const RANK: Record<FlagSeverity, number> = { info: 0, warning: 1, critical: 2 };

/**
 * Whether a task is the one for a finding, given as the task the finding
 * makes. By id, and by title only for a task saved before tasks kept the id.
 */
function settles(task: ChecklistEntry, finding: GeneratedEntry): boolean {
  if (task.kind !== "task") return false;
  return task.sourceFlagId ? task.sourceFlagId === finding.sourceFlagId : task.label === finding.label;
}

/**
 * The finding is more serious than when its task was ticked, so the tick no
 * longer covers it: one id can be a warning first and a visa needed later,
 * and an overspend can grow.
 */
function worse(task: ChecklistEntry, finding: GeneratedEntry): boolean {
  return (
    (task.sourceSeverity !== undefined && RANK[finding.sourceSeverity!] > RANK[task.sourceSeverity]) ||
    (task.sourceAmount !== undefined &&
      finding.sourceAmount !== undefined &&
      finding.sourceAmount > task.sourceAmount)
  );
}

/**
 * Pairs each finding with its task, one task to a finding. A task that carries
 * the finding's id wins over one matched by title, so an old task whose title
 * comes round again cannot take the finding from its own task.
 */
function claim(
  findings: GeneratedEntry[],
  checklist: ChecklistEntry[],
): Map<ChecklistEntry, GeneratedEntry> {
  const pairs = new Map<ChecklistEntry, GeneratedEntry>();
  for (const finding of findings) {
    const matches = checklist.filter((entry) => !pairs.has(entry) && settles(entry, finding));
    const task = matches.find((entry) => entry.sourceFlagId) ?? matches[0];
    if (task) pairs.set(task, finding);
  }
  return pairs;
}

export interface Pairing {
  /** The task that ticks off each finding that needs action, by finding id. */
  taskFor: Map<string, ChecklistEntry>;
  /** Ids of the findings a ticked task has handled. */
  settled: Set<string>;
  /** Every task no current finding claims: typed, from the kind of trip, or left over. */
  ownTasks: ChecklistEntry[];
}

export function pairFindings(flags: Flag[], checklist: ChecklistEntry[]): Pairing {
  const pairs = claim(generateTasks(flags), checklist);
  const taskFor = new Map([...pairs].map(([task, finding]) => [finding.sourceFlagId!, task]));
  const settled = new Set(
    [...pairs]
      .filter(([task, finding]) => task.done && !worse(task, finding))
      .map(([, finding]) => finding.sourceFlagId!),
  );
  const ownTasks = checklist.filter((entry) => entry.kind === "task" && !pairs.has(entry));
  return { taskFor, settled, ownTasks };
}

export interface Reconciled {
  kept: ChecklistEntry[];
  /** New entries. A fresh task for a finding that grew worse goes to whoever had the old one. */
  added: [ChecklistKind, GeneratedEntry & Pick<ChecklistEntry, "assigneeId">][];
}

/**
 * What the store keeps of a trip's saved entries, and what it adds, given the
 * entries the trip produces now. Generated entries are added if missing, and
 * an untouched one the trip no longer produces is retired: move the dates and
 * "Layers for 16–22°C" gives way to the new range instead of sitting beside
 * it. A ticked box or an assignment is someone's work, so that entry is never
 * removed, unless its finding has grown worse since it was ticked: the tick
 * no longer covers it, so the finding opens again with a fresh task. A
 * finding's task follows the finding's wording, so a rename keeps the tick.
 */
export function reconcileChecklist(
  saved: ChecklistEntry[],
  generated: [ChecklistKind, GeneratedEntry[]][],
): Reconciled {
  const pairs = claim(
    generated.flatMap(([, entries]) => entries.filter((entry) => entry.sourceFlagId)),
    saved,
  );
  // Only entries no finding raised count by label: a task whose finding has
  // gone is not kept alive by another finding with the same title.
  const produced = new Set(
    generated.flatMap(([kind, entries]) =>
      entries.filter((entry) => !entry.sourceFlagId).map((entry) => `${kind}:${entry.label}`),
    ),
  );
  const handover = new Map<GeneratedEntry, string | undefined>();

  const kept = saved.flatMap((entry): ChecklistEntry[] => {
    const finding = pairs.get(entry);
    if (!finding) {
      const keep =
        !entry.generatedFrom ||
        entry.done ||
        Boolean(entry.assigneeId) ||
        produced.has(`${entry.kind}:${entry.label}`);
      return keep ? [entry] : [];
    }
    if (entry.done && worse(entry, finding)) {
      pairs.delete(entry);
      handover.set(finding, entry.assigneeId);
      return [];
    }

    const next: ChecklistEntry = {
      ...entry,
      label: finding.label,
      detail: finding.detail,
      sourceFlagId: finding.sourceFlagId,
      // A ticked task keeps the severity it was ticked at. Its amount can only
      // have fallen since (a rise retired it above) and follows the finding
      // down, so any rise past what its label says opens it again.
      sourceAmount: entry.done ? (finding.sourceAmount ?? entry.sourceAmount) : finding.sourceAmount,
      sourceSeverity: entry.done
        ? (entry.sourceSeverity ?? finding.sourceSeverity)
        : finding.sourceSeverity,
    };
    const fields = ["label", "detail", "sourceFlagId", "sourceAmount", "sourceSeverity"] as const;
    return [fields.every((field) => next[field] === entry[field]) ? entry : next];
  });

  const claimed = new Set(pairs.values());
  const existing = new Set(kept.map((entry) => `${entry.kind}:${entry.label}`));
  const added = generated.flatMap(([kind, entries]) =>
    entries
      .filter((entry) =>
        entry.sourceFlagId ? !claimed.has(entry) : !existing.has(`${kind}:${entry.label}`),
      )
      .map((entry): Reconciled["added"][number] => [
        kind,
        { ...entry, assigneeId: handover.get(entry) },
      ]),
  );

  return { kept, added };
}

/* ------------------------------------------------------------ readiness */

/**
 * One number for "how ready is this trip", computed from the same two lists
 * the Checks screen shows. Ticking a pre-trip task settles the check that
 * raised it, so the ring on the trip screen moves the moment you tick a box —
 * the two screens are the same fact, seen twice.
 */
export interface Readiness {
  /** Non-info checks plus packing entries: everything with a done state. */
  total: number;
  done: number;
  /** 0 to 1. A trip with nothing to do is ready, not zero. */
  share: number;
  /** The non-info checks alone, so a counter can say what it counts. */
  checks: { done: number; total: number };
  /** The packing list alone, which its own panel counts the same way. */
  packing: { done: number; total: number };
  /** Criticals still outstanding — the "N things to fix" counter. */
  criticalOpen: number;
  /** Criticals a ticked task has settled, so progress is visible. */
  criticalSettled: number;
  /** Warnings still outstanding, which the trip hero names so a trip-level one is not lost off the overview. */
  warningOpen: number;
}

export function readiness(flags: Flag[], checklist: ChecklistEntry[]): Readiness {
  const packing = checklist.filter((entry) => entry.kind === "packing");
  const { settled, ownTasks } = pairFindings(flags, checklist);

  const actionable = flags.filter(needsAction);
  const isSettled = (flag: Flag) => settled.has(flag.id);

  const flagsDone = actionable.filter(isSettled).length;
  const packingDone = packing.filter((entry) => entry.done).length;

  // Tasks that are no check's, the same ones Pre-trip tasks lists, are work too.
  const ownDone = ownTasks.filter((task) => task.done).length;

  const total = actionable.length + packing.length + ownTasks.length;
  const done = flagsDone + packingDone + ownDone;

  return {
    total,
    done,
    share: total === 0 ? 1 : done / total,
    checks: { done: flagsDone, total: actionable.length },
    packing: { done: packingDone, total: packing.length },
    criticalOpen: actionable.filter((flag) => flag.severity === "critical" && !isSettled(flag))
      .length,
    criticalSettled: actionable.filter((flag) => flag.severity === "critical" && isSettled(flag))
      .length,
    warningOpen: actionable.filter((flag) => flag.severity === "warning" && !isSettled(flag)).length,
  };
}
