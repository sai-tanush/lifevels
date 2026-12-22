"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { BellOff, BellRing, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { SetupDetails } from "@/components/lifeos/setup-details";
import type { ReminderSettingView } from "@/server/jobs/reminders";
import {
  saveGymPlannedDaysAction,
  saveQuietHoursAction,
  saveReminderSettingAction,
} from "./actions";

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const output = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) {
    output[i] = raw.charCodeAt(i);
  }
  return output;
}

type PushState = "checking" | "unsupported" | "unsubscribed" | "subscribed" | "denied";

export function DevicePushSettings({
  configured,
  publicKey,
  deviceCount,
  isOwner,
}: {
  configured: boolean;
  publicKey: string | null;
  deviceCount: number;
  isOwner: boolean;
}) {
  const router = useRouter();
  const [state, setState] = React.useState<PushState>("checking");
  const [busy, setBusy] = React.useState<"enable" | "disable" | "test" | null>(null);
  const [message, setMessage] = React.useState<{ tone: "error" | "success"; text: string } | null>(
    null,
  );

  React.useEffect(() => {
    let cancelled = false;
    const check = async () => {
      if (
        typeof window === "undefined" ||
        !("serviceWorker" in navigator) ||
        !("PushManager" in window) ||
        !("Notification" in window)
      ) {
        if (!cancelled) setState("unsupported");
        return;
      }
      if (Notification.permission === "denied") {
        if (!cancelled) setState("denied");
        return;
      }
      try {
        const registration = await navigator.serviceWorker.getRegistration("/");
        const subscription = registration ? await registration.pushManager.getSubscription() : null;
        if (!cancelled) setState(subscription ? "subscribed" : "unsubscribed");
      } catch {
        if (!cancelled) setState("unsubscribed");
      }
    };
    void check();
    return () => {
      cancelled = true;
    };
  }, []);

  async function enable() {
    if (!publicKey) return;
    setBusy("enable");
    setMessage(null);
    try {
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
        setState("unsupported");
        return;
      }
      const permission =
        Notification.permission === "granted"
          ? "granted"
          : await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "denied" : "unsubscribed");
        if (permission !== "denied") {
          setMessage({ tone: "error", text: "Notification permission was not granted." });
        }
        return;
      }

      await navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
      const registration = await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        });
      }
      const json = subscription.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
        throw new Error("Browser did not return a complete subscription.");
      }
      const response = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint: json.endpoint,
          keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
        }),
      });
      if (!response.ok) {
        throw new Error("Could not save the subscription.");
      }
      setState("subscribed");
      setMessage({ tone: "success", text: "Notifications enabled on this device." });
      router.refresh();
    } catch (error) {
      setMessage({
        tone: "error",
        text: error instanceof Error ? error.message : "Could not enable notifications.",
      });
    } finally {
      setBusy(null);
    }
  }

  async function disable() {
    setBusy("disable");
    setMessage(null);
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        await fetch("/api/push/subscribe", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        }).catch(() => undefined);
        await subscription.unsubscribe();
      }
      setState("unsubscribed");
      setMessage({ tone: "success", text: "Notifications disabled on this device." });
      router.refresh();
    } catch {
      setMessage({ tone: "error", text: "Could not disable notifications on this device." });
    } finally {
      setBusy(null);
    }
  }

  async function sendTest() {
    setBusy("test");
    setMessage(null);
    try {
      const response = await fetch("/api/push/test", { method: "POST" });
      const data = (await response.json().catch(() => null)) as
        | { ok?: boolean; error?: string; sent?: number; reason?: string }
        | null;
      if (!response.ok || !data?.ok) {
        setMessage({
          tone: "error",
          text: data?.error || data?.reason || "Could not send the test notification.",
        });
        return;
      }
      setMessage({ tone: "success", text: "Test notification sent." });
    } catch {
      setMessage({ tone: "error", text: "Could not send the test notification." });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="max-w-[640px] space-y-4">
      {!configured ? (
        !isOwner ? (
          <p className="text-[13px] text-text-muted">Not available on this server.</p>
        ) : (
          <div className="space-y-4">
            <dl className="space-y-1.5 text-[13px]">
              <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                <dt className="w-[136px] shrink-0 text-text-muted">Status</dt>
                <dd className="text-text">Not set up</dd>
              </div>
            </dl>
            <SetupDetails>
              <p>
                Push notifications need VAPID keys. Generate a pair with{" "}
                <code className="rounded-[4px] bg-bg-muted px-1.5 py-0.5 font-mono text-[12px] text-text">
                  npx web-push generate-vapid-keys
                </code>
                , then set{" "}
                <code className="rounded-[4px] bg-bg-muted px-1.5 py-0.5 font-mono text-[12px] text-text">
                  VAPID_PUBLIC_KEY
                </code>
                ,{" "}
                <code className="rounded-[4px] bg-bg-muted px-1.5 py-0.5 font-mono text-[12px] text-text">
                  VAPID_PRIVATE_KEY
                </code>{" "}
                and{" "}
                <code className="rounded-[4px] bg-bg-muted px-1.5 py-0.5 font-mono text-[12px] text-text">
                  VAPID_SUBJECT
                </code>{" "}
                in <code className="font-mono text-[12px] text-text">.env</code>, then restart
                the app.
              </p>
              <p className="text-[12px]">
                {deviceCount === 0
                  ? "No devices are subscribed yet."
                  : `${deviceCount} device${deviceCount === 1 ? "" : "s"} already subscribed.`}
              </p>
            </SetupDetails>
          </div>
        )
      ) : state === "unsupported" ? (
        <div className="space-y-1 text-[13px] text-text-muted">
          <p>This browser does not support web push notifications.</p>
          <p className="text-[12px]">
            Use Android Chrome, or on iPhone add Planvell to the Home Screen (iOS 16.4+) and
            open it from there.
          </p>
        </div>
      ) : state === "denied" ? (
        <div className="space-y-1 text-[13px] text-text-muted">
          <p>Notifications are blocked for this site in your browser settings.</p>
          <p className="text-[12px]">
            Allow notifications for this site in the browser, then reload this page.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center gap-2.5 text-[13px] text-text">
            {state === "subscribed" ? (
              <BellRing className="h-4 w-4 text-success" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <BellOff className="h-4 w-4 text-text-muted" strokeWidth={1.75} aria-hidden="true" />
            )}
            <span>
              {state === "checking"
                ? "Checking this device…"
                : state === "subscribed"
                  ? "Notifications are enabled on this device."
                  : "Notifications are not enabled on this device."}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {state === "subscribed" ? (
              <Button type="button" variant="outline" size="sm" onClick={disable} disabled={busy !== null}>
                {busy === "disable" ? "Disabling…" : "Disable on this device"}
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                onClick={enable}
                disabled={busy !== null || state === "checking"}
              >
                {busy === "enable" ? "Enabling…" : "Enable on this device"}
              </Button>
            )}
            {state === "subscribed" ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={sendTest}
                disabled={busy !== null}
              >
                <Send className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                {busy === "test" ? "Sending…" : "Send test"}
              </Button>
            ) : null}
          </div>
          {message ? (
            <p
              role={message.tone === "error" ? "alert" : "status"}
              className={message.tone === "error" ? "text-[12px] text-danger" : "text-[12px] text-success"}
            >
              {message.text}
            </p>
          ) : null}
          <p className="text-[12px] leading-relaxed text-text-muted">
            {deviceCount === 0
              ? "No devices subscribed yet."
              : `${deviceCount} device${deviceCount === 1 ? "" : "s"} subscribed.`}{" "}
            On iPhone, install Planvell to the Home Screen first and enable notifications from
            the installed app.
          </p>
        </div>
      )}
    </div>
  );
}

export function RemindersForm({ reminders }: { reminders: ReminderSettingView[] }) {
  const [rows, setRows] = React.useState(reminders);
  const [pendingKey, setPendingKey] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [savedKey, setSavedKey] = React.useState<string | null>(null);

  async function save(key: string, enabled: boolean, time: string) {
    setPendingKey(key);
    setError(null);
    setSavedKey(null);
    const result = await saveReminderSettingAction({ key, enabled, time });
    setPendingKey(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setSavedKey(key);
    window.setTimeout(() => setSavedKey((current) => (current === key ? null : current)), 1800);
  }

  function toggle(row: ReminderSettingView) {
    const enabled = !row.enabled;
    setRows((current) =>
      current.map((item) => (item.key === row.key ? { ...item, enabled } : item)),
    );
    void save(row.key, enabled, row.time);
  }

  function changeTime(row: ReminderSettingView, time: string) {
    setRows((current) =>
      current.map((item) => (item.key === row.key ? { ...item, time } : item)),
    );
    if (/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
      void save(row.key, row.enabled, time);
    }
  }

  return (
    <div className="max-w-[680px]">
      <ul className="divide-y divide-border border-y border-border">
        {rows.map((row) => (
          <li key={row.key} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-4">
            <div className="min-w-0 flex-1 basis-[220px]">
              <div className="flex items-center gap-2">
                <span className="text-[14px] font-medium text-text">{row.label}</span>
                {savedKey === row.key ? (
                  <span role="status" className="text-[11px] text-success">
                    Saved
                  </span>
                ) : null}
              </div>
              <p className="mt-0.5 text-[12px] text-text-muted">{row.description}</p>
            </div>
            <div className="flex items-center gap-2">
              {row.scheduled ? (
                <label className="sr-only" htmlFor={`reminder-time-${row.key}`}>
                  {row.label} time
                </label>
              ) : null}
              {row.scheduled ? (
                <input
                  id={`reminder-time-${row.key}`}
                  type="time"
                  value={row.time}
                  onChange={(event) => changeTime(row, event.target.value)}
                  disabled={pendingKey === row.key}
                  className="h-11 rounded-md border border-border bg-bg px-2.5 text-[13px] tabular-nums text-text focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20 lg:h-9"
                />
              ) : (
                <span className="text-[12px] text-text-muted">On event</span>
              )}
              <Switch
                checked={row.enabled}
                onCheckedChange={() => toggle(row)}
                ariaLabel={`${row.label} reminder`}
                disabled={pendingKey === row.key}
              />
            </div>
          </li>
        ))}
      </ul>
      {error ? (
        <p role="alert" className="mt-2 text-[12px] text-danger">
          {error}
        </p>
      ) : null}
      <p className="mt-3 text-[12px] text-text-muted">
        Times are in Asia/Kolkata. Budget alerts fire when a budget crosses its warning or limit.
      </p>
    </div>
  );
}


export function QuietHoursForm({ start, end }: { start: string; end: string }) {
  const [from, setFrom] = React.useState(start);
  const [to, setTo] = React.useState(end);
  const [error, setError] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState(false);

  async function save(nextFrom: string, nextTo: string) {
    setError(null);
    setSaved(false);
    const result = await saveQuietHoursAction({ start: nextFrom, end: nextTo });
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1800);
  }

  return (
    <div className="max-w-[680px] space-y-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="text-[13px] font-medium text-text">Quiet hours</span>
        <input
          aria-label="Quiet hours start"
          type="time"
          value={from}
          onChange={(event) => {
            setFrom(event.target.value);
            if (/^([01]\d|2[0-3]):[0-5]\d$/.test(event.target.value)) void save(event.target.value, to);
          }}
          className="h-10 rounded-md border border-border bg-bg px-2.5 text-[13px] tabular-nums text-text focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20"
        />
        <span className="text-[12px] text-text-muted">to</span>
        <input
          aria-label="Quiet hours end"
          type="time"
          value={to}
          onChange={(event) => {
            setTo(event.target.value);
            if (/^([01]\d|2[0-3]):[0-5]\d$/.test(event.target.value)) void save(from, event.target.value);
          }}
          className="h-10 rounded-md border border-border bg-bg px-2.5 text-[13px] tabular-nums text-text focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20"
        />
        {saved ? (
          <span role="status" className="text-[11px] text-success">
            Saved
          </span>
        ) : null}
      </div>
      <p className="text-[12px] text-text-muted">
        The evening check-in is not sent during quiet hours (default 22:00 to 07:00).
      </p>
      {error ? (
        <p role="alert" className="text-[12px] text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

const GYM_DAY_OPTIONS = [
  { day: 1, label: "Mon" },
  { day: 2, label: "Tue" },
  { day: 3, label: "Wed" },
  { day: 4, label: "Thu" },
  { day: 5, label: "Fri" },
  { day: 6, label: "Sat" },
  { day: 7, label: "Sun" },
] as const;

export function PlannedGymDaysForm({ days }: { days: number[] }) {
  const [selected, setSelected] = React.useState(days);
  const [error, setError] = React.useState<string | null>(null);

  async function toggle(day: number) {
    const next = selected.includes(day)
      ? selected.filter((item) => item !== day)
      : [...selected, day].sort((a, b) => a - b);
    setSelected(next);
    setError(null);
    const result = await saveGymPlannedDaysAction(next);
    if (!result.ok) setError(result.error);
  }

  return (
    <div className="max-w-[680px] space-y-2">
      <p className="text-[13px] font-medium text-text">Planned gym days</p>
      <div className="flex flex-wrap gap-1.5">
        {GYM_DAY_OPTIONS.map((option) => {
          const active = selected.includes(option.day);
          return (
            <button
              key={option.day}
              type="button"
              aria-pressed={active}
              onClick={() => void toggle(option.day)}
              className={`min-h-9 rounded-md border px-2.5 text-[12px] transition-colors duration-150 ease-out ${
                active
                  ? "border-accent bg-accent/10 font-medium text-accent-text"
                  : "border-border text-text-muted hover:bg-bg-subtle hover:text-text"
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
      <p className="text-[12px] text-text-muted">
        The evening check-in mentions a workout only on these days.
      </p>
      {error ? (
        <p role="alert" className="text-[12px] text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
