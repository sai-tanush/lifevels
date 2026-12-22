"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Trash2 } from "lucide-react";
import { Section } from "@/components/lifeos/section";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  AGENT_BASE_URL_PLACEHOLDERS,
  AGENT_DAILY_CAP_MAX,
  AGENT_MODEL_SUGGESTIONS,
  AGENT_PROVIDER_LABELS,
  AGENT_PROVIDERS,
  AGENT_VOICE_PRIVACY_NOTE,
  isAgentProviderId,
  type AgentProviderId,
} from "@/lib/agent-models";
import type { AgentChatSettingsView } from "@/lib/agent-chat-types";
import {
  removeAgentModelKeyAction,
  saveAgentModelSettingsAction,
  testAgentModelConnectionAction,
} from "@/app/(lifeos)/settings/agent/actions";

export function ModelSettings({ settings }: { settings: AgentChatSettingsView }) {
  const router = useRouter();
  const [provider, setProvider] = React.useState<AgentProviderId>(settings.provider);
  const [model, setModel] = React.useState(settings.model);
  const [baseUrl, setBaseUrl] = React.useState(settings.baseUrl);
  const [dailyCap, setDailyCap] = React.useState(String(settings.dailyCap));
  const [enabled, setEnabled] = React.useState(settings.enabled);
  const [voiceLanguage, setVoiceLanguage] = React.useState(settings.voiceLanguage);
  const [apiKey, setApiKey] = React.useState("");
  const [pending, setPending] = React.useState(false);
  const [removing, setRemoving] = React.useState(false);
  const [testing, setTesting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState<string | null>(null);
  const [testResult, setTestResult] = React.useState<{ ok: boolean; message: string } | null>(
    null,
  );

  React.useEffect(() => {
    setProvider(settings.provider);
    setModel(settings.model);
    setBaseUrl(settings.baseUrl);
    setDailyCap(String(settings.dailyCap));
    setEnabled(settings.enabled);
    setVoiceLanguage(settings.voiceLanguage);
  }, [
    settings.provider,
    settings.model,
    settings.baseUrl,
    settings.dailyCap,
    settings.enabled,
    settings.voiceLanguage,
  ]);

  const suggestions = AGENT_MODEL_SUGGESTIONS[provider] ?? [];

  async function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    setSuccess(null);
    setTestResult(null);
    const capNumber = Number(dailyCap);
    if (!Number.isInteger(capNumber) || capNumber < 1 || capNumber > AGENT_DAILY_CAP_MAX) {
      setPending(false);
      setError(`Set a daily call cap between 1 and ${AGENT_DAILY_CAP_MAX}.`);
      return;
    }
    const result = await saveAgentModelSettingsAction({
      provider,
      model,
      baseUrl: provider === "openai_compatible" ? baseUrl : "",
      dailyCap: capNumber,
      enabled,
      apiKey,
      voiceLanguage,
    });
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setApiKey("");
    setSuccess("Saved.");
    router.refresh();
  }

  async function handleRemoveKey() {
    setRemoving(true);
    setError(null);
    setSuccess(null);
    setTestResult(null);
    const result = await removeAgentModelKeyAction();
    setRemoving(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setApiKey("");
    setSuccess("Key removed.");
    router.refresh();
  }

  async function handleTest() {
    setTesting(true);
    setTestResult(null);
    const result = await testAgentModelConnectionAction();
    setTesting(false);
    setTestResult({ ok: result.ok, message: result.message });
  }

  return (
    <div className="pb-8 md:pb-12">
      <Section
        title="Model"
        description="Bring your own model and key. The assistant can read your plan and propose changes; nothing changes until you confirm."
      >
        <form onSubmit={handleSave} className="max-w-[560px] space-y-5">
          <div className="flex items-start justify-between gap-4 rounded-md border border-border bg-bg p-3">
            <div className="min-w-0">
              <p className="text-[13px] font-medium text-text">Enable Ask Planvell</p>
              <p className="mt-0.5 text-[12px] leading-snug text-text-muted">
                Turns the in-app assistant, its top-bar button and Cmd/Ctrl+J shortcut on or off.
              </p>
            </div>
            <Switch
              checked={enabled}
              onCheckedChange={setEnabled}
              ariaLabel="Enable Ask Planvell"
              disabled={pending}
            />
          </div>

          <div className="grid gap-4 @min-[560px]:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="agent-provider">Provider</Label>
              <NativeSelect
                id="agent-provider"
                value={provider}
                onChange={(event) => {
                  const next = event.target.value;
                  if (isAgentProviderId(next)) setProvider(next);
                }}
                disabled={pending}
              >
                {AGENT_PROVIDERS.map((id) => (
                  <option key={id} value={id}>
                    {AGENT_PROVIDER_LABELS[id]}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="agent-model">Model</Label>
              <Input
                id="agent-model"
                value={model}
                onChange={(event) => setModel(event.target.value)}
                list="agent-model-suggestions"
                placeholder="Type or pick a model"
                autoComplete="off"
                maxLength={120}
                disabled={pending}
                required
              />
              <datalist id="agent-model-suggestions">
                {suggestions.map((suggestion) => (
                  <option key={suggestion} value={suggestion} />
                ))}
              </datalist>
              <p className="text-[12px] leading-snug text-text-muted">
                Free text. Suggestions: {suggestions.join(", ")}.
              </p>
            </div>
          </div>

          {provider === "openai_compatible" ? (
            <div className="space-y-1.5">
              <Label htmlFor="agent-base-url">Base URL</Label>
              <Input
                id="agent-base-url"
                value={baseUrl}
                onChange={(event) => setBaseUrl(event.target.value)}
                placeholder={AGENT_BASE_URL_PLACEHOLDERS.openai_compatible}
                autoComplete="off"
                inputMode="url"
                maxLength={500}
                disabled={pending}
                required
              />
              <p className="text-[12px] leading-snug text-text-muted">
                Include <code className="font-mono">/v1</code> if your provider needs it. HTTPS
                only; localhost works only with{" "}
                <code className="font-mono">AGENT_ALLOW_PRIVATE_BASE_URL=1</code>.
              </p>
            </div>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="agent-api-key">API key</Label>
            <Input
              id="agent-api-key"
              type="password"
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              placeholder={
                settings.hasKey
                  ? `•••• ${settings.keyLast4 ?? ""} (leave blank to keep)`
                  : "Paste your provider key"
              }
              autoComplete="new-password"
              spellCheck={false}
              maxLength={500}
              disabled={pending}
            />
            <p className="text-[12px] leading-snug text-text-muted">
              Stored encrypted on this server and never shown again. Leave blank to keep the saved
              key.
            </p>
            {settings.hasKey ? (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span
                  data-testid="agent-key-status"
                  className="inline-flex items-center gap-1.5 rounded-md border border-border bg-bg-subtle px-2 py-1 font-mono text-[12px] text-text"
                >
                  <Check className="h-3.5 w-3.5 text-success" strokeWidth={2} aria-hidden="true" />
                  •••• {settings.keyLast4 ?? ""}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleRemoveKey}
                  disabled={removing || pending}
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  {removing ? "Removing…" : "Remove key"}
                </Button>
              </div>
            ) : null}
          </div>

          <div className="grid gap-4 @min-[560px]:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="agent-daily-cap">Daily call cap</Label>
              <Input
                id="agent-daily-cap"
                type="number"
                min={1}
                max={AGENT_DAILY_CAP_MAX}
                step={1}
                value={dailyCap}
                onChange={(event) => setDailyCap(event.target.value)}
                disabled={pending}
                required
              />
              <p className="text-[12px] leading-snug text-text-muted">
                Model calls allowed per day (default 100, max {AGENT_DAILY_CAP_MAX}).
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="agent-voice-language">Voice language</Label>
              <Input
                id="agent-voice-language"
                value={voiceLanguage}
                onChange={(event) => setVoiceLanguage(event.target.value)}
                placeholder="Use browser language (e.g. en-IN)"
                autoComplete="off"
                maxLength={35}
                disabled={pending}
              />
              <p className="text-[12px] leading-snug text-text-muted">
                Leave empty to use your browser language.
              </p>
            </div>
          </div>

          <p className="text-[12px] leading-relaxed text-text-muted">
            {AGENT_VOICE_PRIVACY_NOTE}
          </p>

          {error ? (
            <p role="alert" className="text-[13px] leading-snug text-danger">
              {error}
            </p>
          ) : null}
          {success ? (
            <p role="status" className="text-[13px] leading-snug text-success">
              {success}
            </p>
          ) : null}
          {testResult ? (
            <p
              role={testResult.ok ? "status" : "alert"}
              data-testid="agent-test-result"
              className={
                testResult.ok
                  ? "text-[13px] leading-snug text-success"
                  : "text-[13px] leading-snug text-danger"
              }
            >
              {testResult.message}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" size="sm" disabled={pending || removing}>
              {pending ? "Saving…" : "Save model settings"}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleTest}
              disabled={testing || pending || !settings.hasKey || !settings.model}
            >
              {testing ? "Testing…" : "Test connection"}
            </Button>
          </div>
        </form>
      </Section>
    </div>
  );
}
