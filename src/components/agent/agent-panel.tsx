"use client";

import * as React from "react";
import Link from "next/link";
import * as Dialog from "@radix-ui/react-dialog";
import {
  ArrowDown,
  CalendarDays,
  Check,
  Loader2,
  ListChecks,
  Square,
  Sun,
  Wallet,
  type LucideIcon,
} from "lucide-react";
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
import { AgentComposer, ComposerMicButton, isComposerSendEnter } from "./agent-composer";
import { AgentHeader } from "./agent-header";
import { AgentMark } from "./agent-mark";
import { AskChips, askMessageState } from "./ask-chips";
import { PendingProposals } from "./pending-proposals";
import {
  ProposalCard,
  proposalSnapshot,
  proposalsUpdatedSince,
  type ProposalSnapshot,
} from "./proposal-card";

const SUGGESTIONS: ReadonlyArray<{ label: string; icon: LucideIcon }> = [
  { label: "Log today's habits", icon: ListChecks },
  { label: "Add an expense", icon: Wallet },
  { label: "What's left today?", icon: Sun },
  { label: "Plan my day", icon: CalendarDays },
];
const LEVEL_BARS = [0.5, 0.85, 1, 0.72, 0.45] as const;
const UPDATED_MARK_MS = 4000;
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

function EmptyState({ onSend }: { onSend: (text: string) => void }) {
  return (
    <div className="mx-auto my-auto flex w-full max-w-[420px] flex-col items-center px-1 text-center">
      <AgentMark size="md" />
      <h2 className="mt-3 text-[16px] font-semibold leading-snug text-text">How can I help?</h2>
      <p className="mt-1 text-[13px] leading-relaxed text-text-muted">
        Ask about your day or tell me what to add. I&apos;ll draft it and you confirm.
      </p>
      <div data-testid="agent-suggestions" className="mt-5 flex w-full flex-col gap-2">
        {SUGGESTIONS.map(({ label, icon: Icon }) => (
          <button
            key={label}
            type="button"
            onClick={() => onSend(label)}
            className="flex min-h-11 w-full items-center gap-2.5 rounded-xl border border-border bg-bg px-3 text-start text-[13px] text-text transition-colors duration-150 ease-out hover:bg-bg-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <Icon
              className="h-4 w-4 shrink-0 text-text-muted"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span className="min-w-0 break-words">{label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function ThinkingIndicator() {
  return (
    <div className="flex flex-col items-start gap-1.5 md:flex-row md:gap-3">
      <AgentMark size="xs" className="mt-0.5" />
      <div role="status" className="flex items-center gap-2 text-[13px] text-text-muted">
        <span className="inline-flex gap-1" aria-hidden="true">
          <span className="h-1.5 w-1.5 rounded-full bg-text-muted motion-safe:animate-pulse" />
          <span
            className="h-1.5 w-1.5 rounded-full bg-text-muted motion-safe:animate-pulse"
            style={{ animationDelay: "150ms" }}
          />
          <span
            className="h-1.5 w-1.5 rounded-full bg-text-muted motion-safe:animate-pulse"
            style={{ animationDelay: "300ms" }}
          />
        </span>
        Thinking…
      </div>
    </div>
  );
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
  const [nearBottom, setNearBottom] = React.useState(true);
  const [updatedProposalIds, setUpdatedProposalIds] = React.useState<Set<string>>(new Set());
  const proposalSnapshotsRef = React.useRef<Map<string, ProposalSnapshot>>(new Map());
  const conversationRef = React.useRef<string | null>(null);
  const updatedTimersRef = React.useRef<Map<string, number>>(new Map());
  const inputRef = React.useRef<HTMLTextAreaElement | null>(null);
  const scrollRef = React.useRef<HTMLDivElement | null>(null);
  const lastFocusedRef = React.useRef<HTMLElement | null>(null);
  const insertContextRef = React.useRef<InsertContext | null>(null);
  const nearBottomRef = React.useRef(true);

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

  function clearUpdatedTimers() {
    for (const timer of updatedTimersRef.current.values()) window.clearTimeout(timer);
    updatedTimersRef.current.clear();
  }

  function markProposalsUpdated(ids: string[]) {
    if (ids.length === 0) return;
    setUpdatedProposalIds((current) => {
      const next = new Set(current);
      for (const id of ids) next.add(id);
      return next;
    });
    for (const id of ids) {
      const existing = updatedTimersRef.current.get(id);
      if (existing !== undefined) window.clearTimeout(existing);
      const timer = window.setTimeout(() => {
        updatedTimersRef.current.delete(id);
        setUpdatedProposalIds((current) => {
          if (!current.has(id)) return current;
          const next = new Set(current);
          next.delete(id);
          return next;
        });
      }, UPDATED_MARK_MS);
      updatedTimersRef.current.set(id, timer);
    }
  }

  React.useEffect(() => {
    const timers = updatedTimersRef.current;
    return () => {
      for (const timer of timers.values()) window.clearTimeout(timer);
      timers.clear();
    };
  }, []);

  React.useEffect(() => {
    if (!conversation) return;
    const current = new Map(
      conversation.proposals.map((proposal) => [proposal.id, proposalSnapshot(proposal)]),
    );
    if (conversationRef.current !== conversation.conversationId) {
      conversationRef.current = conversation.conversationId;
      proposalSnapshotsRef.current = current;
      setUpdatedProposalIds(new Set());
      return;
    }
    const changed = proposalsUpdatedSince(proposalSnapshotsRef.current, conversation.proposals);
    proposalSnapshotsRef.current = current;
    if (changed.length > 0) markProposalsUpdated(changed);
  }, [conversation]);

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
        conversationRef.current = result.conversation.conversationId;
        proposalSnapshotsRef.current = new Map(
          result.conversation.proposals.map((proposal) => [
            proposal.id,
            proposalSnapshot(proposal),
          ]),
        );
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
    if (!end || !nearBottomRef.current) return;
    end.scrollTop = end.scrollHeight;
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
      nearBottomRef.current = true;
      setNearBottom(true);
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

  const messages = React.useMemo(() => conversation?.messages ?? [], [conversation]);
  const firstProposalMessage = React.useMemo(() => {
    const owners = new Map<string, string>();
    for (const message of messages) {
      for (const id of message.proposalIds) {
        if (!owners.has(id)) owners.set(id, message.id);
      }
    }
    return owners;
  }, [messages]);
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
    nearBottomRef.current = true;
    setNearBottom(true);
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
    clearUpdatedTimers();
    setUpdatedProposalIds(new Set());
    conversationRef.current = next;
    proposalSnapshotsRef.current = new Map();
    setConversation({ conversationId: next, messages: [], proposals: [] });
    setInput("");
    nearBottomRef.current = true;
    setNearBottom(true);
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
    if (
      isComposerSendEnter({
        key: event.key,
        shiftKey: event.shiftKey,
        isComposing: event.nativeEvent.isComposing,
        keyCode: event.keyCode,
      })
    ) {
      event.preventDefault();
      void send();
    }
  }

  function handleScroll() {
    const element = scrollRef.current;
    if (!element) return;
    const next = element.scrollHeight - element.scrollTop - element.clientHeight <= 48;
    nearBottomRef.current = next;
    setNearBottom(next);
  }

  function jumpToLatest() {
    const element = scrollRef.current;
    if (!element) return;
    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    element.scrollTo({ top: element.scrollHeight, behavior: reduce ? "auto" : "smooth" });
    nearBottomRef.current = true;
    setNearBottom(true);
  }

  function renderMessage(message: AgentChatMessageView) {
    const linked = message.proposalIds
      .map((id) => proposalsById.get(id))
      .filter(
        (proposal): proposal is NonNullable<typeof proposal> =>
          Boolean(proposal) && firstProposalMessage.get(proposal!.id) === message.id,
      );
    if (message.role === "user") {
      return (
        <div key={message.id} className="flex justify-end">
          <p className="ms-auto max-w-[85%] whitespace-pre-wrap break-words rounded-[16px] rounded-br-[4px] bg-bg-muted px-3.5 py-2 text-[14px] leading-relaxed text-text [overflow-wrap:anywhere]">
            {message.content}
          </p>
        </div>
      );
    }
    const asks = (message.meta?.asks ?? []).filter((ask) => ask.question.trim().length > 0);
    const askState = asks.length > 0 ? askMessageState(messages, message.id) : null;
    return (
      <div key={message.id} className="flex flex-col items-start gap-1.5 md:flex-row md:gap-3">
        <AgentMark size="xs" className="mt-0.5" />
        <div className="min-w-0 w-full space-y-2 md:flex-1">
          {asks.length > 0 && askState ? (
            <AskChips
              messageId={message.id}
              asks={asks}
              active={askState.active}
              answerText={askState.answerText}
              sending={sending}
              onSend={(label) => void send(label)}
              onFocusComposer={() => inputRef.current?.focus()}
              voice={
                voice.available
                  ? {
                      enabled: enabled,
                      active: voiceActive,
                      onAnswerByVoice: toggleMic,
                    }
                  : undefined
              }
            />
          ) : (
            <p className="whitespace-pre-wrap break-words text-[15px] leading-[1.6] text-text [overflow-wrap:anywhere]">
              {message.content}
            </p>
          )}
          {linked.length > 0 ? (
            <div className="space-y-2">
              {linked.map((proposal) => (
                <ProposalCard
                  key={proposal.id}
                  proposal={proposal}
                  updated={updatedProposalIds.has(proposal.id)}
                  onUpdated={updateProposal}
                />
              ))}
            </div>
          ) : null}
        </div>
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
  const paused = Boolean(settings && !settings.autoApplyEnabled);

  function renderMicControl() {
    if (!voice.available) return null;
    const button = (
      <ComposerMicButton
        ariaLabel={
          micListening
            ? "Stop voice input"
            : micActive
              ? "Cancel voice input"
              : "Voice input"
        }
        pressed={micActive}
        listening={micListening}
        busy={micBusy}
        active={micActive}
        error={voicePhase === "error"}
        phase={voicePhase}
        device={voice.state.device ?? ""}
        describedBy={voiceEngine === "browser" ? "agent-voice-privacy-note" : undefined}
        onClick={toggleMic}
      />
    );
    if (voiceEngine !== "browser") return button;
    return (
      <span className="group relative inline-flex">
        {button}
        <span
          id="agent-voice-privacy-note"
          role="tooltip"
          className={
            micActive
              ? "sr-only"
              : "pointer-events-none invisible absolute bottom-full right-0 z-10 mb-2 w-60 rounded-lg border border-border bg-bg px-2.5 py-1.5 text-[11px] leading-snug text-text-muted opacity-0 shadow-[var(--shadow-popover)] transition-opacity duration-150 ease-out group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100"
          }
        >
          {AGENT_VOICE_PRIVACY_NOTE}
        </span>
      </span>
    );
  }

  function renderVoiceStatus() {
    if (!showStatus) return null;
    if (voicePhase === "loading") {
      return (
        <p
          role="status"
          aria-live="polite"
          data-testid="voice-loading"
          className="flex items-center gap-2 text-[12px] font-medium text-text-muted"
        >
          <Loader2
            className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
          Loading voice model…
        </p>
      );
    }
    if (voicePhase === "requesting") {
      return (
        <p
          role="status"
          aria-live="polite"
          data-testid="voice-requesting"
          className="flex items-center gap-2 text-[12px] font-medium text-text-muted"
        >
          <Loader2
            className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
          Waiting for microphone permission…
        </p>
      );
    }
    if (voicePhase === "listening") {
      return (
        <div className="flex flex-wrap items-center gap-2 text-[12px]">
          <p
            role="status"
            aria-live="polite"
            className="flex items-center gap-2 font-medium text-accent-text"
          >
            <span className="relative flex h-2 w-2" aria-hidden="true">
              <span className="absolute inline-flex h-full w-full rounded-full bg-accent opacity-60 motion-safe:animate-ping" />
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
            className="ms-auto inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-[12px] text-text transition-colors duration-150 ease-out hover:bg-bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:min-h-8"
          >
            <Square className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
            Stop
          </button>
        </div>
      );
    }
    if (voicePhase === "transcribing") {
      return (
        <p
          role="status"
          aria-live="polite"
          data-testid="voice-transcribing"
          className="flex items-center gap-2 text-[12px] font-medium text-text-muted"
        >
          <Loader2
            className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
          Transcribing…{voice.state.slow ? " Slower on this device." : ""}
        </p>
      );
    }
    return null;
  }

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
            "agent-panel-surface fixed z-50 flex flex-col overflow-hidden border-border bg-bg text-text shadow-[var(--shadow-dialog)] outline-none",
            "max-md:inset-0",
            "md:inset-y-0 md:end-0 md:start-auto md:w-[440px] md:max-w-[92vw] md:border-s",
          )}
        >
          <Dialog.Title className="sr-only">Ask Planvell</Dialog.Title>
          <Dialog.Description className="sr-only">
            Chat with the Planvell in-app assistant. Proposed changes wait for your confirmation.
          </Dialog.Description>

          <AgentHeader
            paused={paused}
            hasSettings={Boolean(settings)}
            pauseChecked={paused}
            pauseDisabled={pausePending}
            onTogglePause={() => void togglePause()}
            canClear={messages.length > 0}
            clearing={clearing}
            onClear={() => void clearChat()}
            onOpenSettings={() => onOpenChange(false)}
            onClose={() => handleOpenChange(false)}
          />

          <div className="relative min-h-0 flex-1">
            <div
              ref={scrollRef}
              onScroll={handleScroll}
              className="h-full overflow-y-auto overscroll-contain"
            >
              {loading ? (
                <div
                  className="mx-auto w-full max-w-[720px] space-y-3 px-4 py-4"
                  role="status"
                  aria-label="Loading assistant"
                >
                  <Skeleton className="h-9 w-2/3" />
                  <Skeleton className="ms-auto h-9 w-1/2" />
                  <Skeleton className="h-20 w-4/5" />
                </div>
              ) : loadError ? (
                <div className="mx-auto w-full max-w-[720px] px-4 py-4">
                  <div className="max-w-[420px] rounded-xl border border-border bg-bg p-4">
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
                </div>
              ) : (
                <div className="mx-auto flex min-h-full w-full max-w-[720px] flex-col px-4 py-4">
                  {suggestedProposals.length > 0 ? (
                    <div className="mb-4 space-y-2" data-testid="panel-suggested">
                      <p className="text-[11px] font-medium uppercase tracking-wide text-text-muted">
                        Suggested from your alerts
                      </p>
                      <PendingProposals proposals={suggestedProposals} />
                    </div>
                  ) : null}
                  {panelPending.length > 0 ? (
                    <div className="mb-4 space-y-2" data-testid="panel-pending">
                      <p className="text-[11px] font-medium uppercase tracking-wide text-text-muted">
                        Waiting for you
                      </p>
                      <PendingProposals proposals={panelPending} />
                    </div>
                  ) : null}
                  {!enabled ? (
                    <div className="mx-auto my-auto w-full max-w-[420px] rounded-xl border border-border bg-bg p-4">
                      <p className="text-[16px] font-semibold text-text">Ask Planvell is off</p>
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
                      className="mx-auto my-auto w-full max-w-[420px] rounded-xl border border-border bg-bg p-4"
                    >
                      <p className="text-[16px] font-semibold text-text">Set up a model</p>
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
                    <div className="flex flex-1 flex-col">
                      {messages.length === 0 && !sending ? (
                        <EmptyState onSend={(text) => void send(text)} />
                      ) : (
                        <div role="log" aria-label="Conversation" className="space-y-6">
                          {messages.map((message) => renderMessage(message))}
                          {sending ? <ThinkingIndicator /> : null}
                        </div>
                      )}
                      {actionError ? (
                        <p role="alert" className="mt-3 text-[13px] leading-relaxed text-danger">
                          {actionError}
                        </p>
                      ) : null}
                    </div>
                  )}
                </div>
              )}
            </div>
            {sending && !nearBottom ? (
              <button
                type="button"
                onClick={jumpToLatest}
                className="absolute bottom-3 left-1/2 z-10 inline-flex min-h-11 -translate-x-1/2 items-center gap-1.5 rounded-full border border-border bg-bg px-3 text-[12px] font-medium text-text transition-colors duration-150 ease-out hover:bg-bg-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:min-h-8"
              >
                <ArrowDown className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                Jump to latest
              </button>
            ) : null}
          </div>

          {configured && enabled ? (
            <div className="shrink-0 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-2 md:pb-4">
              <div className="mx-auto w-full max-w-[720px]">
                {proposed.length > 1 ? (
                  <div className="mb-2 flex items-center justify-between gap-3 rounded-xl border border-border bg-bg-subtle px-3 py-1.5">
                    <span className="text-[12px] text-text-muted">
                      {proposed.length} changes waiting
                    </span>
                    <Button type="button" size="sm" onClick={confirmAll} disabled={bulkPending}>
                      <Check className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      {bulkPending ? "Applying…" : "Confirm all"}
                    </Button>
                  </div>
                ) : null}

                {consentVisible ? (
                  <div
                    data-testid="voice-consent-card"
                    className="mb-2 rounded-xl border border-border bg-bg p-3"
                  >
                    <p className="text-[13px] font-medium text-text">
                      Download the speech model once (about{" "}
                      {approximateMegabytes(voiceModelDefinition.downloadBytes)} MB)?
                    </p>
                    <p className="mt-1 text-[12px] leading-relaxed text-text-muted">
                      {ON_DEVICE_PRIVACY_NOTE}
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
                    className="mb-2 rounded-xl border border-danger/30 bg-bg p-3"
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

                <AgentComposer
                  inputRef={inputRef}
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  onKeyDown={handleKeyDown}
                  onSend={() => void send()}
                  onStopTurn={() => void stopTurn()}
                  sending={sending}
                  stopping={stopping}
                  inputDisabled={sending}
                  status={renderVoiceStatus()}
                  hint={
                    micActive ? (
                      <span className="inline-flex items-center rounded-full bg-bg-subtle px-2 py-0.5 text-[11px] font-medium text-text-muted">
                        Voice
                      </span>
                    ) : null
                  }
                  mic={renderMicControl()}
                />
              </div>
            </div>
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
