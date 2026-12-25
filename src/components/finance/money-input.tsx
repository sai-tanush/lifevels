"use client";

import * as React from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  evaluateMoneyExpression,
  formatMoneyDisplay,
  hasMathExpression,
  sanitizeMoneyInput,
} from "./utils";

type InputProps = React.ComponentProps<typeof Input>;

export type MoneyInputProps = Omit<
  InputProps,
  "value" | "onChange" | "type" | "inputMode" | "defaultValue"
> & {
  /** Canonical rupee string without grouping (e.g. "120000.5"). */
  value: string;
  onChange: (raw: string) => void;
  /** Accept + - * / ( ) and evaluate the expression on blur and submit. */
  allowMath?: boolean;
};

/**
 * Rupee amount field: displays live Indian digit grouping while keeping the
 * state string unformatted (so it can be converted to integer paise on save).
 * Optionally accepts quick math such as "120+80".
 */
export const MoneyInput = React.forwardRef<HTMLInputElement, MoneyInputProps>(function MoneyInput(
  { value, onChange, allowMath = false, className, onBlur, ...props },
  ref,
) {
  const innerRef = React.useRef<HTMLInputElement | null>(null);
  const caretRef = React.useRef<number | null>(null);

  const setRef = React.useCallback(
    (node: HTMLInputElement | null) => {
      innerRef.current = node;
      if (typeof ref === "function") ref(node);
      else if (ref) ref.current = node;
    },
    [ref],
  );

  const display = formatMoneyDisplay(value);

  React.useLayoutEffect(() => {
    const el = innerRef.current;
    const pos = caretRef.current;
    if (!el || pos == null) return;
    caretRef.current = null;
    const clamped = Math.min(pos, el.value.length);
    try {
      el.setSelectionRange(clamped, clamped);
    } catch {
      // Some input types do not support selection ranges.
    }
  }, [display]);

  function handleChange(event: React.ChangeEvent<HTMLInputElement>) {
    const el = event.target;
    const rawValue = el.value;
    const caret = el.selectionStart ?? rawValue.length;
    const beforeClean = sanitizeMoneyInput(rawValue.slice(0, caret));
    const nextRaw = sanitizeMoneyInput(rawValue);
    const nextDisplay = formatMoneyDisplay(nextRaw);
    let pos = 0;
    let seen = 0;
    while (pos < nextDisplay.length && seen < beforeClean.length) {
      if (nextDisplay[pos] !== ",") seen += 1;
      pos += 1;
    }
    caretRef.current = pos;
    onChange(nextRaw);
  }

  function handleBlur(event: React.FocusEvent<HTMLInputElement>) {
    if (allowMath && value && hasMathExpression(value)) {
      const result = evaluateMoneyExpression(value);
      if (result !== null && result > 0) {
        const paise = result * 100;
        if (Math.abs(paise - Math.round(paise)) <= 1e-6) {
          onChange(String(Math.round(paise) / 100));
        }
      }
    }
    onBlur?.(event);
  }

  return (
    <Input
      ref={setRef}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      value={display}
      onChange={handleChange}
      onBlur={handleBlur}
      className={cn("tabular-nums", className)}
      {...props}
    />
  );
});
