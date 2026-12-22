"use client";

import * as React from "react";
import Link from "next/link";
import * as Dialog from "@radix-ui/react-dialog";
import { Bot, Check, Loader2, Mic, Send, Square, Trash2, X } from "lucide-react";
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
  approximateMegabytes,
  DEFAULT_VOICE_ENGINE,
  DEFAULT_VOICE_LANGUAGE,
  DEFAULT_VOICE_MODEL,
  VOICE_MODELS,
} from "@/lib/voice/models";
import {
  captureInsertContext,
  insertTranscriptAtContext,
  type InsertContext,
} from "@/lib/voice/text";
import { useVoiceInput } from "@/lib/voice/use-voice-input";
import {
  abortAgentTurn,
  applyAll,
  clearAgentChat,
  getAgentChatState,
  getAgentCheckinPrefill,
  loadAgentConversation,
  sendAgentMessage,
} from "@/server/actions/agent";
import {
  saveVoiceSettingsAction,
  setAgentAutoApplyEnabledAction,
} from "@/app/(lifeos)/settings/agent/actions";
import type { CheckinGap } from "@/lib/agent-checkin";
import { PendingProposals } from "./pending-proposals";
import { ProposalCard } from "./proposal-card";

const SUGGESTIONS = ["Log today's habits", "Add an expense", "What's left today?"] as const;
const LEVEL_BARS = [0.5, 0.85, 1, 0.72, 0.45] as const;
const ON_DEVICE_PRIVACY_NOTE =
  "Voice runs on this device. Your audio is not uploaded; the speech model downloads once.";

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
  const [bulkPending, setBulkPending] = React.useState(false);
  const [clearing, setClearing] = React.useState(false);
  const [fallbackPending, setFallbackPending] = React.useState(false);
  const inputRef = React.useRef<HTMLTextAreaElement | null>(null);
  const scrollRef = React.useRef<HTMLDivElement | null>(null);
  const lastFocusedRef = React.useRef<HTMLElement | null>(null);
  const insertContextRef = React.useRef<InsertContext | null>(null);

  const configured = Boolean(settings?.configured);
  const enabled = settings?.enabled !== false;
  const configuredRef = React.useRef(configured);
  configuredRef.current = configured;
  const enabledRef = React.useRef(enabled);
  enabledRef.current = enabled;
  const sendRef = React.useRef<(text: string) => Promise<void>>(async () => undefined);

  function captureVoiceCursor() {
    const element = inputRef.current;
    const value = element ? element.value : "";
    insertContextRef.current = captureInsertContext(
      value,
      element?.selectionStart ?? value.length,
      element?.selectionEnd ?? value.length,
    );
  }

  const voice = useVoiceInput({
    engine: settings?.voiceEngine ?? DEFAULT_VOICE_ENGINE,
    model: settings?.voiceModel ?? DEFAULT_VOICE_MODEL,
    language: settings?.voiceInputLanguage ?? DEFAULT_VOICE_LANGUAGE,
    browserLanguageOverride: settings?.voiceLanguage ?? "",
    onTranscript: (finalText, interimText) => {
      if (!insertContextRef.current) captureVoiceCursor();
      const combined = `${finalText}${interimText}`;
      if (!combined.trim()) return;
      setInput(insertTranscriptAtContext(insertContextRef.current, combined));
    },
    onEnd: (finalText) => {
      const context = insertContextRef.current;
      insertContextRef.current = null;
      if (!finalText.trim()) return;
      const next = insertTranscriptAtContext(context, finalText);
      setInput(next);
      if (settings?.voiceAutoSend && configuredRef.current && enabledRef.current && next.trim()) {
        void sendRef.current(next);
      }
    },
  });

  const cancelVoiceRef = React.useRef(voice.cancel);
  cancelVoiceRef.current = voice.cancel;
  const voicePhase = voice.state.phase;
  const voiceActive =
    voicePhase === "consent" ||
    voicePhase === "loading" ||
    voicePhase === "requesting" ||
    voicePhase === "listening" ||
    voicePhase === "transcribing";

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

  React.useEffect(() => {
    if (!open) {
      cancelVoiceRef.current();
      insertContextRef.current = null;
    }
  }, [open]);

  React.useEffect(() => {
    if (!open || !voiceActive) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      cancelVoiceRef.current();
    };
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  }, [open, voiceActive]);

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
    if (!text || sending || !conversationId || !configuredRef.current || !enabledRef.current) return;
    if (voiceActive) voice.cancel();
    insertContextRef.current = null;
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
  sendRef.current = send;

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
    if (voiceActive) voice.cancel();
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
    if (voicePhase === "idle" || voicePhase === "error") captureVoiceCursor();
    voice.press();
  }

  async function switchToBrowserSpeech() {
    if (fallbackPending) return;
    setFallbackPending(true);
    const current = settings;
    if (current) {
      const result = await saveVoiceSettingsAction({
        engine: "browser",
        model: current.voiceModel,
        language: current.voiceInputLanguage,
        autoSend: current.voiceAutoSend,
      });
      if (result.ok) setSettings({ ...current, voiceEngine: "browser" });
    }
    setFallbackPending(false);
    captureVoiceCursor();
    voice.startBrowser();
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

  const voiceEngine = settings?.voiceEngine ?? DEFAULT_VOICE_ENGINE;
  const voiceModel = settings?.voiceModel ?? DEFAULT_VOICE_MODEL;
  const voiceModelDefinition = VOICE_MODELS[voiceModel];
  const consentVisible =
    voicePhase === "consent" || (voicePhase === "loading" && voice.state.consent);
  const consentLoading = voicePhase === "loading" && voice.state.consent;
  const consentPercent = Math.round(voice.state.progress?.percent ?? 0);
  const micActive = voiceActive;
  const micListening = voicePhase === "listening";
  const micBusy =
    voicePhase === "loading" ||
    voicePhase === "requesting" ||
    voicePhase === "transcribing";
  const showStatus = !consentVisible && voicePhase !== "error";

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
                {consentVisible ? (
                  <div
                    data-testid="voice-consent-card"
                    className="mb-3 rounded-lg border border-border bg-bg-subtle p-3"
                  >
                    <p className="text-[13px] font-medium text-text">
                      Download the speech model once (about{" "}
                      {approximateMegabytes(voiceModelDefinition.downloadBytes)} MB)?
                    </p>
                    <p className="mt-1 text-[12px] leading-relaxed text-text-muted">
                      It runs on your device; your audio is not uploaded.
                    </p>
                    {voice.state.partialFiles > 0 && !consentLoading ? (
                      <p className="mt-1 text-[12px] leading-relaxed text-text-muted">
                        Some files are already saved on this device; the download continues where it
                        left off.
                      </p>
                    ) : null}
                    {voice.capabilities.saveData && !consentLoading ? (
                      <p className="mt-1 text-[12px] leading-relaxed text-text-muted">
                        You&apos;re on a metered connection. It uses about{" "}
                        {approximateMegabytes(voiceModelDefinition.downloadBytes)} MB and only
                        downloads when you tap Download.
                      </p>
                    ) : null}
                    {consentLoading ? (
                      <div className="mt-3 space-y-1.5">
                        <div
                          role="progressbar"
                          aria-label="Downloading voice model"
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={consentPercent}
                          data-testid="voice-progress"
                          className="h-2 w-full overflow-hidden rounded-full bg-bg-muted"
                        >
                          <div
                            className="h-full rounded-full bg-accent transition-[width] duration-150 ease-out"
                            style={{ width: `${Math.max(2, consentPercent)}%` }}
                          />
                        </div>
                        <p role="status" aria-live="polite" className="text-[12px] text-text-muted">
                          {consentPercent >= 100
                            ? "Finishing download…"
                            : `Downloading voice model… ${consentPercent}%`}
                        </p>
                        <button
                          type="button"
                          onClick={() => voice.declineConsent()}
                          className="mt-1 inline-flex min-h-11 items-center rounded-md border border-border px-3 text-[12px] text-text hover:bg-bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:min-h-8"
                        >
                          Cancel download
                        </button>
                      </div>
                    ) : (
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button type="button" size="sm" onClick={() => voice.acceptConsent()}>
                          Download
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => voice.declineConsent()}
                        >
                          Not now
                        </Button>
                      </div>
                    )}
                  </div>
                ) : null}

                {voicePhase === "error" && voice.state.errorMessage ? (
                  <div
                    role="alert"
                    data-testid="voice-error"
                    className="mb-2 rounded-md border border-danger/30 bg-bg-subtle p-3"
                  >
                    <p className="text-[12px] leading-relaxed text-danger">
                      {voice.state.errorMessage}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {voice.state.errorStage === "load" ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => voice.retryLoad()}
                        >
                          Try again
                        </Button>
                      ) : null}
                      {voiceEngine === "on-device" && voice.browserSupported ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => void switchToBrowserSpeech()}
                          disabled={fallbackPending}
                        >
                          {fallbackPending ? "Switching…" : "Use browser speech service"}
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                {showStatus && voicePhase === "loading" ? (
                  <p
                    role="status"
                    aria-live="polite"
                    data-testid="voice-loading"
                    className="mb-2 flex items-center gap-2 text-[12px] font-medium text-text-muted"
                  >
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    Loading voice model…
                  </p>
                ) : null}
                {showStatus && voicePhase === "requesting" ? (
                  <p
                    role="status"
                    aria-live="polite"
                    data-testid="voice-requesting"
                    className="mb-2 flex items-center gap-2 text-[12px] font-medium text-text-muted"
                  >
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    Waiting for microphone permission…
                  </p>
                ) : null}
                {showStatus && voicePhase === "listening" ? (
                  <div className="mb-2 flex flex-wrap items-center gap-2 text-[12px]">
                    <p
                      role="status"
                      aria-live="polite"
                      className="flex items-center gap-2 font-medium text-accent-text"
                    >
                      <span className="relative flex h-2 w-2" aria-hidden="true">
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent opacity-60" />
                        <span className="relative inline-flex h-2 w-2 rounded-full bg-accent" />
                      </span>
                      Listening…
                    </p>
                    {voiceEngine === "on-device" ? (
                      <span
                        aria-hidden="true"
                        data-testid="voice-level-meter"
                        className="flex h-4 items-end gap-0.5"
                      >
                        {LEVEL_BARS.map((weight, index) => (
                          <span
                            key={index}
                            className="w-1 rounded-sm bg-accent transition-[height] duration-75 ease-out"
                            style={{
                              height: `${Math.round(3 + Math.max(0, Math.min(1, voice.level)) * 13 * weight)}px`,
                            }}
                          />
                        ))}
                      </span>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => voice.press()}
                      className="ms-auto inline-flex min-h-11 items-center gap-1 rounded-md border border-border px-3 text-[12px] text-text hover:bg-bg-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:min-h-8"
                    >
                      <Square className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
                      Stop
                    </button>
                  </div>
                ) : null}
                {showStatus && voicePhase === "transcribing" ? (
                  <p
                    role="status"
                    aria-live="polite"
                    data-testid="voice-transcribing"
                    className="mb-2 flex items-center gap-2 text-[12px] font-medium text-text-muted"
                  >
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    Transcribing…{voice.state.slow ? " Slower on this device." : ""}
                  </p>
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
                  {voice.available ? (
                    <button
                      type="button"
                      onClick={toggleMic}
                      aria-label={
                        micListening
                          ? "Stop voice input"
                          : micActive
                            ? "Cancel voice input"
                            : "Voice input"
                      }
                      aria-pressed={micActive}
                      data-testid="agent-mic-button"
                      data-voice-phase={voicePhase}
                      data-voice-device={voice.state.device ?? ""}
                      className={cn(
                        "relative flex h-11 w-11 shrink-0 items-center justify-center rounded-md border text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                        micActive
                          ? "border-accent bg-accent/10 text-accent-text ring-2 ring-accent/30"
                          : "border-border",
                      )}
                    >
                      {micListening ? (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 rounded-md ring-2 ring-accent/40 motion-safe:animate-ping"
                        />
                      ) : null}
                      {micListening ? (
                        <Square className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                      ) : micBusy ? (
                        <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} aria-hidden="true" />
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
                {voice.available && voiceEngine !== "off" ? (
                  <p className="mt-2 text-[11px] leading-snug text-text-muted">
                    {voiceEngine === "browser" ? AGENT_VOICE_PRIVACY_NOTE : ON_DEVICE_PRIVACY_NOTE}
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
