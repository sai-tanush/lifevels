"use client";

import * as React from "react";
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

/** Mounts the Ask Planvell panel once and opens it from the top bar, palette, quick add or ⌘/Ctrl+J. */
export function AgentLauncher() {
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

  if (!conversationId) return null;
  return (
    <AgentPanel
      open={open}
      onOpenChange={setOpen}
      conversationId={conversationId}
      onConversationIdChange={remember}
      checkinRequest={checkinRequest}
      onCheckinRequestHandled={() => setCheckinRequest(false)}
    />
  );
}
