"use client";

import * as React from "react";
import { Bot } from "lucide-react";
import { AgentPanel } from "./agent-panel";
import { OPEN_AGENT_EVENT } from "./agent-panel-events";

const STORAGE_KEY = "planner:agent:conversation";

function createConversationId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `chat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

/** Mounts the floating Ask Lifevels launcher and panel once; opens from it, the palette, quick add or ⌘/Ctrl+J. */
export function AgentLauncher({ pendingCount = 0 }: { pendingCount?: number }) {
  const [open, setOpen] = React.useState(false);
  const [conversationId, setConversationId] = React.useState("");
  const [checkinRequest, setCheckinRequest] = React.useState(false);

  React.useEffect(() => {
    let stored = "";
    try {
      stored = window.localStorage.getItem(STORAGE_KEY) ?? "";
    } catch {
      // storage unavailable
    }
    const id = /^[A-Za-z0-9_-]{1,100}$/.test(stored) ? stored : createConversationId();
    setConversationId(id);
    try {
      window.localStorage.setItem(STORAGE_KEY, id);
    } catch {
      // storage unavailable
    }
  }, []);

  const remember = React.useCallback((id: string) => {
    setConversationId(id);
    try {
      window.localStorage.setItem(STORAGE_KEY, id);
    } catch {
      // storage unavailable
    }
  }, []);

  React.useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get("agent") === "checkin") {
        setCheckinRequest(true);
        setOpen(true);
      }
    } catch {
      // ignore malformed query strings
    }
  }, []);

  React.useEffect(() => {
    const onOpen = () => setOpen(true);
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey) {
        if (event.key.toLowerCase() === "j") {
          event.preventDefault();
          setOpen(true);
        }
      }
    };
    window.addEventListener(OPEN_AGENT_EVENT, onOpen);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener(OPEN_AGENT_EVENT, onOpen);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const pendingBadge = pendingCount > 99 ? "99+" : String(pendingCount);
  const launcherName =
    pendingCount > 0 ? `Ask Lifevels, ${pendingBadge} waiting for you` : "Ask Lifevels";
  const launcherTitle =
    pendingCount > 0
      ? `Ask Lifevels — ${pendingBadge} waiting for you · Cmd/Ctrl J`
      : "Ask Lifevels, Cmd/Ctrl J";

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        data-agent-launcher=""
        aria-label={launcherName}
        title={launcherTitle}
        className="fixed bottom-[calc(80px+env(safe-area-inset-bottom))] left-4 right-auto z-30 flex h-12 w-12 items-center justify-center rounded-full bg-accent-solid text-on-accent transition-colors duration-150 ease-out hover:bg-accent-solid-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent md:bottom-6 md:left-auto md:right-6 md:z-20"
      >
        <Bot className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
        {pendingCount > 0 ? (
          <span
            data-testid="agent-pending-badge"
            aria-hidden="true"
            className="absolute -right-1 -top-1 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full border border-bg bg-bg px-1 text-[11px] font-semibold leading-none tabular-nums text-text"
          >
            {pendingBadge}
          </span>
        ) : null}
      </button>
      {conversationId ? (
        <AgentPanel
          open={open}
          onOpenChange={setOpen}
          conversationId={conversationId}
          onConversationIdChange={remember}
          checkinRequest={checkinRequest}
          onCheckinRequestHandled={() => setCheckinRequest(false)}
        />
      ) : null}
    </>
  );
}
