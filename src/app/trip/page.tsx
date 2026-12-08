"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { BorderlessButton, DestructiveButton, SecondaryButton } from "@/components/form";
import { Sheet } from "@/components/sheet";
import { TravelerEditor } from "@/components/traveler-editor";
import { TripForm } from "@/components/trip-form";
import { InterestPicker } from "@/components/interest-picker";
import { Card, Chip, ScreenHeader, ScreenSkeleton, SectionTitle } from "@/components/ui";
import type { Traveler } from "@/lib/domain/types";
import { deleteTrip, selectTrip, tripItems, updateTrip } from "@/lib/store/state";
import { useTripView } from "@/lib/store/use-store";
import { formatDay } from "@/lib/rules";

export default function TripSettings() {
  const router = useRouter();
  const { state, trip, hydrated } = useTripView();
  const [newTripOpen, setNewTripOpen] = useState(false);
  const [travelerOpen, setTravelerOpen] = useState(false);
  const [editingTraveler, setEditingTraveler] = useState<Traveler | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (!hydrated) return <ScreenSkeleton />;
  if (!trip) {
    router.replace("/");
    return <ScreenSkeleton />;
  }
  const filed = tripItems(state, trip.id).length;

  return (
    <div className="flex flex-col gap-6">
      {/* The small label carries the trip's name, so it never repeats the title. */}
      <ScreenHeader
        back={{ label: "Trip", href: "/" }}
        eyebrow={trip.name}
        title="Trip settings"
        meta={trip.datesTbd ? "No dates yet" : `${formatDay(trip.startDate)} – ${formatDay(trip.endDate)}`}
      />

      {state.trips.length > 1 && (
        <section>
          <SectionTitle>Your trips</SectionTitle>
          {/* The vertical padding keeps each button's focus ring inside the scroller, which clips. */}
          <div className="no-scrollbar -mx-5 -my-1 flex gap-2 overflow-x-auto px-5 py-1">
            {state.trips.map((candidate) => {
              const active = candidate.id === trip.id;
              return (
                <button
                  key={candidate.id}
                  type="button"
                  onClick={() => selectTrip(candidate.id)}
                  className={`press min-h-11 shrink-0 rounded-control border px-4 py-2 text-left ${
                    active ? "border-accent bg-accent-soft" : "border-line bg-surface"
                  }`}
                >
                  <span className="block text-headline">{candidate.name}</span>
                  <span className="block text-caption text-ink-soft tabular">
                    {candidate.startDate}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <section>
        <SectionTitle trailing="saves as you go">Details</SectionTitle>
        {/* Not in a Card: the form's own groups (When, the optional rows) are the cards, one layer deep.
            Keyed by the trip, so switching trips starts the form afresh instead of saving one over the other. */}
        <TripForm key={trip.id} trip={trip} onDone={() => router.push("/")} submitLabel="Done" />
      </section>

      <section>
        <SectionTitle trailing="shapes what Discover suggests">What you are into</SectionTitle>
        {/* Each tap saves at once. No Card around it: its rows are split by hairlines and need no box. */}
        <InterestPicker
          selected={trip.interests ?? []}
          onChange={(interests) => updateTrip(trip.id, { interests })}
          min={0}
        />
      </section>

      <section id="travellers" className="scroll-mt-[calc(5rem+env(safe-area-inset-top,0px))]">
        <SectionTitle
          trailing={
            // Full 44px button; the negative margins keep the title row its own height.
            <BorderlessButton
              type="button"
              onClick={() => {
                setEditingTraveler(null);
                setTravelerOpen(true);
              }}
              className="-my-3 -mr-3"
            >
              Add
            </BorderlessButton>
          }
        >
          Travellers
        </SectionTitle>

        {trip.travelers.length === 0 ? (
          <Card className="p-5">
            <p className="text-subheadline text-ink-soft">
              Add a traveller with their passport details and the visa, passport validity and
              insurance checks start running.
            </p>
          </Card>
        ) : (
          <Card className="divide-y divide-line">
            {trip.travelers.map((traveler) => (
              <button
                key={traveler.id}
                type="button"
                onClick={() => {
                  setEditingTraveler(traveler);
                  setTravelerOpen(true);
                }}
                className="press flex min-h-11 w-full items-center justify-between gap-3 px-4 py-3 text-left"
              >
                <span className="min-w-0">
                  <span className="block text-headline">{traveler.name}</span>
                  <span className="block text-footnote text-ink-soft">
                    {traveler.passportCountry} passport
                    {traveler.passportExpiry
                      ? ` · expires ${formatDay(traveler.passportExpiry)}`
                      : " · no expiry set"}
                  </span>
                </span>
                {!traveler.passportExpiry && <Chip tone="warning">Incomplete</Chip>}
              </button>
            ))}
          </Card>
        )}
      </section>

      <section>
        <SectionTitle>Manage</SectionTitle>
        <Card className="flex flex-col gap-3 p-5">
          <SecondaryButton onClick={() => setNewTripOpen(true)}>Start another trip</SecondaryButton>

          <DestructiveButton
            confirming={confirmDelete}
            onClick={() => {
              if (!confirmDelete) {
                setConfirmDelete(true);
                return;
              }
              deleteTrip(trip.id);
              router.push("/");
            }}
          >
            {confirmDelete
              ? `Tap again to delete “${trip.name}”${filed ? ` and its ${filed} item${filed === 1 ? "" : "s"}` : ""}`
              : "Delete this trip"}
          </DestructiveButton>
        </Card>
      </section>

      <Sheet open={newTripOpen} onClose={() => setNewTripOpen(false)} title="New trip">
        <TripForm
          onDone={() => {
            setNewTripOpen(false);
            router.push("/");
          }}
          submitLabel="Create trip"
        />
      </Sheet>

      <TravelerEditor
        tripId={trip.id}
        traveler={editingTraveler}
        homeCountry={trip.homeCountry}
        open={travelerOpen}
        onClose={() => setTravelerOpen(false)}
      />
    </div>
  );
}
