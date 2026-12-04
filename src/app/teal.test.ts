import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("the retired teal", () => {
  // With its tokens gone, a teal class would quietly draw nothing at all.
  it("is named by no stylesheet or source file", () => {
    const naming = readdirSync(SRC, { recursive: true, encoding: "utf8" })
      .filter((file) => /\.(?:css|tsx?)$/.test(file) && !file.endsWith(".test.ts"))
      .filter((file) => /\bteal\b|-teal/.test(readFileSync(path.join(SRC, file), "utf8")));

    expect(naming).toEqual([]);
  });
});
