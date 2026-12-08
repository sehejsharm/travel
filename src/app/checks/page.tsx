"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Checklist } from "@/components/checklist";
import { Disclosure } from "@/components/disclosure";
import { PrimaryButton } from "@/components/form";
import { ItemEditor } from "@/components/item-editor";
import { PRIMARY_BUTTON_CLASSES } from "@/components/styles";
import { Offers } from "@/components/offers";
import { ReferenceFreshness } from "@/components/reference-freshness";
import { FlagCard, SeveritySummary, severityLabel } from "@/components/flag-card";
import { Card, EmptyState, ScreenHeader, ScreenSkeleton, SectionTitle } from "@/components/ui";
import type { Flag, FlagSeverity, TripItem } from "@/lib/domain/types";
import { offersFor } from "@/lib/partners";
import { readiness, settledFlagIds } from "@/lib/readiness";
import { useTripView } from "@/lib/store/use-store";

const FILTERS: { value: FlagSeverity | "all"; label: string }[] = [
  { value: "all", label: "All" },
  { value: "critical", label: "Fix before you fly" },
  { value: "warning", label: "Worth a look" },
  { value: "info", label: "Good to know" },
];

const SEVERITIES: FlagSeverity[] = ["critical", "warning", "info"];

export default function ChecksScreen() {
  // Next needs a boundary round a prerendered screen that reads the address.
  return (
    <Suspense fallback={<ScreenSkeleton variant="checks" />}>
      <ChecksScreenInner />
    </Suspense>
  );
}

function ChecksScreenInner() {
  const { trip, items, checklist, flags, hydrated } = useTripView();
  const requested = useSearchParams().get("filter");
  const [filter, setFilter] = useState<FlagSeverity | "all">(
    SEVERITIES.find((severity) => severity === requested) ?? "all",
  );
  // The findings rise in once, as the screen opens. A filter tap swaps rows in
  // place: replaying the cascade on every tap would be motion performing.
  const [filtered, setFiltered] = useState(false);
  const [editing, setEditing] = useState<TripItem | null>(null);
  // What was already handled when the screen opened, for this trip. Findings
  // sort by it, so a ticked row stays under the finger until you come back.
  const [opened, setOpened] = useState<{ tripId: string; settled: Set<string> }>();
  if (hydrated && trip && opened?.tripId !== trip.id) {
    setOpened({ tripId: trip.id, settled: settledFlagIds(checklist) });
  }

  // Written to the address as well, so a reload or a bookmark keeps it.
  const choose = (value: FlagSeverity | "all") => {
    setFilter(value);
    setFiltered(true);
    window.history.replaceState(null, "", value === "all" ? "/checks" : `?filter=${value}`);
  };

  if (!hydrated) return <ScreenSkeleton variant="checks" />;
  if (!trip) {
    return (
      <EmptyState
        title="No trip yet"
        body="Create a trip and the checks start running against it."
        action={
          <Link href="/trip/new" className={PRIMARY_BUTTON_CLASSES}>
            Start a trip
          </Link>
        }
      />
    );
  }

  const settled = settledFlagIds(checklist);
  const progress = readiness(flags, checklist);
  const isSettled = (flagId: string, title: string) => settled.has(flagId) || settled.has(title);

  // Handled checks sit at the bottom rather than vanishing, so a tick reads as
  // progress instead of as something going missing. They move there next time
  // the screen opens, not under the finger.
  const handledAtOpen = opened?.settled ?? settled;
  const sunk = (flag: Flag) => Number(handledAtOpen.has(flag.id) || handledAtOpen.has(flag.title));
  const visible = (filter === "all" ? flags : flags.filter((flag) => flag.severity === filter))
    .slice()
    .sort((a, b) => sunk(a) - sunk(b));
  // One group per severity, under its name: the heading and the position say
  // how urgent a finding is, so its chip is free to say what kind it is.
  const groups = SEVERITIES.map((severity) =>
    visible.filter((flag) => flag.severity === severity),
  ).filter((group) => group.length > 0);
  const ordered = groups.flat();
  const offers = offersFor(trip, items);
  const tasks = checklist.filter((entry) => entry.kind === "task");
  const packing = checklist.filter((entry) => entry.kind === "packing");
  // Each finding carries the task it raised, so the two are one row rather than
  // the same problem twice. The store keeps no flag id on a generated task, so
  // the title is what matches, as it is for readiness.
  const taskFor = new Map(
    flags.map((flag) => [
      flag.id,
      tasks.find((task) => task.sourceFlagId === flag.id || task.label === flag.title),
    ]),
  );
  const linked = new Set([...taskFor.values()].map((task) => task?.id));
  const ownTasks = tasks.filter((task) => !linked.has(task.id));

  const findings = (group: Flag[], stagger: boolean) => (
    <ul className={`${stagger ? "stagger " : ""}divide-y divide-line`}>
      {group.map((flag) => (
        <FlagCard
          key={flag.id}
          flag={flag}
          settled={isSettled(flag.id, flag.title)}
          index={Math.min(ordered.indexOf(flag), 10)}
          task={taskFor.get(flag.id)}
          travelers={trip.travelers}
          items={items}
          onOpenItem={(itemId) => setEditing(items.find((item) => item.id === itemId) ?? null)}
        />
      ))}
    </ul>
  );

  return (
    <div className="flex flex-col gap-6">
      <ScreenHeader
        eyebrow={trip.name}
        title="Checks"
        meta={
          <div className="flex flex-col gap-2">
            <SeveritySummary flags={flags} settledIds={settled} />
            {/* Each line names what it counts, so it can be squared with the chips and panels. */}
            <p className="flex flex-col text-footnote text-ink-soft tabular">
              <span>
                {progress.checks.done} of {progress.checks.total} checks handled
              </span>
              <span>
                {progress.packing.done} of {progress.packing.total} packed
              </span>
            </p>
          </div>
        }
      />

      {/* grid-cols-1 is a minmax(0, 1fr) track, so a panel can never be wider than the screen. */}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <Checklist
          tripId={trip.id}
          title="Pre-trip tasks"
          kind="task"
          entries={ownTasks}
          existing={tasks}
          travelers={trip.travelers}
          note="Your own tasks, and ones your kind of trip needs. Findings below have their own tick boxes."
          emptyLabel="None of your own yet. Add one below."
        />
        <Checklist
          tripId={trip.id}
          title="Packing list"
          kind="packing"
          entries={packing}
          travelers={trip.travelers}
          note="Built from the weather, the sockets and your plans."
          emptyLabel="Add a destination and dates and this builds itself."
        />
      </div>

      <section>
        <SectionTitle trailing={`${flags.length} checks`}>Findings</SectionTitle>

        {/* The vertical padding keeps each chip's 44px hit area and focus ring inside the scroller, which clips. */}
        <div className="no-scrollbar -mx-5 -mt-2 mb-1 flex gap-2 overflow-x-auto px-5 py-2">
          {FILTERS.map((option) => {
            const count =
              option.value === "all"
                ? flags.length
                : flags.filter((flag) => flag.severity === option.value).length;
            const active = filter === option.value;

            return (
              <button
                key={option.value}
                type="button"
                onClick={() => choose(option.value)}
                aria-pressed={active}
                className={`press tap flex min-h-8 shrink-0 items-center gap-1 rounded-badge border px-3 text-footnote ${
                  active
                    ? "border-accent bg-accent-soft text-accent-strong"
                    : "border-line bg-surface text-ink-soft"
                }`}
              >
                {option.label}
                <span className="text-caption tabular">{count}</span>
              </button>
            );
          })}
        </div>

        {visible.length === 0 ? (
          <EmptyState
            title="Nothing to flag"
            body="Every check passed against what is filed so far."
            action={
              // Filtered to one severity, the rest are a tap away; unfiltered, the checks only
              // have more to say once more is filed.
              filter === "all" ? (
                <Link href="/add" className={PRIMARY_BUTTON_CLASSES}>
                  Add something
                </Link>
              ) : (
                <PrimaryButton type="button" onClick={() => choose("all")}>
                  Show all checks
                </PrimaryButton>
              )
            }
          />
        ) : (
          <div className="flex flex-col gap-6">
            {groups.map((group) =>
              // Good to know is folded away unless it is what was asked for: none of it stops a trip.
              group[0].severity === "info" && filter !== "info" ? (
                <section key="info">
                  {/* The fold's label is a button, so its findings' h4s need an h3 to sit under. */}
                  <h3 className="sr-only">{severityLabel("info")}</h3>
                  <Disclosure
                    label={severityLabel("info")}
                    summary={`${group.length} ${group.length === 1 ? "finding" : "findings"}`}
                  >
                    {/*
                      The disclosure is already the box, so the rows sit flush in
                      it as they do in a card. No cascade: it opens on a tap.
                    */}
                    <div className="-m-4">{findings(group, false)}</div>
                  </Disclosure>
                </section>
              ) : (
                <section key={group[0].severity}>
                  <h3 className="section-label mb-2 flex gap-2">
                    {severityLabel(group[0].severity)}{" "}
                    <span className="tabular">{group.length}</span>
                  </h3>
                  {/* One list per severity, rows divided by a hairline, as a day is on the timeline. */}
                  <Card as="div">{findings(group, !filtered)}</Card>
                </section>
              ),
            )}
          </div>
        )}
      </section>

      <Offers offers={offers} />

      <ReferenceFreshness />

      <ItemEditor item={editing} trip={trip} onClose={() => setEditing(null)} />
    </div>
  );
}
