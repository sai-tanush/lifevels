"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Pencil, X } from "lucide-react";
import { renameHunterAction } from "@/app/(hunter)/gym/actions";

export function HunterNameEditor({ name, unset = false }: { name: string; unset?: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = React.useState(false);
  const [value, setValue] = React.useState(name);
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    setValue(unset ? "" : name);
  }, [name, unset]);

  React.useEffect(() => {
    if (editing) inputRef.current?.focus();
  }, [editing]);

  const startEditing = () => {
    setError(null);
    setValue(unset ? "" : name);
    setEditing(true);
  };

  const cancel = () => {
    setEditing(false);
    setError(null);
    setValue(unset ? "" : name);
  };

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = value.trim();
    if (!trimmed) {
      setError("Name is required.");
      return;
    }
    setPending(true);
    setError(null);
    void renameHunterAction({ name: trimmed })
      .then((result) => {
        if (!result.ok) {
          setError(result.error ?? "Could not save the name.");
          return;
        }
        setEditing(false);
        router.refresh();
      })
      .catch(() => setError("Could not save the name."))
      .finally(() => setPending(false));
  };

  if (editing) {
    return (
      <form onSubmit={submit} className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <input
            ref={inputRef}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            maxLength={40}
            disabled={pending}
            aria-label="Hunter name"
            placeholder="Enter your name"
            autoComplete="off"
            className="hp-input hunter-display !min-h-[44px] !w-[170px] max-w-full !py-0 text-[15px] font-bold tracking-[0.08em] uppercase lg:!min-h-[36px]"
          />
          <button
            type="submit"
            disabled={pending}
            className="hp-btn hp-btn-gold !h-11 !w-11 !min-h-[44px] !px-0 lg:!h-9 lg:!w-9 lg:!min-h-[36px]"
            aria-label="Save name"
          >
            <Check className="h-3.5 w-3.5" strokeWidth={2.25} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={cancel}
            disabled={pending}
            className="hp-btn hp-btn-ghost !h-11 !w-11 !min-h-[44px] !px-0 lg:!h-9 lg:!w-9 lg:!min-h-[36px]"
            aria-label="Cancel name edit"
          >
            <X className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
        {error ? (
          <p role="alert" className="hunter-mono text-[11px] text-[#FF8A95]">
            {error}
          </p>
        ) : null}
      </form>
    );
  }

  if (unset) {
    return (
      <span className="flex min-w-0 items-center">
        <button
          type="button"
          onClick={startEditing}
          aria-label="Set your name"
          title="Set your hunter name"
          className="hunter-name-prompt"
        >
          [Set your name]
        </button>
      </span>
    );
  }

  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <p className="hunter-name-value hunter-display m-0 min-w-0 truncate text-[16px] leading-none font-bold text-[#DCEBFF] md:text-[18px]">
        {name}
      </p>
      <button
        type="button"
        onClick={startEditing}
        aria-label="Edit hunter name"
        className="inline-flex h-11 w-11 shrink-0 items-center justify-center border border-transparent text-[#8FA9CC] transition-colors duration-200 ease-out hover:border-[#3FA9FF]/40 hover:bg-[#3FA9FF]/10 hover:text-[#7CC7FF] lg:h-8 lg:w-8"
      >
        <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
      </button>
    </span>
  );
}
