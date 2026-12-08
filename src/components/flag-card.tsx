"use client";

import Link from "next/link";
import type { ChecklistEntry } from "@/lib/checklists";
import type { Flag, FlagCategory, FlagSeverity, Traveler, TripItem } from "@/lib/domain/types";
import { setChecklistDone } from "@/lib/store/state";
import { Checkbox, WhoseJob } from "./checklist";
import { BorderlessButton } from "./form";
import { BORDERLESS_BUTTON_CLASSES } from "./styles";
import { Chip, type Tone } from "./ui";

// Good to know is not a status, so it is neutral: ok is kept for a check that is done.
const SEVERITY: Record<FlagSeverity, { tone: Tone; label: string }> = {
  critical: { tone: "critical", label: "Fix before you fly" },
  warning: { tone: "warning", label: "Worth a look" },
  info: { tone: "neutral", label: "Good to know" },
};

// What kind of finding it is, in a traveller's words rather than the rules' own names.
const CATEGORY: Record<FlagCategory, string> = {
  conflict: "Clash",
  compliance: "Papers",
  money: "Money",
  prep: "Before you go",
};

/** The words for a severity, for the headings the Checks screen groups findings under. */
export function severityLabel(severity: FlagSeverity): string {
  return SEVERITY[severity].label;
}

type FindingAction = { label: string; href: string } | { label: string; itemId: string };

/**
 * The one thing to do about a finding, where there is one: the trip's own
 * dates, passports, insurance and budget are changed on the trip screen, and a
 * finding about something filed opens that thing.
 */
export function findingAction(flag: Flag, items: TripItem[] = []): FindingAction | undefined {
  if (flag.id === "lodging-coverage") return { label: "Change dates", href: "/trip" };
  if (flag.id.startsWith("insurance:")) return { label: "Add insurance dates", href: "/trip#travellers" };
  if (
    ["passport:", "passport-expiry-missing:", "passport-country-missing:", "visa-help-passport:"].some(
      (prefix) => flag.id.startsWith(prefix),
    )
  ) {
    return { label: "Update passport", href: "/trip#travellers" };
  }
  if (flag.id.startsWith("budget:")) return { label: "Change budget", href: "/trip" };

  // Only an item that is still filed: a button that opens nothing is a dead end.
  const item = items.find((candidate) => candidate.id === flag.itemIds[0]);
  if (item) {
    return { label: item.category === "booking" ? "Open booking" : "Open item", itemId: item.id };
  }
  return undefined;
}

/**
 * One finding, as a row of its severity's list: its task's tick box, the
 * reason, and the one thing to do about it. `settled` means that task has been
 * ticked, so it reads as handled.
 */
export function FlagCard({
  flag,
  settled = false,
  index = 0,
  task,
  travelers = [],
  items = [],
  onOpenItem,
}: {
  flag: Flag;
  settled?: boolean;
  /** Position in the list, for the shared stagger. */
  index?: number;
  /** The pre-trip task this finding raised, ticked here rather than in a second list. */
  task?: ChecklistEntry;
  travelers?: Traveler[];
  items?: TripItem[];
  onOpenItem?: (itemId: string) => void;
}) {
  const severity = SEVERITY[flag.severity];
  const found = findingAction(flag, items);
  // With nothing to open an item in, its action is left off rather than drawn as a dead button.
  const action = found && ("href" in found || onOpenItem) ? found : undefined;
  const assignable = task && travelers.length > 1 && !task.done;
  // A done task keeps the name of whoever did it, as it does in a checklist.
  const assignee = task?.done && travelers.find((traveler) => traveler.id === task.assigneeId)?.name;

  return (
    <li className="flex gap-3 px-4 py-4 hover:bg-surface-2 first:rounded-t-card last:rounded-b-card" style={{ "--i": index } as React.CSSProperties}>
      {task && (
        <Checkbox
          checked={task.done}
          label={task.label}
          onChange={(next) => setChecklistDone(task.id, next)}
        />
      )}

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          {/* Handled stays at full strength: the Done chip's tick and the struck title say it, not a fade. */}
          <Chip tone={settled ? "ok" : severity.tone}>{settled ? "Done" : CATEGORY[flag.category]}</Chip>
          {/* An h4: the Checks screen sets each finding under its severity's h3. */}
          <h4 className={`text-headline ${settled ? "text-ink-soft line-through" : ""}`}>
            {flag.title}
          </h4>
        </div>
        <p className="mt-1 text-subheadline text-ink-soft">{flag.detail}</p>
        {flag.verifyWith && (
          <p className="mt-2 rounded-control bg-surface-2 px-3 py-2 text-caption text-ink-soft">
            Reference data: confirm with {flag.verifyWith}.
          </p>
        )}

        {(action || assignable || assignee) && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {action &&
              ("href" in action ? (
                <Link href={action.href} className={`-ml-3 ${BORDERLESS_BUTTON_CLASSES}`}>
                  {action.label}
                </Link>
              ) : (
                <BorderlessButton
                  type="button"
                  onClick={() => onOpenItem?.(action.itemId)}
                  className="-ml-3"
                >
                  {action.label}
                </BorderlessButton>
              ))}
            {assignable && <WhoseJob entry={task} travelers={travelers} />}
            {assignee && <span className="text-caption text-ink-soft">{assignee}</span>}
          </div>
        )}
      </div>
    </li>
  );
}

export function SeveritySummary({
  flags,
  settledIds,
}: {
  flags: Flag[];
  /** Ticked-off checks are counted out, so the strip tracks the ring. */
  settledIds?: Set<string>;
}) {
  const open = settledIds
    ? flags.filter((flag) => !settledIds.has(flag.id) && !settledIds.has(flag.title))
    : flags;

  const counts = {
    critical: open.filter((flag) => flag.severity === "critical").length,
    warning: open.filter((flag) => flag.severity === "warning").length,
    info: open.filter((flag) => flag.severity === "info").length,
  };

  return (
    <div className="flex flex-wrap gap-2">
      {(Object.keys(counts) as FlagSeverity[])
        .filter((severity) => counts[severity] > 0)
        .map((severity) => (
          <Chip key={severity} tone={SEVERITY[severity].tone}>
            <span className="tabular">{counts[severity]}</span> {SEVERITY[severity].label}
          </Chip>
        ))}
    </div>
  );
}
