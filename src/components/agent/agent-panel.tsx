"use client";

import * as React from "react";
import Link from "next/link";
import * as Dialog from "@radix-ui/react-dialog";
import { Bot, Check, Mic, Send, Square, Trash2, X } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type {
  AgentChatMessageView,
  AgentChatSettingsView,
  AgentConversationSnapshot,
  AgentProposalView,
} from "@/lib/agent-chat-types";
import { AGENT_VOICE_PRIVACY_NOTE } from "@/lib/agent-models";
import {
  abortAgentTurn,
  applyAll,
  clearAgentChat,
  getAgentChatState,
  getAgentCheckinPrefill,
  loadAgentConversation,
  sendAgentMessage,
} from "@/server/actions/agent";
import { setAgentAutoApplyEnabledAction } from "@/app/(lifeos)/settings/agent/actions";
import type { CheckinGap } from "@/lib/agent-checkin";
import { PendingProposals } from "./pending-proposals";
import { ProposalCard } from "./proposal-card";
import { useSpeechRecognition } from "./use-speech-recognition";

const SUGGESTIONS = ["Log today's habits", "Add an expense", "What's left today?"] as const;

function newConversationId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `chat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

function useIsMobile(): boolean {
  const [isMobile, setIsMobile] = React.useState(false);
  React.useEffect(() => {
    const query = window.matchMedia("(max-width: 767px)");
    const update = () => setIsMobile(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return isMobile;
}

function useVisualViewport(): { height: number | null; top: number } {
  const [box, setBox] = React.useState<{ height: number | null; top: number }>({
    height: null,
    top: 0,
  });
  React.useEffect(() => {
    const vv = window.visualViewport;
    const update = () => {
      if (vv) setBox({ height: Math.round(vv.height), top: Math.round(vv.offsetTop) });
      else setBox({ height: window.innerHeight, top: 0 });
    };
    update();
    vv?.addEventListener("resize", update);
    vv?.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    return () => {
      vv?.removeEventListener("resize", update);
      vv?.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);
  return box;
}

export function AgentPanel({
  open,
  onOpenChange,
  conversationId,
  onConversationIdChange,
  checkinRequest = false,
  onCheckinRequestHandled,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  conversationId: string;
  onConversationIdChange: (id: string) => void;
  checkinRequest?: boolean;
  onCheckinRequestHandled?: () => void;
}) {
  const isMobile = useIsMobile();
  const viewport = useVisualViewport();
  const [loading, setLoading] = React.useState(true);
  const [settings, setSettings] = React.useState<AgentChatSettingsView | null>(null);
  const [conversation, setConversation] = React.useState<AgentConversationSnapshot | null>(null);
  const [pendingProposals, setPendingProposals] = React.useState<AgentProposalView[]>([]);
  const [suggestedProposals, setSuggestedProposals] = React.useState<AgentProposalView[]>([]);
  const [checkinChips, setCheckinChips] = React.useState<CheckinGap[]>([]);
  const [pausePending, setPausePending] = React.useState(false);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [reloadTick, setReloadTick] = React.useState(0);
  const [input, setInput] = React.useState("");
  const [sending, setSending] = React.useState(false);
  const [stopping, setStopping] = React.useState(false);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [voiceError, setVoiceError] = React.useState<string | null>(null);
  const [bulkPending, setBulkPending] = React.useState(false);
  const [clearing, setClearing] = React.useState(false);
  const inputRef = React.useRef<HTMLTextAreaElement | null>(null);
  const scrollRef = React.useRef<HTMLDivElement | null>(null);
  const lastFocusedRef = React.useRef<HTMLElement | null>(null);
  const basePrefixRef = React.useRef("");

  const speech = useSpeechRecognition({
    onTranscript: (finalText, interimText) => {
      setInput(`${basePrefixRef.current}${finalText}${interimText}`);
    },
    onError: (message) => setVoiceError(message || null),
    onEnd: () => undefined,
  });

  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    getAgentChatState(conversationId)
      .then((result) => {
        if (cancelled) return;
        if (!result.ok) {
          setLoadError(result.error);
          return;
        }
        setSettings(result.settings);
        setConversation(result.conversation);
        setPendingProposals(result.pendingProposals);
        setSuggestedProposals(result.suggestedProposals ?? []);
      })
      .catch(() => {
        if (!cancelled) setLoadError("Could not load the assistant. Try again.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, conversationId, reloadTick]);

  React.useEffect(() => {
    if (!open || !checkinRequest) return;
    let cancelled = false;
    getAgentCheckinPrefill()
      .then((result) => {
        if (cancelled) return;
        if (result.ok) {
          setInput(result.prefill);
          setCheckinChips(result.chips);
        }
        onCheckinRequestHandled?.();
      })
      .catch(() => onCheckinRequestHandled?.());
    return () => {
      cancelled = true;
    };
  }, [open, checkinRequest, onCheckinRequestHandled]);

  async function togglePause() {
    if (!settings || pausePending) return;
    const nextEnabled = !settings.autoApplyEnabled;
    setPausePending(true);
    setActionError(null);
    const result = await setAgentAutoApplyEnabledAction(nextEnabled);
    setPausePending(false);
    if (!result.ok) {
      setActionError(result.error);
      return;
    }
    setSettings((current) => (current ? { ...current, autoApplyEnabled: nextEnabled } : current));
  }

  React.useEffect(() => {
    if (!open) return;
    const end = scrollRef.current;
    if (end) end.scrollTop = end.scrollHeight;
  }, [open, conversation?.messages.length, sending]);

  React.useEffect(() => {
    if (!open || loading) return;
    const input = inputRef.current;
    if (!input) return;
    input.focus({ preventScroll: true });
  }, [open, loading]);

  const stopSpeech = speech.stop;
  React.useEffect(() => {
    if (!open) {
      stopSpeech();
      setVoiceError(null);
    }
  }, [open, stopSpeech]);

  const messages = conversation?.messages ?? [];
  const proposals = React.useMemo(() => conversation?.proposals ?? [], [conversation]);
  const proposalsById = React.useMemo(
    () => new Map(proposals.map((proposal) => [proposal.id, proposal])),
    [proposals],
  );
  const proposed = proposals.filter((proposal) => proposal.status === "proposed");
  const panelPending = React.useMemo(
    () =>
      pendingProposals.filter(
        (proposal) => proposal.status === "proposed" && !proposalsById.has(proposal.id),
      ),
    [pendingProposals, proposalsById],
  );
  const configured = Boolean(settings?.configured);
  const enabled = settings?.enabled !== false;

  function updateProposal(action: AgentConversationSnapshot["proposals"][number]) {
    setConversation((current) => {
      if (!current) return current;
      const exists = current.proposals.some((proposal) => proposal.id === action.id);
      return {
        ...current,
        proposals: exists
          ? current.proposals.map((proposal) => (proposal.id === action.id ? action : proposal))
          : [...current.proposals, action],
      };
    });
  }

  async function send(textOverride?: string) {
    const text = (textOverride ?? input).trim();
    if (!text || sending || !conversationId || !configured || !enabled) return;
    if (speech.listening) speech.stop();
    setSending(true);
    setStopping(false);
    setActionError(null);
    setInput("");
    const result = await sendAgentMessage({ conversationId, text });
    if (result.ok) {
      setConversation(result.conversation);
    } else {
      if (result.conversation) setConversation(result.conversation);
      setActionError(result.error);
    }
    setSending(false);
    setStopping(false);
    inputRef.current?.focus();
  }

  async function stopTurn() {
    if (!sending || stopping) return;
    setStopping(true);
    const result = await abortAgentTurn(conversationId);
    if (!result.ok) {
      setActionError(result.error);
      setStopping(false);
    }
  }

  function handleOpenChange(next: boolean) {
    if (!next && sending) void abortAgentTurn(conversationId);
    onOpenChange(next);
  }

  async function confirmAll() {
    if (proposed.length < 2 || bulkPending) return;
    setBulkPending(true);
    setActionError(null);
    const result = await applyAll(proposed.map((proposal) => proposal.id));
    if (!result.ok) {
      setActionError(result.error);
    } else {
      if (result.errors.length > 0) {
        setActionError(result.errors.map((entry) => entry.error).join(" "));
      }
      const reloaded = await loadAgentConversation(conversationId);
      if (reloaded.ok) setConversation(reloaded.conversation);
    }
    setBulkPending(false);
  }

  async function clearChat() {
    if (clearing) return;
    setClearing(true);
    setActionError(null);
    await clearAgentChat(conversationId);
    const next = newConversationId();
    onConversationIdChange(next);
    setConversation({ conversationId: next, messages: [], proposals: [] });
    setInput("");
    setClearing(false);
  }

  function toggleMic() {
    setVoiceError(null);
    if (speech.listening) {
      speech.stop();
      return;
    }
    const current = input;
    basePrefixRef.current = current.trim().length > 0 ? `${current.replace(/\s*$/, "")} ` : "";
    speech.start(settings?.voiceLanguage);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      if (event.nativeEvent.isComposing || event.keyCode === 229) return;
      event.preventDefault();
      void send();
    }
  }

  function renderMessage(message: AgentChatMessageView) {
    const linked = message.proposalIds
      .map((id) => proposalsById.get(id))
      .filter((proposal): proposal is NonNullable<typeof proposal> => Boolean(proposal));
    if (message.role === "user") {
      return (
        <div key={message.id} className="flex justify-end">
          <p className="ms-auto max-w-[85%] whitespace-pre-wrap break-words rounded-lg bg-bg-muted px-3 py-2 text-[13px] leading-relaxed text-text [overflow-wrap:anywhere]">
            {message.content}
          </p>
        </div>
      );
    }
    return (
      <div key={message.id} className="space-y-2">
        <p className="max-w-[95%] whitespace-pre-wrap break-words text-[13px] leading-relaxed text-text [overflow-wrap:anywhere]">
          {message.content}
        </p>
        {linked.length > 0 ? (
          <div className="space-y-2">
            {linked.map((proposal) => (
              <ProposalCard key={proposal.id} proposal={proposal} onUpdated={updateProposal} />
            ))}
          </div>
        ) : null}
      </div>
    );
  }

  const panelStyle: React.CSSProperties | undefined = isMobile
    ? {
        height: viewport.height ? `${viewport.height}px` : "100dvh",
        top: viewport.top,
        left: 0,
        right: 0,
        bottom: "auto",
      }
    : undefined;

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay-panel fixed inset-0 z-50 bg-overlay" />
        <Dialog.Content
          data-testid="agent-panel"
          style={panelStyle}
          onOpenAutoFocus={() => {
            const active = document.activeElement;
            lastFocusedRef.current =
              active instanceof HTMLElement && active !== document.body
                ? active
                : document.querySelector<HTMLElement>("[data-agent-launcher]");
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const target = lastFocusedRef.current;
            if (target && document.contains(target)) target.focus();
            else document.querySelector<HTMLElement>("[data-agent-launcher]")?.focus();
          }}
          className={cn(
            "fixed z-50 flex flex-col overflow-hidden border-border bg-bg text-text shadow-[var(--shadow-dialog)] outline-none",
            "max-md:border-t",
            "md:inset-y-0 md:end-0 md:start-auto md:w-[420px] md:max-w-[92vw] md:border-s",
          )}
        >
          <Dialog.Title className="sr-only">Ask Planvell</Dialog.Title>
          <Dialog.Description className="sr-only">
            Chat with the Planvell in-app assistant. Proposed changes wait for your confirmation.
          </Dialog.Description>

          <div className="flex shrink-0 items-center gap-2 border-b border-border px-4 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))] md:pt-3">
            <Bot
              className="h-4 w-4 shrink-0 text-text-muted"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-semibold leading-none text-text">Ask Planvell</p>
            </div>
            {settings ? (
              <div className="flex items-center gap-1">
                <span className="text-[11px] text-text-muted">Pause</span>
                <Switch
                  checked={!settings.autoApplyEnabled}
                  onCheckedChange={() => void togglePause()}
                  ariaLabel="Pause agent"
                  ariaDescribedBy="agent-pause-description"
                  title="Pause: ask before every change"
                  disabled={pausePending}
                />
                <span id="agent-pause-description" className="sr-only">
                  Pause: ask before every change
                </span>
              </div>
            ) : null}
            <button
              type="button"
              onClick={clearChat}
              disabled={clearing || sending || messages.length === 0}
              aria-label="Clear chat"
              title="Clear chat"
              className="flex h-11 w-11 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-40 lg:h-8 lg:w-8"
            >
              <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close assistant"
                className="flex h-11 w-11 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:h-8 lg:w-8"
              >
                <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4" ref={scrollRef}>
            {loading ? (
              <div className="space-y-3" role="status" aria-label="Loading assistant">
                <Skeleton className="h-9 w-2/3" />
                <Skeleton className="ms-auto h-9 w-1/2" />
                <Skeleton className="h-20 w-4/5" />
              </div>
            ) : loadError ? (
              <div className="max-w-[420px] rounded-lg border border-border bg-bg-subtle p-4">
                <p role="alert" className="text-[13px] leading-relaxed text-danger">
                  {loadError}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-3"
                  onClick={() => setReloadTick((value) => value + 1)}
                >
                  Try again
                </Button>
              </div>
            ) : (
              <div className="space-y-4">
                {suggestedProposals.length > 0 ? (
                  <div className="space-y-2" data-testid="panel-suggested">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-text-muted">
                      Suggested from your alerts
                    </p>
                    <PendingProposals proposals={suggestedProposals} />
                  </div>
                ) : null}
                {panelPending.length > 0 ? (
                  <div className="space-y-2" data-testid="panel-pending">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-text-muted">
                      Waiting for you
                    </p>
                    <PendingProposals proposals={panelPending} />
                  </div>
                ) : null}
                {!enabled ? (
                  <div className="max-w-[420px] rounded-lg border border-border bg-bg-subtle p-4">
                    <p className="text-[14px] font-semibold text-text">Ask Planvell is off</p>
                    <p className="mt-1 text-[13px] leading-relaxed text-text-muted">
                      Turn it back on in Settings → Agent access to chat with your planner.
                    </p>
                    <Button asChild size="sm" className="mt-3">
                      <Link href="/settings/agent" onClick={() => onOpenChange(false)}>
                        Open settings
                      </Link>
                    </Button>
                  </div>
                ) : !configured ? (
                  <div
                    data-testid="agent-setup-card"
                    className="max-w-[420px] rounded-lg border border-border bg-bg-subtle p-4"
                  >
                    <p className="text-[14px] font-semibold text-text">Set up a model</p>
                    <p className="mt-1 text-[13px] leading-relaxed text-text-muted">
                      Ask Planvell needs a provider, model and API key before it can chat. Add them
                      in Settings → Agent access.
                    </p>
                    <Button asChild size="sm" className="mt-3">
                      <Link href="/settings/agent" onClick={() => onOpenChange(false)}>
                        Open model settings
                      </Link>
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {messages.length === 0 && !sending ? (
                      <div className="space-y-3 pt-2">
                        <p className="text-[14px] font-semibold text-text">What can I do?</p>
                        <p className="max-w-[340px] text-[13px] leading-relaxed text-text-muted">
                          Ask about your day, or tell me what to add. Anything I change waits for
                          your confirmation first.
                        </p>
                        <div className="flex flex-wrap gap-2" data-testid="agent-suggestions">
                          {SUGGESTIONS.map((suggestion) => (
                            <button
                              key={suggestion}
                              type="button"
                              onClick={() => void send(suggestion)}
                              className="min-h-11 rounded-md border border-border px-3 text-[12px] text-text transition-colors duration-150 ease-out hover:bg-bg-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:min-h-8"
                            >
                              {suggestion}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div role="log" aria-label="Conversation" className="space-y-4">
                        {messages.map(renderMessage)}
                        {sending ? (
                          <div
                            role="status"
                            className="flex items-center gap-2 text-[12px] text-text-muted"
                          >
                            <span className="inline-flex gap-1" aria-hidden="true">
                              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-text-muted" />
                              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-text-muted [animation-delay:150ms]" />
                              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-text-muted [animation-delay:300ms]" />
                            </span>
                            Thinking…
                            <button
                              type="button"
                              onClick={() => void stopTurn()}
                              disabled={stopping}
                              aria-label="Stop response"
                              data-testid="agent-stop-button"
                              className="ms-auto inline-flex min-h-11 items-center gap-1 rounded-md border border-border px-3 text-[12px] text-text transition-colors duration-150 ease-out hover:bg-bg-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-60 lg:min-h-8"
                            >
                              <Square className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
                              {stopping ? "Stopping…" : "Stop"}
                            </button>
                          </div>
                        ) : null}
                      </div>
                    )}
                    {actionError ? (
                      <p role="alert" className="text-[13px] leading-relaxed text-danger">
                        {actionError}
                      </p>
                    ) : null}
                  </div>
                )}
              </div>
            )}
          </div>

          {configured && enabled ? (
            <>
              {proposed.length > 1 ? (
                <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border bg-bg-subtle px-4 py-2">
                  <span className="text-[12px] text-text-muted">
                    {proposed.length} changes waiting
                  </span>
                  <Button type="button" size="sm" onClick={confirmAll} disabled={bulkPending}>
                    <Check className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    {bulkPending ? "Applying…" : "Confirm all"}
                  </Button>
                </div>
              ) : null}
              <div className="shrink-0 border-t border-border px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3">
                {speech.listening ? (
                  <div className="mb-2 flex flex-wrap items-center gap-2 text-[12px]">
                    <p
                      role="status"
                      className="flex items-center gap-2 font-medium text-accent-text"
                    >
                      <span className="relative flex h-2 w-2" aria-hidden="true">
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent opacity-60" />
                        <span className="relative inline-flex h-2 w-2 rounded-full bg-accent" />
                      </span>
                      Listening…
                    </p>
                    <button
                      type="button"
                      onClick={() => speech.stop()}
                      className="ms-auto inline-flex min-h-11 items-center gap-1 rounded-md border border-border px-3 text-[12px] text-text hover:bg-bg-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:min-h-8"
                    >
                      <Square className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
                      Stop
                    </button>
                  </div>
                ) : null}
                {checkinChips.length > 0 ? (
                  <div className="mb-2 flex flex-wrap gap-1.5" data-testid="checkin-chips">
                    {checkinChips.map((chip) => (
                      <button
                        key={chip.kind}
                        type="button"
                        onClick={() =>
                          setInput((current) =>
                            current.trim().length > 0
                              ? `${current.replace(/\s+$/, "")}\n- ${chip.label}`
                              : `- ${chip.label}`,
                          )
                        }
                        className="inline-flex min-h-11 max-w-full items-center break-words rounded-full border border-border bg-bg-subtle px-3 text-start text-[12px] text-text transition-colors duration-150 ease-out hover:bg-bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:min-h-8"
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>
                ) : null}
                <div className="flex items-end gap-2">
                  {speech.supported ? (
                    <button
                      type="button"
                      onClick={toggleMic}
                      aria-label={speech.listening ? "Stop voice input" : "Voice input"}
                      aria-pressed={speech.listening}
                      data-testid="agent-mic-button"
                      className={cn(
                        "flex h-11 w-11 shrink-0 items-center justify-center rounded-md border text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                        speech.listening
                          ? "border-accent bg-accent/10 text-accent-text ring-2 ring-accent/30"
                          : "border-border",
                      )}
                    >
                      {speech.listening ? (
                        <Square className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                      ) : (
                        <Mic className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      )}
                    </button>
                  ) : null}
                  <textarea
                    ref={inputRef}
                    data-testid="agent-input"
                    aria-label="Message Ask Planvell"
                    value={input}
                    onChange={(event) => setInput(event.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="Ask about your day, or tell me what to add…"
                    rows={2}
                    maxLength={4000}
                    disabled={sending}
                    className="max-h-32 min-h-[44px] flex-1 resize-none rounded-md border border-border bg-bg px-3 py-2 text-[14px] leading-relaxed text-text placeholder:text-text-muted focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20 disabled:opacity-60 md:text-[13px]"
                  />
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => void send()}
                    disabled={sending || !input.trim()}
                    aria-label="Send message"
                    className="h-11 shrink-0 px-3"
                  >
                    <Send className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    <span className="hidden sm:inline">{sending ? "Sending…" : "Send"}</span>
                  </Button>
                </div>
                {voiceError ? (
                  <p role="alert" className="mt-2 text-[12px] leading-relaxed text-danger">
                    {voiceError}
                  </p>
                ) : null}
                {speech.supported ? (
                  <p className="mt-2 text-[11px] leading-snug text-text-muted">
                    {AGENT_VOICE_PRIVACY_NOTE}
                  </p>
                ) : null}
              </div>
            </>
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
