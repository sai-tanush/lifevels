"use client";

import * as React from "react";
import { Lock } from "lucide-react";
import { Section } from "@/components/lifeos/section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  AGENT_ALWAYS_ASK_MONEY_TOOLS,
  AGENT_AUTO_APPLY_MAX_CAP,
  AGENT_AUTO_APPLY_TOOLS,
} from "@/lib/agent-auto-apply";
import { saveAgentAutoApplySettingsAction } from "@/app/(lifeos)/settings/agent/actions";

export type AutoApplySettingsView = {
  enabled: boolean;
  tools: string[];
  dailyCap: number;
};

export function AutoApplySettings({ settings }: { settings: AutoApplySettingsView }) {
  const [enabled, setEnabled] = React.useState(settings.enabled);
  const [tools, setTools] = React.useState<string[]>(settings.tools);
  const [dailyCap, setDailyCap] = React.useState(String(settings.dailyCap));
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState(false);

  React.useEffect(() => {
    setEnabled(settings.enabled);
    setTools(settings.tools);
    setDailyCap(String(settings.dailyCap));
  }, [settings.enabled, settings.tools, settings.dailyCap]);

  async function persist(next: { enabled: boolean; tools: string[]; dailyCap: number }) {
    setPending(true);
    setError(null);
    setSaved(false);
    const result = await saveAgentAutoApplySettingsAction(next);
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return false;
    }
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1800);
    return true;
  }

  async function toggleEnabled(next: boolean) {
    const previous = enabled;
    setEnabled(next);
    const ok = await persist({ enabled: next, tools, dailyCap: Number(dailyCap) || settings.dailyCap });
    if (!ok) setEnabled(previous);
  }

  function toggleTool(name: string, checked: boolean) {
    const nextTools = checked
      ? AGENT_AUTO_APPLY_TOOLS.map((tool) => tool.name).filter(
          (toolName) => toolName === name || tools.includes(toolName),
        )
      : tools.filter((toolName) => toolName !== name);
    setTools(nextTools);
    void persist({ enabled, tools: nextTools, dailyCap: Number(dailyCap) || settings.dailyCap });
  }

  async function saveCap(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cap = Number(dailyCap);
    if (!Number.isInteger(cap) || cap < 1 || cap > AGENT_AUTO_APPLY_MAX_CAP) {
      setError(`Set a daily cap between 1 and ${AGENT_AUTO_APPLY_MAX_CAP}.`);
      return;
    }
    await persist({ enabled, tools, dailyCap: cap });
  }

  return (
    <div className="pb-8 md:pb-12">
      <Section
        title="Apply simple changes without asking"
        description="Let the in-app assistant log simple entries on its own. Off by default. Money tools always ask first."
      >
        <div className="max-w-[640px] space-y-4">
          <div className="flex items-start justify-between gap-4 rounded-md border border-border bg-bg p-3">
            <div className="min-w-0">
              <p className="text-[13px] font-medium text-text">Apply simple changes without asking</p>
              <p className="mt-0.5 text-[12px] leading-snug text-text-muted">
                Off by default. Only the tools checked below may run without a proposal; everything
                else still waits for your confirmation.
              </p>
            </div>
            <Switch
              checked={enabled}
              onCheckedChange={(next) => void toggleEnabled(next)}
              ariaLabel="Apply simple changes without asking"
              disabled={pending}
            />
          </div>

          <fieldset className="rounded-md border border-border bg-bg p-3">
            <legend className="sr-only">Tools that may auto-apply</legend>
            <div className="space-y-2.5">
              {AGENT_AUTO_APPLY_TOOLS.map((tool) => {
                const id = `auto-apply-${tool.name}`;
                return (
                  <label
                    key={tool.name}
                    htmlFor={id}
                    className="flex cursor-pointer items-start gap-2.5 text-[13px] leading-snug text-text"
                  >
                    <input
                      id={id}
                      type="checkbox"
                      aria-label={`Auto-apply ${tool.label}`}
                      checked={tools.includes(tool.name)}
                      onChange={(event) => toggleTool(tool.name, event.target.checked)}
                      disabled={pending}
                      className="mt-0.5 h-4 w-4 shrink-0 accent-accent"
                    />
                    <span>
                      <span className="font-medium">{tool.label}</span>
                      <span className="block text-[12px] text-text-muted">{tool.description}</span>
                    </span>
                  </label>
                );
              })}
            </div>
            <div className="mt-3 space-y-2 border-t border-border pt-3">
              {AGENT_ALWAYS_ASK_MONEY_TOOLS.map((tool) => (
                <div
                  key={tool.name}
                  className="flex items-center gap-2.5 text-[13px] text-text-muted"
                >
                  <Lock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span>{tool.label}</span>
                  <span className="ml-auto rounded-full border border-border px-2 py-0.5 text-[11px] font-medium">
                    Always asks first
                  </span>
                </div>
              ))}
            </div>
          </fieldset>

          <form onSubmit={saveCap} className="max-w-[260px] space-y-1.5">
            <Label htmlFor="agent-auto-apply-cap">Daily auto-apply cap</Label>
            <div className="flex items-center gap-2">
              <Input
                id="agent-auto-apply-cap"
                type="number"
                min={1}
                max={AGENT_AUTO_APPLY_MAX_CAP}
                step={1}
                value={dailyCap}
                onChange={(event) => setDailyCap(event.target.value)}
                disabled={pending}
              />
              <Button type="submit" variant="outline" size="sm" disabled={pending}>
                Save
              </Button>
            </div>
            <p className="text-[12px] leading-snug text-text-muted">
              After the cap, simple changes become proposals again for the rest of the day.
            </p>
          </form>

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
      </Section>
    </div>
  );
}
