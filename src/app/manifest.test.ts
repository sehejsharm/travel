import { describe, expect, it } from "vitest";
import manifest from "./manifest";

describe("the web app manifest", () => {
  it("names the installed app without a dash breaking it", () => {
    expect(manifest().name).toBe("Manifest: trip planner");
    expect(manifest().name).not.toMatch(/[‒-―-]/);
  });
});
