import { createElement, type ComponentProps, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DestructiveButton, Field, RemoveButton, Segmented, TextInput } from "./form";
import { DELETE_BUTTON_CLASSES, DESTRUCTIVE_BUTTON_CLASSES } from "./styles";

function field(props: { hint?: string; error?: string; group?: boolean }, control: ReactNode): string {
  return renderToStaticMarkup(
    createElement(Field, { label: "Call it", ...props } as ComponentProps<typeof Field>, control),
  );
}

const input = (props: Record<string, unknown> = {}) => createElement(TextInput, { value: "", onChange: () => {}, ...props });

/** The id a control is described by, and the element that id names. */
function describedBy(html: string, tag: string): { ids: string[]; text: (id: string) => string | undefined } {
  const ids = html.match(new RegExp(`<${tag}[^>]*aria-describedby="([^"]*)"`))?.[1].split(" ") ?? [];
  return {
    ids,
    text: (id) => html.match(new RegExp(`<span id="${id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"[^>]*>([^<]*)<`))?.[1],
  };
}

describe("Field", () => {
  it("keeps the hint out of the label, so it is not read as part of the control's name", () => {
    const html = field({ hint: "Left blank, it takes the destination's name." }, input());
    const label = html.match(/<label[^>]*>([\s\S]*?)<\/label>/)![1];
    expect(label).toContain("Call it");
    expect(label).not.toContain("Left blank");
    expect(html).toContain("Left blank");
  });

  it("describes the control with its hint instead", () => {
    const html = field({ hint: "Left blank, it takes the destination's name." }, input());
    const { ids, text } = describedBy(html, "input");
    expect(ids).toHaveLength(1);
    expect(text(ids[0])).toBe("Left blank, it takes the destination&#x27;s name.");
  });

  it("shows an error in place of the hint, with the stop shape, and describes the control with it", () => {
    const html = field({ hint: "A hint", error: "Pick a date after you leave" }, input());
    expect(html).not.toContain("A hint");
    const { ids, text } = describedBy(html, "input");
    expect(text(ids[0])).toBe("Pick a date after you leave");
    expect(html).toMatch(/<span id="[^"]*" class="text-caption text-critical status-critical">Pick a date after you leave</);
  });

  it("keeps a description the control already has", () => {
    const html = field({ hint: "A hint" }, input({ "aria-describedby": "own-note" }));
    const { ids, text } = describedBy(html, "input");
    expect(ids[0]).toBe("own-note");
    expect(text(ids[1])).toBe("A hint");
  });

  it("adds no description when there is nothing to say", () => {
    expect(field({}, input())).not.toContain("aria-describedby");
  });

  it("describes a Segmented group's radiogroup, and stays a div around it", () => {
    const html = field(
      { group: true, hint: "Estimated until you book" },
      createElement(Segmented, {
        label: "Price status",
        value: "estimated",
        options: [
          { value: "estimated", label: "Estimated" },
          { value: "booked", label: "Booked" },
        ],
        onChange: () => {},
      }),
    );
    expect(html).not.toContain("<label");
    const { ids, text } = describedBy(html, 'div role="radiogroup"');
    expect(text(ids[0])).toBe("Estimated until you book");
  });
});

describe("Segmented", () => {
  it("lays its segments on the neutral fill, not a tint of the primary", () => {
    const html = renderToStaticMarkup(
      createElement(Segmented, { label: "Type", value: "a", options: [{ value: "a", label: "A" }], onChange: () => {} }),
    );
    expect(html).toMatch(/<div role="radiogroup"[^>]*class="[^"]*bg-surface-2[^"]*"/);
    expect(html).not.toContain("bg-accent");
  });
});

describe("DestructiveButton", () => {
  const draw = (confirming?: boolean) =>
    renderToStaticMarkup(createElement(DestructiveButton, { confirming }, "Delete this item"));

  it("is neutral while a tap only asks, with a bin before its words", () => {
    const html = draw();

    expect(html).toMatch(/^<button class="[^"]*"><svg[^>]*aria-hidden="true"[^>]*>[\s\S]*<\/svg>Delete this item<\/button>$/);
    expect(html).toContain(`class="${DELETE_BUTTON_CLASSES} "`);
    expect(html).not.toContain("critical");
  });

  it("turns red on the step that confirms, keeping the bin and the words", () => {
    const html = draw(true);

    expect(html).toContain(`class="${DESTRUCTIVE_BUTTON_CLASSES} "`);
    expect(html).toMatch(/<\/svg>Delete this item<\/button>$/);
  });
});

describe("RemoveButton", () => {
  it("stays out of red under a pointer, with a wash that shows on a surface-2 row", () => {
    const html = renderToStaticMarkup(createElement(RemoveButton, null, "Remove"));

    expect(html).not.toContain("critical");
    expect(html).toContain("hover:bg-surface-3 hover:text-ink");
  });
});
