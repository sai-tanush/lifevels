"use client";

import * as React from "react";
import { ArrowUp, Loader2, Mic, Square } from "lucide-react";
import { cn } from "@/lib/utils";

export const COMPOSER_MIN_HEIGHT = 40;
export const COMPOSER_MAX_HEIGHT = 160;
export const COMPOSER_FOOTNOTE =
  "Planvell can make mistakes. Check changes before you confirm.";

export function nextComposerTextareaHeight(
  scrollHeight: number,
  maxHeight: number = COMPOSER_MAX_HEIGHT,
): number {
  if (!Number.isFinite(scrollHeight) || scrollHeight <= 0) return COMPOSER_MIN_HEIGHT;
  return Math.min(Math.max(Math.round(scrollHeight), COMPOSER_MIN_HEIGHT), maxHeight);
}

export type ComposerKeyLike = {
  key: string;
  shiftKey?: boolean;
  isComposing?: boolean;
  keyCode?: number;
};

export function isComposerComposing(event: ComposerKeyLike): boolean {
  return Boolean(event.isComposing) || event.keyCode === 229;
}

export function isComposerSendEnter(event: ComposerKeyLike): boolean {
  return event.key === "Enter" && !event.shiftKey && !isComposerComposing(event);
}

export type ComposerSendMode = "disabled" | "send" | "stop";

export function composerSendMode(input: { value: string; sending: boolean }): ComposerSendMode {
  if (input.sending) return "stop";
  return input.value.trim().length > 0 ? "send" : "disabled";
}

export function ComposerSendButton({
  value,
  sending,
  stopping,
  onSend,
  onStop,
}: {
  value: string;
  sending: boolean;
  stopping: boolean;
  onSend: () => void;
  onStop: () => void;
}) {
  const mode = composerSendMode({ value, sending });
  const isStop = mode === "stop";
  return (
    <button
      type="button"
      onClick={isStop ? onStop : onSend}
      disabled={isStop ? stopping : mode === "disabled"}
      aria-label={isStop ? "Stop response" : "Send message"}
      data-testid={isStop ? "agent-stop-button" : "agent-send-button"}
      className="group flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-opacity duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed md:h-9 md:w-9"
    >
      <span
        className={cn(
          "flex h-9 w-9 items-center justify-center rounded-full transition-colors duration-150 ease-out",
          mode === "disabled"
            ? "bg-bg-muted text-text-muted"
            : "bg-accent-solid text-on-accent group-hover:bg-accent-solid-hover",
          isStop && stopping && "opacity-60",
        )}
      >
        {isStop ? (
          <Square className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
        ) : (
          <ArrowUp className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
        )}
      </span>
    </button>
  );
}

export function ComposerMicButton({
  ariaLabel,
  pressed,
  listening,
  busy,
  active,
  error,
  phase,
  device,
  describedBy,
  onClick,
}: {
  ariaLabel: string;
  pressed: boolean;
  listening: boolean;
  busy: boolean;
  active: boolean;
  error: boolean;
  phase: string;
  device: string;
  describedBy?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      aria-pressed={pressed}
      aria-describedby={describedBy}
      data-testid="agent-mic-button"
      data-voice-phase={phase}
      data-voice-device={device}
      className="group relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent md:h-9 md:w-9"
    >
      <span
        className={cn(
          "flex h-9 w-9 items-center justify-center rounded-full transition-colors duration-150 ease-out",
          listening
            ? "bg-accent-solid text-on-accent motion-safe:animate-[agent-mic-pulse_1.6s_ease-in-out_infinite]"
            : active
              ? "bg-accent/10 text-accent-text"
              : error
                ? "text-danger group-hover:bg-bg-muted"
                : "text-text-muted group-hover:bg-bg-muted group-hover:text-text",
        )}
      >
        {listening ? (
          <Square className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
        ) : busy ? (
          <Loader2
            className="h-4 w-4 animate-spin motion-reduce:animate-none"
            strokeWidth={1.75}
            aria-hidden="true"
          />
        ) : (
          <Mic className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        )}
      </span>
    </button>
  );
}

export type AgentComposerProps = {
  inputRef?: React.RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (event: React.ChangeEvent<HTMLTextAreaElement>) => void;
  onKeyDown: (event: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  onSend: () => void;
  onStopTurn: () => void;
  sending: boolean;
  stopping: boolean;
  inputDisabled?: boolean;
  placeholder?: string;
  status?: React.ReactNode;
  hint?: React.ReactNode;
  mic?: React.ReactNode;
  footnote?: string;
};

export function AgentComposer({
  inputRef,
  value,
  onChange,
  onKeyDown,
  onSend,
  onStopTurn,
  sending,
  stopping,
  inputDisabled = false,
  placeholder = "Ask about your day, or tell me what to add…",
  status,
  hint,
  mic,
  footnote = COMPOSER_FOOTNOTE,
}: AgentComposerProps) {
  const localRef = React.useRef<HTMLTextAreaElement | null>(null);
  const textareaRef = inputRef ?? localRef;

  React.useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    const next = nextComposerTextareaHeight(el.scrollHeight);
    el.style.height = `${next}px`;
    el.style.overflowY = el.scrollHeight > COMPOSER_MAX_HEIGHT ? "auto" : "hidden";
  }, [value, textareaRef]);

  return (
    <div className="mx-auto w-full max-w-[720px]">
      <div
        data-testid="agent-composer"
        className="agent-composer rounded-[16px] border border-border bg-bg transition-[border-color,box-shadow] duration-150 ease-out focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/25"
      >
        {status ? <div className="px-3.5 pt-2.5">{status}</div> : null}
        <textarea
          ref={textareaRef}
          data-testid="agent-input"
          aria-label="Message Ask Planvell"
          value={value}
          onChange={onChange}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          rows={1}
          maxLength={4000}
          disabled={inputDisabled}
          className="block max-h-[160px] min-h-10 w-full resize-none bg-transparent px-3.5 pb-1 pt-3 text-[15px] leading-6 text-text placeholder:text-text-muted focus:outline-none disabled:opacity-60"
        />
        <div className="flex items-center justify-between gap-2 px-2 pb-2 pt-1">
          <div className="flex min-w-0 flex-1 items-center px-0.5">{hint}</div>
          <div className="flex shrink-0 items-center gap-0.5">
            {mic}
            <ComposerSendButton
              value={value}
              sending={sending}
              stopping={stopping}
              onSend={onSend}
              onStop={onStopTurn}
            />
          </div>
        </div>
      </div>
      <p className="mt-2 text-center text-[11px] leading-snug text-text-muted">{footnote}</p>
    </div>
  );
}
