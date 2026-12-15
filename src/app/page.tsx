"use client";

import Link from "next/link";
import { useState } from "react";
import { BudgetCard } from "@/components/budget-card";
import { DateTile } from "@/components/date-tile";
import { ItemEditor } from "@/components/item-editor";
import { Timeline } from "@/components/timeline";
import { DeferredPrompts } from "@/components/deferred-prompts";
import { FirstRun } from "@/components/first-run";
import { GroupStatusCard } from "@/components/divert/group-status-card";
import { Onboarding } from "@/components/onboarding";
import { ReviewPrompt } from "@/components/review-prompt";
import { TripHero } from "@/components/trip-hero";
import { PRIMARY_BUTTON_CLASSES } from "@/components/styles";
import { Card, Chip, EmptyState, ScreenSkeleton, SectionTitle } from "@/components/ui";
import type { TripItem } from "@/lib/domain/types";
import { formatMoney } from "@/lib/reference/fx";
import { readiness } from "@/lib/checklists";
import { daysBetween, formatDay, formatTime, rollUpBudget } from "@/lib/rules";
import { useTripView } from "@/lib/store/use-store";
import { tripCalendar } from "@/lib/trip-calendar";

export default function TripScreen() {
  const { state, trip, items, flags, checklist, hydrated, empty } = useTripView();
  const [editing, setEditing] = useState<TripItem | null>(null);

  if (!hydrated) return <ScreenSkeleton />;
  if (empty || !trip) {
    return (
      <>
        <Onboarding />
        <FirstRun />
      </>
    );
  }

  const now = new Date();
  const rollup = rollUpBudget(trip, items);
  const progress = readiness(flags, checklist);
  const scheduled = items
    .filter((item) => item.startsAt)
    .sort((a, b) => Date.parse(a.startsAt!) - Date.parse(b.startsAt!));
  const unscheduled = items.filter((item) => !item.startsAt);
  const nextUp =
    scheduled.find((item) => Date.parse(item.startsAt!) >= now.getTime()) ?? scheduled[0];
  // A booking says so in words, as on the timeline, not by the tile's fill alone.
  const nextTime =
    nextUp && [nextUp.category === "booking" && "Booked", formatTime(nextUp.startsAt!)].filter(Boolean).join(" ");
  // With nothing on a day yet, the timeline would hold only the trip's days
  // off, so they show under the empty state. The view renders again when a
  // country's calendar arrives, so this is never stale.
  const daysOff = scheduled.length === 0 ? tripCalendar(trip, items).days.size : 0;

  return (
    <div className="flex flex-col gap-7">
      {/* The hero is the one place this screen counts what is left to fix, and
          its Checks button the one way there: saying either again only pushes
          the timeline further down. */}
      <TripHero trip={trip} items={items} readiness={progress} />

      <ReviewPrompt
        criticalOpen={progress.criticalOpen}
        criticalSettled={progress.criticalSettled}
        itemCount={items.length}
        tripEnded={!trip.datesTbd && daysBetween(new Date(), trip.endDate) < 0}
      />

      <DeferredPrompts trip={trip} items={items} />

      {/* Only a group, or someone already out, has anything to show here. */}
      {(trip.travelers.length >= 2 || state.divert?.tripId === trip.id) && <GroupStatusCard />}

      {nextUp && (
        <section>
          <SectionTitle>Next up</SectionTitle>
          {/* The title is the button, its tap area stretched over the card, so
              the heading stays a heading for every screen reader. The card
              takes the focus ring, since it is what the tap area covers. */}
          <Card
            as="div"
            className="raised liftable relative p-5 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent"
          >
            <div className="flex flex-wrap items-center gap-2">
              <DateTile day={nextUp.startsAt!.slice(0, 10)} booked={nextUp.category === "booking"} />
              {/* The tile has no month, and Next up can be weeks away. */}
              <span className="text-subheadline text-ink-soft tabular">
                {formatDay(nextUp.startsAt!).split(" ").slice(1).join(" ")}
              </span>
              {nextTime && <Chip>{nextTime}</Chip>}
            </div>
            <h3 className="mt-3 text-title-2">
              <button
                type="button"
                onClick={() => setEditing(nextUp)}
                className="text-left after:absolute after:inset-0 focus-visible:outline-none"
              >
                {nextUp.title}
              </button>
            </h3>
            <p className="mt-1 text-subheadline text-ink-soft">
              {[
                nextUp.place?.name,
                nextUp.cost && formatMoney(nextUp.cost.amount, nextUp.cost.currency),
                nextUp.confirmationCode && `Ref ${nextUp.confirmationCode}`,
              ]
                .filter(Boolean)
                .join(" · ") || "Tap to add the details"}
            </p>
          </Card>
        </section>
      )}

      <section>
        <SectionTitle>Timeline</SectionTitle>
        {scheduled.length === 0 ? (
          <div className="flex flex-col gap-5">
            <EmptyState
              title="Nothing scheduled yet"
              body="File something in the Add tab, then tap it to put it on a day."
              action={
                <Link href="/add" className={PRIMARY_BUTTON_CLASSES}>
                  Add something
                </Link>
              }
            />
            {daysOff > 0 && (
              <div>
                <p className="section-label mb-3 px-1">Days off on your dates</p>
                <Timeline items={items} flags={flags} onSelect={setEditing} trip={trip} />
              </div>
            )}
          </div>
        ) : (
          <Timeline items={items} flags={flags} onSelect={setEditing} trip={trip} />
        )}
      </section>

      {unscheduled.length > 0 && (
        <section>
          <SectionTitle trailing={`${unscheduled.length} waiting`}>Not on a day yet</SectionTitle>
          <Card className="divide-y divide-line">
            {unscheduled.slice(0, 5).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setEditing(item)}
                className="press flex w-full items-center justify-between gap-3 px-4 py-3 text-left first:rounded-t-card last:rounded-b-card hover:bg-surface-2"
              >
                <span className="min-w-0">
                  <span className="block text-headline">{item.title}</span>
                  <span className="mt-1 block text-footnote text-ink-soft">
                    {item.place?.city ?? item.place?.name ?? "No place set"}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-1 text-subheadline font-medium text-accent-strong">
                  Schedule
                  <span aria-hidden="true">›</span>
                </span>
              </button>
            ))}
            {unscheduled.length > 5 && (
              <Link
                href="/cabinet?filter=unscheduled"
                className="press flex min-h-11 items-center px-4 py-3 text-subheadline font-medium text-accent-strong last:rounded-b-card hover:bg-surface-2"
              >
                See all {unscheduled.length}
              </Link>
            )}
          </Card>
        </section>
      )}

      <section>
        <SectionTitle>Budget</SectionTitle>
        <BudgetCard rollup={rollup} />
      </section>

      <ItemEditor item={editing} trip={trip} onClose={() => setEditing(null)} />
    </div>
  );
}
