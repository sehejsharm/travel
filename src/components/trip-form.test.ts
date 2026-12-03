import { createElement, type ComponentProps, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Trip } from "@/lib/domain/types";
import { PURPOSES } from "@/lib/trip-purpose";

/*
 * The trip form as static HTML. Pressing its button, or typing in a field, is
 * calling the handler the form gave it on that render, with the store's
 * writes stubbed so what would be saved can be read.
 */
const button: { press?: () => void } = {};
/** Each borderless button's tap, by its text, as the form last drew it. */
const taps = new Map<string, () => void>();
/** Each Field's control, by its label, as the form last drew it. */
const fields = new Map<string, Record<string, unknown>>();
vi.mock("./form", async (original) => {
  const actual = await original<typeof import("./form")>();
  return {
    ...actual,
    PrimaryButton: (props: ComponentProps<typeof actual.PrimaryButton>) => {
      button.press = () => props.onClick?.(undefined as never);
      return createElement(actual.PrimaryButton, props);
    },
    BorderlessButton: (props: ComponentProps<typeof actual.BorderlessButton>) => {
      taps.set(String(props.children), () => props.onClick?.(undefined as never));
      return createElement(actual.BorderlessButton, props);
    },
    Field: (props: ComponentProps<typeof actual.Field>) => {
      fields.set(props.label, (props.children as ReactElement<Record<string, unknown>>).props);
      return createElement(actual.Field, props);
    },
  };
});
/** The destination picker's props, as the form last drew it. */
const picker: { props?: ComponentProps<typeof import("./destination-picker").DestinationPicker> } = {};
vi.mock("./destination-picker", async (original) => {
  const actual = await original<typeof import("./destination-picker")>();
  return {
    ...actual,
    DestinationPicker: (props: ComponentProps<typeof actual.DestinationPicker>) => {
      picker.props = props;
      return createElement(actual.DestinationPicker, props);
    },
  };
});
/** Drawn open when asked, so the fields folded inside can be reached. */
const folds = { open: false };
vi.mock("./disclosure", async (original) => {
  const actual = await original<typeof import("./disclosure")>();
  return {
    ...actual,
    Disclosure: (props: ComponentProps<typeof actual.Disclosure>) =>
      createElement(actual.Disclosure, folds.open ? { ...props, open: true } : props),
  };
});
vi.mock("@/lib/store/state", async (original) => ({
  ...(await original<typeof import("@/lib/store/state")>()),
  updateTrip: vi.fn(),
  createTrip: vi.fn(() => "t2"),
}));
/** The budget fields start as a test types them. */
const typed: { budgetAmount?: string; budgetCurrency?: string } = {};
vi.mock("react", async (original) => {
  const react = await original<typeof import("react")>();
  return {
    ...react,
    useState: <S>(initial: S | (() => S)) =>
      react.useState(() => {
        const value = typeof initial === "function" ? (initial as () => S)() : initial;
        return value && typeof value === "object" && "budgetAmount" in value ? { ...value, ...typed } : value;
      }),
  };
});

const { TripForm } = await import("./trip-form");
const { DestinationPicker } = await import("./destination-picker");
const { TravelerQuickAdd } = await import("./traveler-quick-add");
const { createTrip, updateTrip } = await import("@/lib/store/state");

const trip: Trip = {
  id: "t1",
  name: "Japan",
  homeCountry: "GB",
  destinationCountries: ["JP"],
  startDate: "2026-11-28",
  endDate: "2026-12-06",
  travelers: [],
};

function show(current?: Trip, onDone: (tripId: string) => void = () => {}): string {
  fields.clear();
  return renderToStaticMarkup(
    createElement(TripForm, {
      trip: current,
      onDone,
      submitLabel: current ? "Done" : "Create trip",
    }),
  );
}

/** Types into a field, as its input's change event would. */
function type(label: string, value: string): void {
  const control = fields.get(label);
  if (!control) throw new Error(`No field called ${label}`);
  (control.onChange as (event: { target: { value: string } }) => void)({ target: { value } });
}

beforeEach(() => {
  vi.mocked(updateTrip).mockClear();
  vi.mocked(createTrip).mockClear();
  folds.open = false;
});

describe("the trip form on an existing trip", () => {
  it("leaves interests out of Done, so it cannot put back what their own section just saved", () => {
    // Opened before anything was picked; the trip screen's interests then save on their own.
    show(trip);
    button.press!();

    expect(updateTrip).toHaveBeenCalledTimes(1);
    const [id, patch] = vi.mocked(updateTrip).mock.calls[0];
    expect(id).toBe("t1");
    expect(patch.name).toBe("Japan");
    expect(Object.keys(patch)).not.toContain("interests");
  });

  it("has no picker of its own for interests, which the trip screen has", () => {
    expect(show(trip)).not.toContain("Personalise suggestions");
    expect(show()).toContain("Personalise suggestions");
  });
});

describe("editing a trip saves as you go", () => {
  it("saves a new name as it is typed, with what Done would send and no interests", () => {
    show(trip);
    type("Call it", "Japan, autumn");

    expect(updateTrip).toHaveBeenCalledTimes(1);
    const [id, patch] = vi.mocked(updateTrip).mock.calls[0];
    expect(id).toBe("t1");
    expect(patch).toMatchObject({
      name: "Japan, autumn",
      destinationCountries: ["JP"],
      startDate: "2026-11-28",
      endDate: "2026-12-06",
      homeCountry: "GB",
    });
    expect(Object.keys(patch)).not.toContain("interests");
  });

  it("saves a destination as it is picked", () => {
    show(trip);
    picker.props!.onChange(["JP", "TH"]);

    expect(updateTrip).toHaveBeenCalledTimes(1);
    expect(vi.mocked(updateTrip).mock.calls[0][1]).toMatchObject({ destinationCountries: ["JP", "TH"] });
  });

  it("does not save a budget that is not an amount", () => {
    folds.open = true;
    show({ ...trip, budgetTarget: { amount: 50000, currency: "INR" } });
    type("Target", "abc");

    expect(updateTrip).not.toHaveBeenCalled();
  });

  it("does not save a date half typed, which a date field reads as empty", () => {
    show(trip);
    type("Leaving", "");

    expect(updateTrip).not.toHaveBeenCalled();
  });

  it("does not save a trip with no name and no destination", () => {
    show({ ...trip, destinationCountries: [] });
    type("Call it", "");

    expect(updateTrip).not.toHaveBeenCalled();
  });

  it("leaves a new trip unsaved until Create", () => {
    show();
    type("Call it", "Autumn");

    expect(updateTrip).not.toHaveBeenCalled();
    expect(createTrip).not.toHaveBeenCalled();
  });
});

describe("Done", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("saves and closes when nothing needs fixing", () => {
    const onDone = vi.fn();
    show(trip, onDone);
    button.press!();

    expect(updateTrip).toHaveBeenCalledTimes(1);
    expect(onDone).toHaveBeenCalledWith("t1");
  });

  it("saves nothing and goes to the first problem when something does", () => {
    const frames: (() => void)[] = [];
    const focus = vi.fn();
    const getElementById = vi.fn(() => ({ focus }));
    vi.stubGlobal("requestAnimationFrame", (callback: () => void) => frames.push(callback));
    vi.stubGlobal("document", { getElementById });
    const onDone = vi.fn();

    // Back before leaving.
    show({ ...trip, endDate: "2026-11-20" }, onDone);
    button.press!();
    frames.forEach((frame) => frame());

    expect(updateTrip).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
    expect(getElementById).toHaveBeenCalledWith(fields.get("Back")!.id);
    expect(focus).toHaveBeenCalled();
  });
});

describe("a greyed-out button", () => {
  /** The button's description, and the text of the element it points at. */
  function reason(html: string, label: string): string | undefined {
    const id = html.match(new RegExp(`<button[^>]*aria-describedby="([^"]+)"[^>]*>${label}</button>`))?.[1];
    return id && html.match(new RegExp(`<p id="${id}"[^>]*>([^<]*)</p>`))?.[1];
  }

  it("says why on a new trip, in place of the note that everything is optional", () => {
    const html = show();

    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Create trip<\/button>/);
    expect(reason(html, "Create trip")).toBe("Add a destination or a name to create the trip.");
    expect(html).not.toContain("Everything above the button is optional");
  });

  it("says why on a trip being edited, whatever else is filled in", () => {
    const html = show({
      ...trip,
      name: "",
      destinationCountries: [],
      budgetTarget: { amount: 50000, currency: "INR" },
    });

    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Done<\/button>/);
    expect(reason(html, "Done")).toBe("Add a destination or a name to save the trip.");
  });

  it("is not described once there is something to save", () => {
    const html = show(trip);

    expect(html).not.toContain("Add a destination or a name");
    expect(html).not.toMatch(/<button[^>]*aria-describedby="[^"]*"[^>]*>Done<\/button>/);
  });
});

describe("the When toggle", () => {
  it("says what it does, not a status that is wrong while the dates are filled in", () => {
    const html = show(trip);

    expect(html).toMatch(/<button[^>]*>Skip dates for now<\/button>/);
    expect(html).not.toContain("No dates yet");
    expect(html).toContain('value="2026-11-28"');
  });

  it("says skipping dates also holds back the visa and passport checks", () => {
    const html = show({ ...trip, datesTbd: true });

    expect(html).toContain(
      "Fine. File ideas now and add dates later. Visa and passport checks, weather and jet lag stay quiet until you do.",
    );
  });

  it("does not save the placeholder dates when an existing trip turns its dates back on", () => {
    show({ ...trip, datesTbd: true });
    taps.get("I know the dates")!();

    expect(updateTrip).not.toHaveBeenCalled();

    // The tap leaves the form as it draws the same trip with dates, where a date typed saves.
    show(trip);
    type("Leaving", "2026-11-29");

    expect(updateTrip).toHaveBeenCalledTimes(1);
    expect(vi.mocked(updateTrip).mock.calls[0][1]).toMatchObject({ startDate: "2026-11-29", datesTbd: undefined });
  });
});

describe("Where are you going?", () => {
  it("is the search's own visible label, not an aria-label, and not wrapped around the suggestions", () => {
    const html = show(trip);
    const match = html.match(/<label for="([^"]+)"[^>]*>Where are you going\?<\/label>(<input[^>]*>)/);

    expect(match).not.toBeNull();
    const [, id, input] = match!;
    expect(input).toContain(`id="${id}"`);
    expect(input).not.toContain("aria-label");
    expect(html).not.toContain("Search for a city or country");
  });

  it("draws its label like a Field's", () => {
    expect(show(trip)).toMatch(/<label for="[^"]+" class="text-footnote font-medium text-ink-soft">Where are you going\?/);
  });
});

describe("the trip form's errors", () => {
  it("draw the stop shape beside a destination typed but not picked", () => {
    const html = renderToStaticMarkup(
      createElement(DestinationPicker, {
        label: "Where are you going?",
        selected: [],
        onChange: () => {},
        query: "Kyo",
        onQueryChange: () => {},
        inputId: "where",
        unpicked: true,
      }),
    );

    expect(html).toMatch(/<p id="where-note" class="[^"]*\bstatus-critical\b[^"]*">Not added yet/);
  });

  it("draw the stop shape beside a traveller's name already on the list", () => {
    const html = renderToStaticMarkup(
      createElement(TravelerQuickAdd, {
        travelers: [{ name: "Asha" }],
        homeCountry: "GB",
        onChange: () => {},
        pending: "Asha",
        onPendingChange: () => {},
        idPrefix: "quick",
      }),
    );

    expect(html).toMatch(/<p id="quick-traveler-name-error" class="[^"]*\bstatus-critical\b[^"]*">Asha is already on the list/);
  });
});

describe("the budget's currency", () => {
  beforeEach(() => {
    folds.open = true;
  });

  afterEach(() => {
    delete typed.budgetAmount;
    delete typed.budgetCurrency;
  });

  it("shows the currency typed with the amount, not the one picked, since that is what saves", () => {
    typed.budgetAmount = "$2000";
    typed.budgetCurrency = "INR";

    expect(show(trip)).toMatch(/<option value="USD" selected="">USD<\/option>/);
  });

  it("shows rupees typed with the amount over the home currency when none is picked", () => {
    typed.budgetAmount = "₹1,50,000";
    typed.budgetCurrency = "";

    expect(show(trip)).toMatch(/<option value="INR" selected="">INR<\/option>/);
  });
});

describe("the purpose chips", () => {
  it("draw a hidden line icon beside each name, not an emoji", () => {
    const html = show(trip);

    for (const purpose of PURPOSES) {
      expect(html).toMatch(
        new RegExp(`<button[^>]*aria-pressed="false"[^>]*><svg[^>]*aria-hidden="true"[^>]*>(?:(?!</?button)[\\s\\S])*?</svg>${purpose.label}</button>`),
      );
    }
    expect(html).not.toMatch(/🌤|💼|🧸|🥂|🎒|👥|🥾/u);
  });
});
