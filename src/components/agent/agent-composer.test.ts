import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  AgentComposer,
  COMPOSER_FOOTNOTE,
  COMPOSER_MAX_HEIGHT,
  ComposerMicButton,
  ComposerSendButton,
  composerSendMode,
  isComposerComposing,
  isComposerSendEnter,
  nextComposerTextareaHeight,
} from "./agent-composer";

const noop = () => undefined;

function renderComposer(props: Partial<React.ComponentProps<typeof AgentComposer>> = {}): string {
  return renderToStaticMarkup(
    React.createElement(AgentComposer, {
      value: "",
      onChange: noop,
      onKeyDown: noop,
      onSend: noop,
      onStopTurn: noop,
      sending: false,
      stopping: false,
      ...props,
    }),
  );
}

describe("composer behaviour helpers", () => {
  it("grows the textarea with content and clamps to six lines", () => {
    expect(nextComposerTextareaHeight(0)).toBe(40);
    expect(nextComposerTextareaHeight(40)).toBe(40);
    expect(nextComposerTextareaHeight(64)).toBe(64);
    expect(nextComposerTextareaHeight(97.6)).toBe(98);
    expect(nextComposerTextareaHeight(600)).toBe(COMPOSER_MAX_HEIGHT);
    expect(COMPOSER_MAX_HEIGHT).toBe(160);
  });

  it("sends on Enter, adds a newline on Shift+Enter and ignores IME composition", () => {
    expect(isComposerSendEnter({ key: "Enter" })).toBe(true);
    expect(isComposerSendEnter({ key: "Enter", shiftKey: true })).toBe(false);
    expect(isComposerSendEnter({ key: "a" })).toBe(false);
    expect(isComposerSendEnter({ key: "Enter", isComposing: true })).toBe(false);
    expect(isComposerSendEnter({ key: "Enter", keyCode: 229 })).toBe(false);
    expect(isComposerComposing({ key: "Enter", isComposing: true })).toBe(true);
    expect(isComposerComposing({ key: "Enter", keyCode: 229 })).toBe(true);
  });

  it("disables send when empty and switches to stop while busy", () => {
    expect(composerSendMode({ value: "", sending: false })).toBe("disabled");
    expect(composerSendMode({ value: "   \n ", sending: false })).toBe("disabled");
    expect(composerSendMode({ value: "Plan my day", sending: false })).toBe("send");
    expect(composerSendMode({ value: "", sending: true })).toBe("stop");
  });
});

describe("AgentComposer component states", () => {
  it("renders one rounded composer with a disabled send button when empty", () => {
    const html = renderComposer();
    expect(html).toContain('data-testid="agent-composer"');
    expect(html).toContain('data-testid="agent-input"');
    expect(html).toContain('aria-label="Send message"');
    expect(html).toContain('data-testid="agent-send-button"');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*aria-label="Send message"/);
    expect(html).toContain(COMPOSER_FOOTNOTE);
  });

  it("enables send with an up-arrow icon when there is text", () => {
    const html = renderComposer({ value: "Add an expense" });
    expect(html).toContain('aria-label="Send message"');
    expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*aria-label="Send message"/);
    expect(html).toContain("lucide-arrow-up");
  });

  it("turns the send button into a stop button while the agent is busy", () => {
    const html = renderComposer({ value: "Add an expense", sending: true });
    expect(html).toContain('data-testid="agent-stop-button"');
    expect(html).toContain('aria-label="Stop response"');
    expect(html).toContain("lucide-square");
    expect(html).not.toContain('data-testid="agent-send-button"');
  });

  it("keeps the mic, status and hint inside the composer container", () => {
    const html = renderComposer({
      status: React.createElement("span", null, "Listening…"),
      hint: React.createElement("span", null, "Voice"),
      mic: React.createElement("button", { "data-testid": "agent-mic-button", type: "button" }, "Mic"),
    });
    const container = html.indexOf('data-testid="agent-composer"');
    const status = html.indexOf("Listening…");
    const hint = html.indexOf("Voice");
    const mic = html.indexOf('data-testid="agent-mic-button"');
    const send = html.indexOf('data-testid="agent-send-button"');
    expect(container).toBeGreaterThan(-1);
    expect(status).toBeGreaterThan(container);
    expect(hint).toBeGreaterThan(container);
    expect(mic).toBeGreaterThan(hint);
    expect(send).toBeGreaterThan(mic);
    expect(html.indexOf(COMPOSER_FOOTNOTE)).toBeGreaterThan(send);
  });
});

describe("Composer controls", () => {
  it("reflects mic idle, listening, busy and pressed states", () => {
    const base = {
      ariaLabel: "Voice input",
      pressed: false,
      listening: false,
      busy: false,
      active: false,
      error: false,
      phase: "idle",
      device: "",
      onClick: noop,
    };
    const idle = renderToStaticMarkup(React.createElement(ComposerMicButton, base));
    expect(idle).toContain('data-testid="agent-mic-button"');
    expect(idle).toContain('aria-pressed="false"');
    expect(idle).toContain("lucide-mic");

    const listening = renderToStaticMarkup(
      React.createElement(ComposerMicButton, {
        ...base,
        ariaLabel: "Stop voice input",
        pressed: true,
        listening: true,
        active: true,
        phase: "listening",
      }),
    );
    expect(listening).toContain('aria-pressed="true"');
    expect(listening).toContain("lucide-square");
    expect(listening).toContain("agent-mic-pulse");

    const busy = renderToStaticMarkup(
      React.createElement(ComposerMicButton, {
        ...base,
        ariaLabel: "Cancel voice input",
        pressed: true,
        busy: true,
        active: true,
        phase: "transcribing",
      }),
    );
    expect(busy).toContain("animate-spin");
  });

  it("renders send disabled with an empty value through the standalone button", () => {
    const html = renderToStaticMarkup(
      React.createElement(ComposerSendButton, {
        value: "",
        sending: false,
        stopping: false,
        onSend: noop,
        onStop: noop,
      }),
    );
    expect(html).toMatch(/<button[^>]*disabled=""/);
    expect(html).toContain('aria-label="Send message"');
  });
});
