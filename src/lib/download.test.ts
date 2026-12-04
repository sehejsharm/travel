import { afterEach, describe, expect, it, vi } from "vitest";
import { download } from "./download";

describe("download", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("saves the contents under the name given, then lets the file go", async () => {
    const steps: string[] = [];
    const link = { href: "", download: "", click: () => steps.push("click") };
    vi.stubGlobal("document", { createElement: (tag: string) => (tag === "a" ? link : undefined) });
    const made = vi.spyOn(URL, "createObjectURL").mockImplementation(() => {
      steps.push("make");
      return "blob:file";
    });
    vi.spyOn(URL, "revokeObjectURL").mockImplementation((url) => {
      steps.push(`revoke ${url}`);
    });

    download("japan.ics", "BEGIN:VCALENDAR", "text/calendar;charset=utf-8");

    expect(link).toMatchObject({ href: "blob:file", download: "japan.ics" });
    expect(steps).toEqual(["make", "click", "revoke blob:file"]);
    const blob = made.mock.calls[0][0] as Blob;
    expect(blob.type).toBe("text/calendar;charset=utf-8");
    expect(await blob.text()).toBe("BEGIN:VCALENDAR");
  });
});
