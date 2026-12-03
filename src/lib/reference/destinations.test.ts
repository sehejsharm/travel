import { describe, expect, it } from "vitest";
import { searchDestinations } from "./destinations";

const labels = (query: string) => searchDestinations(query).map((destination) => destination.label);

describe("the destination search", () => {
  it("still finds a country by the start of its name, ahead of its cities", () => {
    expect(labels("japan")[0]).toBe("Japan");
    expect(labels("portu")).toContain("Portugal");
  });

  it("reads an accent as the letter under it", () => {
    expect(labels("bogota")).toContain("Bogotá");
  });

  it("finds a name spelt with a letter that has no separable accent", () => {
    expect(labels("tromso")).toContain("Tromsø");
  });

  // Searches compare the way the rest of the app does (fold): an apostrophe
  // joins the letters either side of it, as people type Xi'an without one.
  it("joins a name across its apostrophe", () => {
    expect(labels("xian")).toContain("Xi'an");
    expect(labels("xi'an")).toContain("Xi'an");
    expect(labels("xi an")).not.toContain("Xi'an");
  });
});
