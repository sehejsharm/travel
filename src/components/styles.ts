/*
 * The looks of the form controls as class strings, built to Apple's
 * text-field and button specs with the brand filled in. docs/design-system.md
 * has the reasoning behind each number.
 *
 * A plain module, not a client one, so a server component (the legal pages)
 * gets the strings themselves. Imported from form.tsx, which is "use client",
 * a server component is handed a client reference instead, and the link
 * renders unstyled.
 *
 * Inputs set 17px text: Safari zooms the page into any field smaller than
 * 16px on focus, which is the single most un-native thing a web form does.
 * Every control is at least 44px tall, the smallest target a thumb can hit.
 */

/*
 * A field's edge is field-edge, 3:1 on any surface, so an empty one can be
 * found. Focus is the primary outline every control gets (globals.css), shown
 * at once, with the border turning primary beside it. Placeholders are
 * ink-soft: on some fields they are the only hint there is.
 */
export const INPUT_CLASSES =
  "min-h-11 w-full rounded-input border border-field-edge bg-surface px-3 py-2 text-body text-ink placeholder:text-ink-soft focus:border-accent disabled:cursor-not-allowed disabled:opacity-40";

/*
 * Apple's pop-up button: a native select drawn as text with no box, for a
 * small choice inside a row (whose job a task is). Secondary text while its
 * empty choice (value "") is picked, primary once something is; the primary
 * colour only in the wash under a pointer and the focus outline, since it
 * marks the primary action. 16px, so Safari does not zoom into it.
 */
export const POPUP_BUTTON_CLASSES =
  "press min-h-11 cursor-pointer rounded-control bg-transparent px-2 text-callout text-ink has-[option[value='']:checked]:text-ink-soft hover:bg-accent-soft";

/*
 * The button looks, so a link that acts as a button (a Link to /trip/new, say) is drawn exactly like one.
 * Disabled, a button is drawn as the doc has it: ink-faint text on a surface-3 fill (no fill on
 * a borderless one) and the not-allowed cursor, not a faded primary bar that still looks like the
 * way on.
 */
export const PRIMARY_BUTTON_CLASSES =
  "press shine flex min-h-12 w-full items-center justify-center gap-2 rounded-control bg-accent px-4 py-2 text-body font-medium text-accent-ink disabled:cursor-not-allowed disabled:bg-surface-3 disabled:text-ink-faint";

export const SECONDARY_BUTTON_CLASSES =
  "press inline-flex min-h-11 items-center justify-center gap-2 rounded-control bg-accent-soft px-4 py-2 text-subheadline font-medium text-accent-strong disabled:cursor-not-allowed disabled:bg-surface-3 disabled:text-ink-faint";

/* The step that confirms something that cannot be undone: red, beside a bin and words saying what goes. */
export const DESTRUCTIVE_BUTTON_CLASSES =
  "press inline-flex min-h-11 items-center justify-center gap-2 rounded-control bg-critical-soft px-4 py-2 text-subheadline font-medium text-critical disabled:cursor-not-allowed disabled:bg-surface-3 disabled:text-ink-faint";

/* The same button before that step: neutral, since a first tap only asks. */
export const DELETE_BUTTON_CLASSES =
  "press inline-flex min-h-11 items-center justify-center gap-2 rounded-control bg-surface-2 px-4 py-2 text-subheadline font-medium text-ink disabled:cursor-not-allowed disabled:bg-surface-3 disabled:text-ink-faint";

/*
 * Removing one entry from a list: quiet secondary text, so a column of them
 * does not shout, turning to ink on surface-3 under a pointer, a wash that
 * shows on a card and on a surface-2 row alike. Red is kept for a step that
 * confirms a delete. Its own class string rather
 * than overrides on the borderless one, because Tailwind decides which of two
 * same-property utilities wins, not the order they are written in.
 */
export const REMOVE_BUTTON_CLASSES =
  "press inline-flex min-h-11 items-center justify-center gap-2 rounded-control px-3 py-2 text-subheadline font-medium text-ink-soft hover:bg-surface-3 hover:text-ink disabled:cursor-not-allowed disabled:bg-transparent disabled:text-ink-faint";

export const BORDERLESS_BUTTON_CLASSES =
  "press inline-flex min-h-11 items-center justify-center gap-2 rounded-control px-3 py-2 text-subheadline font-medium text-accent-strong hover:bg-accent-soft disabled:cursor-not-allowed disabled:bg-transparent disabled:text-ink-faint";
