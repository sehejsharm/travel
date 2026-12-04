"use client";

import { cloneElement, isValidElement, useId, type ReactNode } from "react";
import { LineIcon } from "./line-icon";
import {
  BORDERLESS_BUTTON_CLASSES,
  DELETE_BUTTON_CLASSES,
  DESTRUCTIVE_BUTTON_CLASSES,
  INPUT_CLASSES,
  PRIMARY_BUTTON_CLASSES,
  REMOVE_BUTTON_CLASSES,
  SECONDARY_BUTTON_CLASSES,
} from "./styles";

/*
 * The shared form controls. Their looks live in styles.ts, so links and
 * server components can share them.
 */

/** Focus by id once the render in progress has landed (and opened a section, if it had to). */
export function focusSoon(id: string): void {
  requestAnimationFrame(() => document.getElementById(id)?.focus());
}

/**
 * A label over its control, with a hint or an error under it. The hint and
 * the error sit outside the <label>, so they are not read out as part of the
 * control's name, and describe it instead (aria-describedby on the one child).
 * TextInput, TextArea, Select and Segmented pass that on to their control; any
 * other child must forward aria-describedby to its control too.
 */
export function Field({
  label,
  hint,
  error,
  group = false,
  children,
}: {
  label: string;
  hint?: string;
  /** Shown in place of the hint, in the critical tone, while the value is wrong. */
  error?: string;
  /**
   * For a control that labels itself, like a Segmented group. Wrapped in a
   * <label>, its first button would take the label's text as its own name.
   */
  group?: boolean;
  children: ReactNode;
}) {
  const Tag = group ? "div" : "label";
  const messageId = useId();
  const message = error || hint;
  // Always the same wrapper, so the control is not remounted (and does not
  // lose focus) when an error appears or clears.
  const control =
    message && isValidElement<{ "aria-describedby"?: string }>(children)
      ? cloneElement(children, {
          "aria-describedby": [children.props["aria-describedby"], messageId].filter(Boolean).join(" "),
        })
      : children;
  return (
    <div className="flex flex-col gap-2">
      <Tag className="flex flex-col gap-2">
        <span className="text-footnote font-medium text-ink-soft">{label}</span>
        {control}
      </Tag>
      {error ? (
        <span id={messageId} className="text-caption text-critical status-critical">
          {error}
        </span>
      ) : (
        hint && (
          <span id={messageId} className="text-caption text-ink-soft">
            {hint}
          </span>
        )
      )}
    </div>
  );
}

export function TextInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`${INPUT_CLASSES} ${props.className ?? ""}`} />;
}

export function TextArea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={`${INPUT_CLASSES} resize-y ${props.className ?? ""}`} />;
}

export function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={`${INPUT_CLASSES} ${props.className ?? ""}`} />;
}

/**
 * Apple's segmented control: a pill track in the neutral fill (a tinted track
 * would read as an action), and the chosen segment raised on it as a solid,
 * shadowed pill. The track is 44px tall, and each segment's hit area fills it.
 */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  "aria-describedby": describedBy,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  label: string;
  /** A hint or error for the whole group, from Field. */
  "aria-describedby"?: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      aria-describedby={describedBy}
      className="flex gap-1 rounded-full bg-surface-2 p-1"
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(option.value)}
            className={`press tap h-9 flex-1 rounded-full px-3 text-footnote font-medium ${
              active ? "bg-surface text-ink shadow-sm" : "text-ink-soft hover:text-ink"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/** The one action a screen is for: filled with the primary, full width. */
export function PrimaryButton({
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={`${PRIMARY_BUTTON_CLASSES} ${props.className ?? ""}`}
    >
      {children}
    </button>
  );
}

/** A supporting action: a translucent wash of the primary under primary-tinted text. */
export function SecondaryButton({
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={`${SECONDARY_BUTTON_CLASSES} ${props.className ?? ""}`}
    >
      {children}
    </button>
  );
}

/**
 * Deleting or replacing something, always with a bin before its words.
 * Neutral while a tap only asks, and red on the step that confirms it.
 */
export function DestructiveButton({
  confirming = false,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { confirming?: boolean }) {
  return (
    <button
      {...props}
      className={`${confirming ? DESTRUCTIVE_BUTTON_CLASSES : DELETE_BUTTON_CLASSES} ${props.className ?? ""}`}
    >
      <LineIcon name="bin" size={16} className="shrink-0" />
      {children}
    </button>
  );
}

export function RemoveButton({
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button {...props} className={`${REMOVE_BUTTON_CLASSES} ${props.className ?? ""}`}>
      {children}
    </button>
  );
}

/** A quiet action: primary-tinted text only, with a wash under a pointer. */
export function BorderlessButton({
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={`${BORDERLESS_BUTTON_CLASSES} ${props.className ?? ""}`}
    >
      {children}
    </button>
  );
}
