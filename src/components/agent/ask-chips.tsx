"use client";

import * as React from "react";
import { Check, Mic } from "lucide-react";
import { cn } from "@/lib/utils";
import type { AgentAskView } from "@/lib/agent-chat-types";

export const ASK_OTHER_LABEL = "Other…";

export type AskChipMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
};

export type AskMessageState = {
  /** True only for the last assistant message when no later user message exists. */
  active: boolean;
  /** The first later user message, used to mark the sent chip after a reload. */
  answerText: string | null;
};

export function askMessageState(
  messages: readonly AskChipMessage[],
  messageId: string,
): AskMessageState {
  const index = messages.findIndex((message) => message.id === messageId);
  if (index < 0) return { active: false, answerText: null };
  let answerText: string | null = null;
  for (let cursor = index + 1; cursor < messages.length; cursor += 1) {
    if (messages[cursor].role === "user") {
      answerText = messages[cursor].content.trim();
      break;
    }
  }
  let lastAssistantIndex = -1;
  for (let cursor = messages.length - 1; cursor >= 0; cursor -= 1) {
    if (messages[cursor].role === "assistant") {
      lastAssistantIndex = cursor;
      break;
    }
  }
  return { active: index === lastAssistantIndex && answerText === null, answerText };
}

export type AskGroupChip = {
  label: string;
  sent: boolean;
};

export type AskGroupView = {
  ask: AgentAskView;
  options: AskGroupChip[];
  otherDisabled: boolean;
};

export function buildAskGroups(
  asks: readonly AgentAskView[],
  answerText: string | null,
): AskGroupView[] {
  const answer = answerText?.trim() ?? "";
  let sentMarked = false;
  return asks.slice(0, 3).map((ask) => {
    const options = (ask.options ?? []).map((label) => {
      const sent = !sentMarked && answer.length > 0 && answer === label.trim();
      if (sent) sentMarked = true;
      return { label, sent };
    });
    return {
      ask,
      options,
      otherDisabled: false,
    };
  });
}

export type RovingKey = "ArrowRight" | "ArrowDown" | "ArrowLeft" | "ArrowUp" | "Home" | "End";

/** Returns the next roving focus index within one chip group, or null for other keys. */
export function nextRovingIndex(
  key: string,
  currentIndex: number,
  count: number,
): number | null {
  if (count <= 0) return null;
  const index = Math.max(0, Math.min(currentIndex, count - 1));
  switch (key) {
    case "ArrowRight":
    case "ArrowDown":
      return (index + 1) % count;
    case "ArrowLeft":
    case "ArrowUp":
      return (index - 1 + count) % count;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}

export function rovingTabIndex(activeIndex: number, itemIndex: number): 0 | -1 {
  return activeIndex === itemIndex ? 0 : -1;
}

export type AskChipHandlers = {
  onSend: (label: string) => void;
  onFocusComposer: () => void;
};

/**
 * The one tap path for a chip: an option sends exactly its label through the
 * normal message send path; Other… only moves focus to the composer.
 */
export function dispatchAskChip(
  kind: "option" | "other",
  label: string,
  handlers: AskChipHandlers,
): void {
  if (kind === "other") {
    handlers.onFocusComposer();
    return;
  }
  handlers.onSend(label);
}

export type AskChipsProps = {
  messageId: string;
  asks: readonly AgentAskView[];
  active: boolean;
  answerText: string | null;
  sending: boolean;
  onSend: (label: string) => void;
  onFocusComposer: () => void;
  voice?: {
    enabled: boolean;
    active: boolean;
    onAnswerByVoice: () => void;
  };
};

export function AskChips({
  messageId,
  asks,
  active,
  answerText,
  sending,
  onSend,
  onFocusComposer,
  voice,
}: AskChipsProps) {
  const groups = React.useMemo(() => buildAskGroups(asks, answerText), [asks, answerText]);
  const [focusIndex, setFocusIndex] = React.useState<Record<number, number>>({});
  const [picked, setPicked] = React.useState<string | null>(null);
  const buttonRefs = React.useRef<Array<Array<HTMLButtonElement | null>>>([]);

  React.useEffect(() => {
    if (!sending) setPicked(null);
  }, [sending]);

  React.useEffect(() => {
    if (!active) setPicked(null);
  }, [active]);

  function focusItem(groupIndex: number, itemIndex: number) {
    setFocusIndex((current) => ({ ...current, [groupIndex]: itemIndex }));
    const target = buttonRefs.current[groupIndex]?.[itemIndex];
    target?.focus();
  }

  function handleGroupKeyDown(
    event: React.KeyboardEvent<HTMLDivElement>,
    groupIndex: number,
    count: number,
  ) {
    const current = focusIndex[groupIndex] ?? 0;
    const next = nextRovingIndex(event.key, current, count);
    if (next === null) return;
    event.preventDefault();
    focusItem(groupIndex, next);
  }

  return (
    <div className="space-y-3" data-testid="ask-chips">
      {groups.map((group, groupIndex) => {
        const questionId = `ask-${messageId}-${groupIndex}`;
        const items: Array<{ kind: "option"; label: string; index: number } | { kind: "other"; label: string; index: number }> = [
          ...group.options.map((option, index) => ({
            kind: "option" as const,
            label: option.label,
            index,
          })),
          ...(group.options.length > 0
            ? [{ kind: "other" as const, label: ASK_OTHER_LABEL, index: group.options.length }]
            : []),
        ];
        if (items.length === 0) {
          return (
            <div
              key={`${messageId}-${groupIndex}`}
              role="group"
              aria-labelledby={questionId}
              data-testid="ask-group"
              className="min-w-0"
            >
              <p id={questionId} className="break-words text-[15px] leading-[1.6] text-text">
                {group.ask.question}
              </p>
            </div>
          );
        }
        const activeIndex = Math.min(focusIndex[groupIndex] ?? 0, items.length - 1);
        const disabled = !active || sending;
        return (
          <div
            key={`${messageId}-${groupIndex}`}
            role="group"
            aria-labelledby={questionId}
            data-testid="ask-group"
            data-active={active ? "true" : "false"}
            className="min-w-0"
          >
            <p
              id={questionId}
              className="break-words text-[15px] leading-[1.6] text-text [overflow-wrap:anywhere]"
            >
              {group.ask.question}
            </p>
            <div
              className="mt-2 flex flex-wrap items-center gap-1.5"
              onKeyDown={(event) => handleGroupKeyDown(event, groupIndex, items.length)}
            >
              {items.map((item) => {
                const option = item.kind === "option" ? group.options[item.index] : null;
                const sent = Boolean(option?.sent);
                const pressedKey = `${messageId}:${groupIndex}:${item.index}`;
                const pressed = sent || picked === pressedKey;
                const itemActiveIndex = rovingTabIndex(activeIndex, item.index);
                return (
                  <button
                    key={`${item.kind}-${item.index}-${item.label}`}
                    ref={(element) => {
                      if (!buttonRefs.current[groupIndex]) {
                        buttonRefs.current[groupIndex] = [];
                      }
                      buttonRefs.current[groupIndex][item.index] = element;
                    }}
                    type="button"
                    disabled={disabled || sent}
                    tabIndex={disabled || sent ? -1 : itemActiveIndex}
                    aria-pressed={pressed}
                    aria-label={item.kind === "option" ? undefined : ASK_OTHER_LABEL}
                    data-testid={
                      item.kind === "option" ? "ask-chip" : "ask-chip-other"
                    }
                    data-state={sent ? "sent" : pressed ? "pressed" : "idle"}
                    onClick={() => {
                      if (item.kind === "option") {
                        setPicked(pressedKey);
                        dispatchAskChip("option", item.label, { onSend, onFocusComposer });
                      } else {
                        dispatchAskChip("other", item.label, { onSend, onFocusComposer });
                      }
                    }}
                    className={cn(
                      "inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-[6px] border px-3 py-1.5 text-start text-[13px] leading-snug transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                      "disabled:cursor-default",
                      sent || pressed
                        ? "border-accent/50 bg-accent/10 font-medium text-accent-text"
                        : active && !sending
                          ? "border-border bg-bg text-text hover:bg-bg-muted"
                          : "border-border bg-bg text-text-muted opacity-70",
                    )}
                  >
                    {sent || pressed ? (
                      <Check
                        className="h-3.5 w-3.5 shrink-0"
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                    ) : null}
                    <span className="min-w-0 break-words [overflow-wrap:anywhere]">
                      {item.label}
                    </span>
                    {sent ? (
                      <span
                        aria-hidden="true"
                        className="shrink-0 text-[11px] font-medium text-accent-text"
                      >
                        Sent
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
      {voice?.enabled && active ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={voice.onAnswerByVoice}
            aria-pressed={voice.active}
            data-testid="ask-voice-answer"
            className={cn(
              "inline-flex min-h-11 items-center gap-1.5 rounded-[6px] px-2.5 text-[12px] font-medium transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:min-h-8",
              voice.active
                ? "bg-accent/10 text-accent-text"
                : "text-text-muted hover:bg-bg-muted hover:text-text",
            )}
          >
            <Mic className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            Answer by voice
          </button>
        </div>
      ) : null}
    </div>
  );
}
