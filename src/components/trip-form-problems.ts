import type { TripLeg } from "@/lib/domain/types";
import { readCost } from "@/lib/item-form";
import { countriesOf } from "@/lib/reference/destinations";
import type { TravelerInput } from "@/lib/store/state";
import { unpickedDestination } from "./destination-picker";
import { dayError, legErrors } from "./legs-editor";
import { expiryError } from "./traveler-quick-add";

/** What can stop the trip form saving, named for the field the cursor goes to. */
export type Kind =
  | "destination"
  | "start"
  | "end"
  | "traveler-name"
  | "traveler-expiry"
  | "leg"
  | "budget-amount"
  | "budget-currency";

export interface TripFormFields {
  mode: "new" | "edit";
  name: string;
  destinations: string[];
  /** Typed in the search but not picked. */
  destinationQuery: string;
  startDate: string;
  endDate: string;
  datesTbd: boolean;
  /** Typed under Who is going? but not added. */
  travelerName: string;
  travelers: TravelerInput[];
  legs: TripLeg[];
  budgetAmount: string;
  /** The currency picked, or else the home currency. */
  budgetCurrency: string;
}

/**
 * What is wrong with the trip form, worked out from its fields alone so it
 * can be tested without the screen. Besides the list, it returns what the
 * form shows beside each field, so the two cannot drift apart.
 */
export function tripFormProblems(fields: TripFormFields) {
  const isNew = fields.mode === "new";
  const countries = countriesOf(fields.destinations);

  // Nothing to create yet: no name, no destination, and none being typed.
  const blank = !fields.name.trim() && countries.length === 0 && !fields.destinationQuery.trim();

  const destinationPending = unpickedDestination(fields.destinationQuery, fields.destinations);

  const startError = fields.datesTbd ? undefined : dayError(fields.startDate);
  const endError = fields.datesTbd
    ? undefined
    : (dayError(fields.endDate) ??
      (!startError && fields.endDate < fields.startDate ? "Must be on or after you leave" : undefined));

  // Travellers are only added here when the trip is new; an existing trip edits them on its own screen.
  const expiryProblems = isNew ? fields.travelers.map(expiryError) : [];
  const expiryIndex = expiryProblems.findIndex(Boolean);

  // Legs are only held to the trip while the section that edits them is on screen.
  const legsShown = countries.length > 1 && !fields.datesTbd;
  const legProblem = legsShown
    ? fields.legs
        .map((leg, index) => ({ leg, index, errors: legErrors(leg, fields.startDate, fields.endDate) }))
        .find(({ errors }) => errors.startDate || errors.endDate)
    : undefined;

  const budgetReading = readCost(fields.budgetAmount, fields.budgetCurrency);
  const budgetAmountError =
    budgetReading.problem === "amount"
      ? "Not an amount"
      : budgetReading.amount !== undefined && budgetReading.amount <= 0
        ? "More than 0, or leave it empty"
        : undefined;
  const budgetCurrencyError =
    !budgetAmountError && budgetReading.problem === "currency" ? "Pick a currency" : undefined;
  const budget = budgetAmountError ? undefined : budgetReading.cost;

  /** In the order they are on screen, so the cursor goes to the first one a person would meet. */
  const problems: Kind[] = [];
  if (destinationPending) problems.push("destination");
  if (startError) problems.push("start");
  if (endError) problems.push("end");
  if (isNew && fields.travelerName.trim()) problems.push("traveler-name");
  if (expiryIndex >= 0) problems.push("traveler-expiry");
  if (legProblem) problems.push("leg");
  if (budgetAmountError) problems.push("budget-amount");
  if (budgetCurrencyError) problems.push("budget-currency");

  return {
    blank,
    problems,
    startError,
    endError,
    expiryProblems,
    expiryIndex,
    legsShown,
    legProblem,
    budgetAmountError,
    budgetCurrencyError,
    budget,
  };
}
