import { CopyButton } from "@/components/lifeos/copy-button";

export function RedirectUriBlock({ value, label = "Redirect URI" }: { value: string; label?: string }) {
  return (
    <div className="space-y-1.5">
      <p className="text-[12px] font-medium text-text-muted">{label}</p>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
        <code
          title={value}
          className="min-w-0 flex-1 break-all rounded-md border border-border bg-bg px-2.5 py-2 font-mono text-[12px] leading-relaxed text-text"
        >
          {value}
        </code>
        <CopyButton value={value} label="Copy" copiedLabel="Copied" />
      </div>
    </div>
  );
}
