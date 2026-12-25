"use client";

import * as React from "react";
import { Check, Download, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  clearVoiceModelCache,
  isVoiceModelCached,
} from "@/lib/voice/cache";
import { resolveVoiceModelRepository, getVoiceModelEnv } from "@/lib/voice/env";
import {
  approximateMegabytes,
  formatDownloadSize,
  isVoiceModelId,
  VOICE_ENGINE_LABELS,
  VOICE_ENGINES,
  VOICE_LANGUAGE_LABELS,
  VOICE_LANGUAGES,
  VOICE_MODEL_IDS,
  VOICE_MODELS,
  type VoiceEngine,
  type VoiceLanguage,
  type VoiceModelId,
  type VoiceSettings,
} from "@/lib/voice/models";
import { AgentSection } from "./agent-section";
import { saveVoiceSettingsAction } from "@/app/(lifeos)/settings/agent/actions";

const ON_DEVICE_NOTE =
  "The speech model runs in this browser for free. Your audio is not uploaded; the model downloads once from the configured host.";
const BROWSER_NOTE =
  "Your browser's speech service may send audio to its provider (Chrome uses Google).";

export function VoiceSettings({ settings }: { settings: VoiceSettings }) {
  const [engine, setEngine] = React.useState<VoiceEngine>(settings.engine);
  const [model, setModel] = React.useState<VoiceModelId>(settings.model);
  const [language, setLanguage] = React.useState<VoiceLanguage>(settings.language);
  const [autoSend, setAutoSend] = React.useState(settings.autoSend);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState(false);
  const [cached, setCached] = React.useState<boolean | null>(null);
  const [cacheStatus, setCacheStatus] = React.useState<string | null>(null);
  const [clearing, setClearing] = React.useState(false);

  React.useEffect(() => {
    setEngine(settings.engine);
    setModel(settings.model);
    setLanguage(settings.language);
    setAutoSend(settings.autoSend);
  }, [settings.engine, settings.model, settings.language, settings.autoSend]);

  const env = React.useMemo(() => getVoiceModelEnv(), []);
  const repository = resolveVoiceModelRepository(model, env);

  React.useEffect(() => {
    let cancelled = false;
    setCached(null);
    isVoiceModelCached(repository, env.host).then((value) => {
      if (!cancelled) setCached(value);
    });
    return () => {
      cancelled = true;
    };
  }, [repository, env.host]);

  async function persist(next: {
    engine: VoiceEngine;
    model: VoiceModelId;
    language: VoiceLanguage;
    autoSend: boolean;
  }) {
    setPending(true);
    setError(null);
    setSaved(false);
    const result = await saveVoiceSettingsAction(next);
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return false;
    }
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1800);
    return true;
  }

  async function update(patch: Partial<VoiceSettings>) {
    const previous = { engine, model, language, autoSend };
    const next = { ...previous, ...patch };
    setEngine(next.engine);
    setModel(next.model);
    setLanguage(next.language);
    setAutoSend(next.autoSend);
    const ok = await persist(next);
    if (!ok) {
      setEngine(previous.engine);
      setModel(previous.model);
      setLanguage(previous.language);
      setAutoSend(previous.autoSend);
    }
  }

  async function removeDownloadedModel() {
    setClearing(true);
    setError(null);
    setCacheStatus(null);
    const removed = await clearVoiceModelCache();
    setClearing(false);
    if (!removed) {
      setError("Couldn't remove the downloaded voice model. Try again.");
      return;
    }
    setCached(false);
    setCacheStatus("Removed from this device. The model downloads again next time you use voice.");
  }

  const definition = VOICE_MODELS[model];
  const sizeLabel = `${formatDownloadSize(definition.downloadBytes)} (${definition.downloadBytes.toLocaleString("en-IN")} bytes)`;

  return (
    <AgentSection
      id="agent-section-voice"
      title="Voice"
      description="Choose how Ask Lifevels listens. The on-device engine is free and runs in your browser; it needs a one-time model download."
    >
      <div className="max-w-[640px] space-y-4" data-testid="agent-voice-settings">
        <div className="space-y-1.5">
          <Label htmlFor="agent-voice-engine">Voice engine</Label>
          <NativeSelect
            id="agent-voice-engine"
            value={engine}
            onChange={(event) => {
              if (event.target.value === "on-device" || event.target.value === "browser" || event.target.value === "off") {
                void update({ engine: event.target.value });
              }
            }}
            disabled={pending}
          >
            {VOICE_ENGINES.map((option) => (
              <option key={option} value={option}>
                {VOICE_ENGINE_LABELS[option]}
              </option>
            ))}
          </NativeSelect>
          <p className="text-[12px] leading-snug text-text-muted">
            {engine === "on-device"
              ? "Runs Whisper in a Web Worker on this device. WebGPU is used when available, with WASM as a fallback."
              : engine === "browser"
                ? "Uses your browser's built-in speech recognition. Chrome sends audio to Google."
                : "The microphone button is hidden."}
          </p>
        </div>

        <div className="grid gap-4 @min-[560px]:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="agent-voice-model">Voice model</Label>
            <NativeSelect
              id="agent-voice-model"
              value={model}
              onChange={(event) => {
                if (isVoiceModelId(event.target.value)) void update({ model: event.target.value });
              }}
              disabled={pending}
            >
              {VOICE_MODEL_IDS.map((option) => {
                const item = VOICE_MODELS[option];
                return (
                  <option key={option} value={option}>
                    {item.label} — {formatDownloadSize(item.downloadBytes)}
                  </option>
                );
              })}
            </NativeSelect>
            <p className="text-[12px] leading-snug text-text-muted">
              {definition.description} {definition.languages}.
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="agent-voice-language">Spoken language</Label>
            <NativeSelect
              id="agent-voice-language"
              value={language}
              onChange={(event) => {
                if (event.target.value === "auto" || event.target.value === "en" || event.target.value === "hi") {
                  void update({ language: event.target.value });
                }
              }}
              disabled={pending}
            >
              {VOICE_LANGUAGES.map((option) => (
                <option key={option} value={option}>
                  {VOICE_LANGUAGE_LABELS[option]}
                </option>
              ))}
            </NativeSelect>
            <p className="text-[12px] leading-snug text-text-muted">
              Use Auto for Hinglish (forcing Hindi was worse in our tests) and English for English
              commands. Hindi transcribes Hindi speech in Devanagari; nothing is transliterated.
            </p>
          </div>
        </div>

        <div className="flex items-start justify-between gap-4 rounded-md bg-bg-subtle p-3">
          <div className="min-w-0">
            <p className="text-[13px] font-medium text-text">Send when I stop talking</p>
            <p className="mt-0.5 text-[12px] leading-snug text-text-muted">
              Off by default. When on, the finished transcript is sent to Ask Lifevels; proposed
              changes still wait for your confirmation.
            </p>
          </div>
          <Switch
            checked={autoSend}
            onCheckedChange={(next) => void update({ autoSend: next })}
            ariaLabel="Send when I stop talking"
            disabled={pending}
          />
        </div>

        <div className="rounded-md border border-border p-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <p className="text-[13px] font-medium text-text">Model download</p>
              <p data-testid="agent-voice-size" className="text-[12px] leading-snug text-text-muted">
                Current download size: {sizeLabel} for {definition.label}. About{" "}
                {approximateMegabytes(definition.downloadBytes)} MB.
              </p>
              <p data-testid="agent-voice-status" className="text-[12px] leading-snug text-text-muted">
                {cacheStatus ??
                  (cached === null
                    ? "Checking this browser…"
                    : cached
                      ? "Downloaded on this device."
                      : "Not downloaded yet. It downloads after you tap the mic and confirm once.")}
              </p>
              <p className="text-[11px] leading-snug text-text-muted">
                Model source: <code className="font-mono">{repository}</code> from{" "}
                <code className="font-mono">{env.host.replace(/\/$/, "")}</code>.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void removeDownloadedModel()}
              disabled={clearing || pending || cached !== true}
            >
              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              {clearing ? "Removing…" : "Remove downloaded voice model"}
            </Button>
          </div>
          {cached === true ? (
            <p className="mt-2 inline-flex items-center gap-1.5 text-[12px] text-success">
              <Check className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
              Ready offline for voice input.
            </p>
          ) : cached === false && engine === "on-device" ? (
            <p className="mt-2 inline-flex items-center gap-1.5 text-[12px] text-text-muted">
              <Download className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              The microphone asks before downloading.
            </p>
          ) : null}
        </div>

        <p className="text-[12px] leading-relaxed text-text-muted" data-testid="agent-voice-note">
          {engine === "on-device" ? ON_DEVICE_NOTE : engine === "browser" ? BROWSER_NOTE : null}
        </p>

        {error ? (
          <p role="alert" className="text-[13px] leading-snug text-danger">
            {error}
          </p>
        ) : null}
        {saved ? (
          <p role="status" className="text-[13px] leading-snug text-success">
            Saved.
          </p>
        ) : null}
      </div>
    </AgentSection>
  );
}
