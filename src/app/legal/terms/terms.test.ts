import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import Terms from "./page";

describe("the terms", () => {
  it("marks the not-advice warning with the warning shape, not by its colour alone", () => {
    const html = renderToStaticMarkup(createElement(Terms));

    expect(html).toMatch(/<p class="status-warning [^"]*text-warning"><strong[^>]*>Manifest is not a legal/);
  });
});
