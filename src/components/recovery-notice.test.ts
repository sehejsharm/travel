import { createElement, type ButtonHTMLAttributes, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/*
 * The notice as static HTML. A server render takes the server snapshot, which
 * has no copy; here it can take the client's instead, as it does once
 * hydrated. The store's answers are stubbed, and each button's handler is
 * noted under its words so a test can press it.
 */
const client = { on: false };
vi.mock("react", async (original) => {
  const react = await original<typeof import("react")>();
  return {
    ...react,
    useSyncExternalStore: <T>(
      subscribe: (onChange: () => void) => () => void,
      getSnapshot: () => T,
      getServerSnapshot?: () => T,
    ) => react.useSyncExternalStore(subscribe, getSnapshot, client.on ? getSnapshot : getServerSnapshot),
  };
});

const stored: { copy?: string; paused: boolean; failed: boolean } = { paused: false, failed: false };
vi.mock("@/lib/store/state", () => ({
  subscribe: () => () => undefined,
  unreadableCopy: () => stored.copy,
  savingPaused: () => stored.paused,
  saveFailed: () => stored.failed,
  discardUnreadableCopy: vi.fn(),
}));
vi.mock("@/lib/download", () => ({ download: vi.fn() }));

const presses: Record<string, () => void> = {};
vi.mock("./form", async (original) => {
  const form = await original<typeof import("./form")>();
  const pressable = (Button: (props: ButtonHTMLAttributes<HTMLButtonElement>) => ReactNode) =>
    function Pressable(props: ButtonHTMLAttributes<HTMLButtonElement>) {
      presses[String(props.children)] = props.onClick as () => void;
      return createElement(Button, props);
    };
  return { ...form, PrimaryButton: pressable(form.PrimaryButton), BorderlessButton: pressable(form.BorderlessButton) };
});

const { RecoveryNotice, SaveFailedNotice } = await import("./recovery-notice");
const { discardUnreadableCopy } = await import("@/lib/store/state");
const { download } = await import("@/lib/download");

const show = () => renderToStaticMarkup(createElement(RecoveryNotice));

beforeEach(() => {
  client.on = true;
  stored.copy = '{"trips":[{"id":"t1","name":"Japan"';
  stored.paused = false;
  stored.failed = false;
  vi.mocked(download).mockClear();
  vi.mocked(discardUnreadableCopy).mockClear();
});

describe("the recovery notice", () => {
  it("says the trips could not be opened, with the stop shape", () => {
    expect(show()).toMatch(
      /<p class="status-critical [^"]*">Your trips could not be opened\. Download them before you change anything\.<\/p>/,
    );
  });

  it("draws nothing on the server, so hydration matches whatever is stored", () => {
    client.on = false;

    expect(show()).toBe("");
  });

  it("draws nothing when every trip opened", () => {
    stored.copy = undefined;

    expect(show()).toBe("");
  });

  it("downloads the stored text as it is, as a dated JSON file", () => {
    show();
    presses["Download the saved copy"]();

    expect(download).toHaveBeenCalledWith(
      expect.stringMatching(/^manifest-unreadable-\d{4}-\d{2}-\d{2}\.json$/),
      '{"trips":[{"id":"t1","name":"Japan"',
      "application/json",
    );
    expect(discardUnreadableCopy).not.toHaveBeenCalled();
  });

  it("removes the copy only when asked", () => {
    show();
    presses["I have a copy, remove it"]();

    expect(discardUnreadableCopy).toHaveBeenCalledTimes(1);
  });

  it("says nothing is being saved while saving waits on the copy, a full restore included", () => {
    expect(show()).not.toContain("being saved");

    stored.paused = true;
    const html = show();

    expect(html).toContain("Nothing you change is being saved until you download this copy and remove it.");
    expect(html).toContain("That includes a backup restored with Replace everything.");
  });
});

describe("the notice of a save the browser refused", () => {
  const showFailed = () => renderToStaticMarkup(createElement(SaveFailedNotice));

  it("says what is on screen is not saved here, and links to the backup", () => {
    stored.failed = true;
    const html = showFailed();

    expect(html).toMatch(/^<p role="alert" class="status-critical [^"]*">Not saved on this device: /);
    expect(html).toMatch(/<a [^>]*href="\/more#this-device"[^>]*>export a backup now<\/a>\.<\/p>$/);
  });

  it("draws nothing while saves go through", () => {
    expect(showFailed()).toBe("");
  });

  it("draws nothing on the server, so hydration matches", () => {
    stored.failed = true;
    client.on = false;

    expect(showFailed()).toBe("");
  });
});
