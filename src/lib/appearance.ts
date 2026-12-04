/*
 * Light, Dark or Match phone, remembered on this device only. The script in
 * the root layout reads the same key before anything is drawn, so a reload
 * never flashes the other mode: the key and its two values are shared with it.
 * No key means match the phone.
 */
export type Appearance = "system" | "light" | "dark";

const KEY = "manifest.theme";
const EVENT = "manifest:theme";

/** The page colour in each mode (--bg in globals.css), for the browser's own bar; the root layout uses it too. */
export const PAGE_COLOURS = { light: "#f3f7f6", dark: "#0f1719" };

/** What the page shows, which the layout's script copied from storage, so it holds even when storage is blocked. */
export function readAppearance(): Appearance {
  const theme = document.documentElement.dataset.theme;
  return theme === "light" || theme === "dark" ? theme : "system";
}

export function setAppearance(choice: Appearance) {
  try {
    if (choice === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, choice);
  } catch {
    // Storage blocked: the choice still holds until the page reloads.
  }

  const root = document.documentElement;
  if (choice === "system") delete root.dataset.theme;
  else root.dataset.theme = choice;

  // The browser's bar follows a choice that differs from the phone. Matching
  // the phone hands each meta back the colour of its own media query.
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    const mode = choice === "system" ? (meta.media.includes("dark") ? "dark" : "light") : choice;
    meta.content = PAGE_COLOURS[mode];
  }

  window.dispatchEvent(new Event(EVENT));
}

/** For useSyncExternalStore, whose server snapshot is "system". */
export function subscribeAppearance(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  return () => window.removeEventListener(EVENT, onChange);
}
