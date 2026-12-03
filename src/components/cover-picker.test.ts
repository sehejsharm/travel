import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { hueGradient } from "@/lib/theme";
import { ACCENT_CHOICES, CoverPicker } from "./cover-picker";

function render(accentHue?: number): string {
  return renderToStaticMarkup(
    createElement(CoverPicker, {
      name: "Japan in spring",
      seed: "JPTH",
      dates: "Mon 14 Dec to Tue 22 Dec",
      countries: ["JP"],
      accentHue,
      onChange: () => {},
    }),
  );
}

/** The swatch button with this label. */
function swatch(html: string, label: string): string {
  return html.match(new RegExp(`<button[^>]*aria-label="${label}"[^>]*>`))![0];
}

describe("the cover picker", () => {
  it("offers Clay and Plum outside the hero's red band, each drawn at its own hue", () => {
    const hues = Object.fromEntries(ACCENT_CHOICES.map((choice) => [choice.label, choice.hue]));
    expect(hues.Clay).toBe(45);
    expect(hues.Plum).toBe(315);
  });

  it("shows a trip saved with the old Plum (330) or Clay (18) as that swatch chosen", () => {
    const plum = render(330);
    expect(swatch(plum, "Plum")).toContain('aria-pressed="true"');
    expect(swatch(plum, "Plum")).toContain("border-accent");
    expect(swatch(plum, "Clay")).toContain('aria-pressed="false"');

    expect(swatch(render(18), "Clay")).toContain('aria-pressed="true"');
  });

  it("previews the old Plum as the new one", () => {
    // React writes the inline style with its quotes and parentheses as they are.
    expect(render(330)).toContain(`background-image:${hueGradient(315)}`);
  });

  it("draws the preview as a hero: a white focus ring, full white text and darkened chips", () => {
    const html = render(45);
    expect(html).toMatch(/<div class="hero-surface [^"]*text-white/);
    expect(html).not.toContain("text-white/80");
    // As on the trip hero: a white wash lifts the gradient under white text to 5.79:1, a black one keeps it at 8.38:1.
    expect(html).toMatch(/<span class="[^"]*bg-black\/10[^"]*">🇯🇵 JP<\/span>/u);
    expect(html).not.toContain("bg-white/10");
  });
});
