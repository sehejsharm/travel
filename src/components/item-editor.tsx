"use client";

import { useState } from "react";
import { addHours, fromLocalInput, offsetOf, toLocalInput } from "@/lib/datetime";
import type { BookingKind, ItemCategory, PlaceRef, Trip, TripItem } from "@/lib/domain/types";
import { endsBeforeStart, readCost, resolvePlace } from "@/lib/item-form";
import { itemOffsets } from "@/lib/manual-entry";
import { removeItem, unscheduleItem, updateItem } from "@/lib/store/state";
import {
  BorderlessButton,
  DestructiveButton,
  Field,
  PrimaryButton,
  SecondaryButton,
  Segmented,
  Select,
  TextInput,
} from "./form";
import {
  ConfirmationField,
  CostFields,
  FieldGroup,
  FLIGHT_END_FIELD,
  NotesField,
  PlaceField,
  RefundField,
  TravellerField,
  WhenFields,
} from "./item-fields";
import { Sheet } from "./sheet";

const CATEGORIES: { value: ItemCategory; label: string }[] = [
  { value: "place", label: "Place" },
  { value: "activity", label: "Activity" },
  { value: "purchase", label: "Buy" },
  { value: "booking", label: "Booking" },
];

// Named as Fill in by hand names them (src/lib/manual-entry.ts).
const BOOKING_KINDS: { value: BookingKind; label: string }[] = [
  { value: "flight", label: "Flight" },
  { value: "lodging", label: "Lodging" },
  { value: "rail", label: "Train" },
  { value: "car", label: "Car" },
  { value: "tour", label: "Tour" },
  { value: "other", label: "Other" },
];

// The price and time fields' ids, so a refused Save can put the cursor in the one to fix.
const COST_ID = "item-editor";

interface Draft {
  title: string;
  category: ItemCategory;
  bookingKind: BookingKind | "";
  startsAt: string;
  endsAt: string;
  placeName: string;
  costAmount: string;
  costCurrency: string;
  costStatus: "estimated" | "actual";
  confirmationCode: string;
  travelerName: string;
  refundableUntil: string;
  notes: string;
}

function toDraft(item: TripItem): Draft {
  return {
    title: item.title,
    category: item.category,
    bookingKind: item.bookingKind ?? "",
    startsAt: toLocalInput(item.startsAt),
    endsAt: toLocalInput(item.endsAt),
    placeName: item.place?.name ?? "",
    costAmount: item.cost ? String(item.cost.amount) : "",
    costCurrency: item.cost?.currency ?? "",
    costStatus: item.costStatus ?? (item.category === "booking" ? "actual" : "estimated"),
    confirmationCode: item.confirmationCode ?? "",
    travelerName: item.travelerName ?? "",
    refundableUntil: toLocalInput(item.refundableUntil),
    notes: item.notes ?? "",
  };
}

export function ItemEditor({
  item,
  trip,
  onClose,
}: {
  item: TripItem | null;
  trip: Trip;
  onClose: () => void;
}) {
  if (!item) return null;
  // Remounting per item is what resets the form — no state sync in an effect.
  return <ItemEditorForm key={item.id} item={item} trip={trip} onClose={onClose} />;
}

function ItemEditorForm({
  item,
  trip,
  onClose,
}: {
  item: TripItem;
  trip: Trip;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => toDraft(item));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [placeTouched, setPlaceTouched] = useState(false);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((current) => (current ? { ...current, [key]: value } : current));

  // A price that cannot be filed is said, as on the Add screen, and never dropped.
  const price = readCost(draft.costAmount, draft.costCurrency);

  function save() {
    if (price.problem) {
      const field = price.problem === "amount" ? "costAmount" : "costCurrency";
      document.getElementById(`${COST_ID}-${field}`)?.focus();
      return;
    }
    if (endEarly) {
      document.getElementById(`${COST_ID}-endsAt`)?.focus();
      return;
    }

    const { cost } = price;

    updateItem(item.id, {
      title: draft.title.trim() || item.title,
      category: draft.category,
      bookingKind: draft.bookingKind || undefined,
      startsAt,
      endsAt: startsAt ? typedEnd : undefined,
      place: placed,
      cost,
      costStatus: cost ? draft.costStatus : undefined,
      confirmationCode: draft.confirmationCode.trim() || undefined,
      travelerName: draft.travelerName.trim() || undefined,
      refundableUntil: fromLocalInput(draft.refundableUntil),
      notes: draft.notes.trim() || undefined,
    });

    onClose();
  }

  function scheduleForFirstDay() {
    const startsAt = `${trip.startDate}T09:00`;
    set("startsAt", startsAt);
    set("endsAt", toLocalInput(addHours(`${startsAt}:00`, 2)));
  }

  const isFlight = draft.category === "booking" && draft.bookingKind === "flight";
  // Left as filed until the traveller touches it: picking the suggestion that
  // spells the same name is still a choice, and is resolved as one.
  const unchanged = (text: string) =>
    !placeTouched && item.place !== undefined && text.trim() === item.place.name.trim();

  /**
   * Where the place field lands, for its preview and for Save alike. A place
   * left as it was is kept exactly as filed: grounding its name again would
   * lose what only the filing knew, like a flight's airport code. A renamed
   * one is resolved afresh — a flight's end as an airport, as on the Add
   * screen — and keeps no stale pin. Spaces alone are no place.
   */
  function placeFor(text: string): PlaceRef | undefined {
    const name = text.trim();
    if (!name) return undefined;
    if (unchanged(name)) return item.place;
    return resolvePlace(name, isFlight);
  }

  /**
   * Times keep the offset they were filed with. A new start takes its place's
   * clock, or the trip's on its day when it has no place, as on the Add
   * screen. A new end stays on the start's clock unless it lands on another,
   * as a flight to another country does.
   */
  const placed = placeFor(draft.placeName);
  const from = placed?.countryCode ? placed : item.place;
  const clock = itemOffsets(from, item.arrivalPlace, trip, {
    start: draft.startsAt.slice(0, 10),
    end: draft.endsAt.slice(0, 10),
  });
  const startOffset = offsetOf(item.startsAt) || clock.start;
  const endOffset = offsetOf(item.endsAt) || (clock.end !== clock.start ? clock.end : startOffset);
  const startsAt = fromLocalInput(draft.startsAt, startOffset);
  const typedEnd = fromLocalInput(draft.endsAt, endOffset);
  // An end before the start is said, as on the Add screen, rather than dropped.
  const endEarly = endsBeforeStart(startsAt, typedEnd);

  // An end on another clock (a flight landing elsewhere) can read earlier than it left.
  const sameZone = startOffset === endOffset;

  return (
    <Sheet
      open
      onClose={onClose}
      title={item.startsAt ? "Edit" : "Schedule or edit"}
      footer={
        <div className="flex gap-2">
          <SecondaryButton onClick={onClose}>Cancel</SecondaryButton>
          <PrimaryButton onClick={save}>Save</PrimaryButton>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Title">
          <TextInput value={draft.title} onChange={(event) => set("title", event.target.value)} />
        </Field>

        <Field label="Category" group>
          <Segmented
            label="Category"
            value={draft.category}
            options={CATEGORIES}
            onChange={(value) => set("category", value)}
          />
        </Field>

        {draft.category === "booking" && (
          <Field label="Booking type">
            <Select
              value={draft.bookingKind}
              onChange={(event) => set("bookingKind", event.target.value as BookingKind | "")}
            >
              <option value="">Not set</option>
              {BOOKING_KINDS.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
        )}

        <WhenFields
          start={draft.startsAt}
          end={draft.endsAt}
          onStart={(value) => set("startsAt", value)}
          onEnd={(value) => set("endsAt", value)}
          endError={endEarly ? "Ends before it starts" : undefined}
          idPrefix={COST_ID}
          sameZone={sameZone}
          action={
            !draft.startsAt && (
              <BorderlessButton type="button" onClick={scheduleForFirstDay}>
                Put on day one
              </BorderlessButton>
            )
          }
          footer={
            draft.startsAt && (
              <BorderlessButton
                type="button"
                onClick={() => {
                  set("startsAt", "");
                  set("endsAt", "");
                }}
                className="-ml-3 mt-2"
              >
                Clear: send back to ideas
              </BorderlessButton>
            )
          }
        />

        <FieldGroup>
          <PlaceField
            value={draft.placeName}
            onChange={(value) => {
              setPlaceTouched(true);
              set("placeName", value);
            }}
            {...(isFlight ? FLIGHT_END_FIELD : {})}
            // A place left as filed is not questioned: only one being retyped
            // is asked to settle on an airport.
            unsettled={isFlight && !unchanged(draft.placeName) ? FLIGHT_END_FIELD.unsettled : undefined}
            resolve={placeFor}
          />
        </FieldGroup>

        <CostFields
          amount={draft.costAmount}
          currency={draft.costCurrency}
          status={draft.costStatus}
          onAmount={(value) => set("costAmount", value)}
          onCurrency={(value) => set("costCurrency", value)}
          onStatus={(value) => set("costStatus", value)}
          amountError={price.problem === "amount" ? "Not an amount" : undefined}
          currencyError={price.problem === "currency" ? "Pick a currency" : undefined}
          idPrefix={COST_ID}
        />

        <ConfirmationField
          value={draft.confirmationCode}
          onChange={(value) => set("confirmationCode", value)}
        />

        <TravellerField
          value={draft.travelerName}
          travelers={trip.travelers}
          onChange={(value) => set("travelerName", value)}
        />

        <RefundField
          value={draft.refundableUntil}
          onChange={(value) => set("refundableUntil", value)}
        />

        <NotesField value={draft.notes} onChange={(value) => set("notes", value)} />

        <div className="flex flex-wrap gap-2 border-t border-line pt-4">
          {item.startsAt && (
            <SecondaryButton
              onClick={() => {
                unscheduleItem(item.id);
                onClose();
              }}
            >
              Unschedule
            </SecondaryButton>
          )}
          <DestructiveButton
            confirming={confirmDelete}
            onClick={() => {
              if (!confirmDelete) {
                setConfirmDelete(true);
                return;
              }
              removeItem(item.id);
              onClose();
            }}
          >
            {confirmDelete ? `Tap again to delete “${item.title}”` : "Delete this item"}
          </DestructiveButton>
        </div>
      </div>
    </Sheet>
  );
}
