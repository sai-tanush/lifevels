import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AgentHeader } from "./agent-header";

const noop = () => undefined;

function renderHeader(props: Partial<React.ComponentProps<typeof AgentHeader>> = {}): string {
  return renderToStaticMarkup(
    React.createElement(AgentHeader, {
      paused: false,
      hasSettings: true,
      pauseChecked: false,
      pauseDisabled: false,
      onTogglePause: noop,
      canClear: true,
      clearing: false,
      onClear: noop,
      onOpenSettings: noop,
      onClose: noop,
      ...props,
    }),
  );
}

describe("AgentHeader", () => {
  it("shows the brand mark, title, overflow menu trigger and close button only", () => {
    const html = renderHeader();
    expect(html).toContain("Ask Planvell");
    expect(html).toContain('aria-label="Chat options"');
    expect(html).toContain('aria-label="Close assistant"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain("Auto-apply on");
    expect(html).not.toContain("agent-options-menu");
    expect(html).not.toContain("New chat");
    expect(html).not.toContain("Pause agent");
  });

  it("shows the auto-apply status only when auto-apply is on", () => {
    expect(renderHeader({ paused: false })).toContain(">Auto-apply on</p>");
    expect(renderHeader({ paused: true })).not.toContain("Auto-apply on");
  });

  it("renders the menu with the Pause switch, New chat and Agent settings when open", () => {
    const html = renderHeader({ menuOpen: true, paused: true, pauseChecked: true });
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('data-testid="agent-options-menu"');
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-label="Chat options"');
    expect(html).toContain("Pause agent");
    expect(html).toContain('role="switch"');
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain('aria-label="Pause agent"');
    expect(html).toContain('aria-describedby="agent-pause-description"');
    expect(html).toContain('title="Pause: ask before every change"');
    expect(html).toContain("Pause: ask before every change");
    expect(html).toContain("New chat");
    expect(html).toContain('href="/settings/agent"');
    expect(html).toContain("Agent settings");
  });

  it("disables New chat when there is nothing to clear", () => {
    const html = renderHeader({ menuOpen: true, canClear: false });
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>New chat<\/button>/);
  });
});
