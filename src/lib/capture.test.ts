import { afterEach, describe, expect, it, vi } from "vitest";
import { requestExtraction } from "./capture";

/*
 * What the Add screen shows when reading fails, with fetch stubbed so nothing
 * leaves the test: no answer at all, a web page where data was expected, and
 * the server's own message.
 */
const OFFLINE =
  "You’re offline. Reading needs a connection. Your text is kept here, so tap Extract again when you’re back online, or use Fill in by hand now.";
const NO_ANSWER = "Our server didn’t answer. Try again in a minute.";

function answer(response: Response | Error) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      if (response instanceof Error) throw response;
      return response;
    }),
  );
}

describe("reading something in", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("says the phone is offline when no answer comes, whatever the browser calls it", async () => {
    answer(new TypeError("Failed to fetch"));
    await expect(requestExtraction({ text: "dinner", source: "manual" })).rejects.toThrow(OFFLINE);

    answer(new TypeError("NetworkError when attempting to fetch resource."));
    await expect(requestExtraction({ text: "dinner", source: "manual" })).rejects.toThrow(OFFLINE);
  });

  it("names the screenshot and its button when a screenshot is what is kept", async () => {
    answer(new TypeError("Failed to fetch"));
    await expect(
      requestExtraction({ source: "screenshot", image: { data: "aGVsbG8=", mediaType: "image/jpeg" } }),
    ).rejects.toThrow(
      "You’re offline. Reading needs a connection. Your screenshot is kept here, so tap Read the screenshot again when you’re back online, or use Fill in by hand now.",
    );
  });

  it("says the server did not answer when a web page comes back instead of data", async () => {
    answer(new Response("<html><body>504 Gateway Timeout</body></html>", { status: 504 }));
    await expect(requestExtraction({ text: "dinner", source: "manual" })).rejects.toThrow(NO_ANSWER);

    // A page can come back with a success status too.
    answer(new Response("<html><body>Hello</body></html>", { status: 200 }));
    await expect(requestExtraction({ text: "dinner", source: "manual" })).rejects.toThrow(NO_ANSWER);
  });

  it("passes on the server's own words when it sends them", async () => {
    answer(Response.json({ error: "Could not read that screenshot just now." }, { status: 503 }));
    await expect(requestExtraction({ text: "dinner", source: "manual" })).rejects.toThrow(
      "Could not read that screenshot just now.",
    );

    // Anything else under "error" is not words to show.
    answer(Response.json({ error: { code: 503 } }, { status: 503 }));
    await expect(requestExtraction({ text: "dinner", source: "manual" })).rejects.toThrow(NO_ANSWER);
  });

  it("hands back what was read", async () => {
    const result = { draft: { title: "Dinner" }, confidence: 0.4, method: "deterministic", foundFields: [] };
    answer(Response.json(result));
    await expect(requestExtraction({ text: "dinner", source: "manual" })).resolves.toEqual(result);
  });
});
