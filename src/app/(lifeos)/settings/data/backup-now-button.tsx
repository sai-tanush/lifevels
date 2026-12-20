"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { DatabaseBackup } from "lucide-react";
import { Button } from "@/components/ui/button";

export function BackupNowButton() {
  const router = useRouter();
  const [pending, setPending] = React.useState(false);
  const [message, setMessage] = React.useState<{ tone: "error" | "success"; text: string } | null>(
    null,
  );

  async function runBackup() {
    setPending(true);
    setMessage(null);
    try {
      const response = await fetch("/api/backups", { method: "POST" });
      const data = (await response.json().catch(() => null)) as
        | { ok?: boolean; filename?: string; error?: string }
        | null;
      if (!response.ok || !data?.ok) {
        setMessage({ tone: "error", text: data?.error || "Backup failed. Try again." });
        return;
      }
      setMessage({ tone: "success", text: `Backup created: ${data.filename}` });
      router.refresh();
    } catch {
      setMessage({ tone: "error", text: "Backup failed. Try again." });
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button type="button" size="sm" onClick={runBackup} disabled={pending}>
        <DatabaseBackup className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
        {pending ? "Backing up…" : "Download DB backup now"}
      </Button>
      {message ? (
        <span
          role={message.tone === "error" ? "alert" : "status"}
          className={message.tone === "error" ? "text-[12px] text-danger" : "text-[12px] text-success"}
        >
          {message.text}
        </span>
      ) : null}
    </div>
  );
}
