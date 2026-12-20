"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Pencil, X } from "lucide-react";
import { renameHunterAction } from "@/app/(hunter)/gym/actions";

export function HunterNameEditor({ name }: { name: string }) {
  const router = useRouter();
  const [editing, setEditing] = React.useState(false);
  const [value, setValue] = React.useState(name);
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    setValue(name);
  }, [name]);

  React.useEffect(() => {
    if (editing) inputRef.current?.focus();
  }, [editing]);

  const startEditing = () => {
    setError(null);
    setValue(name);
    setEditing(true);
  };

  const cancel = () => {
    setEditing(false);
    setError(null);
    setValue(name);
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
      <form onSubmit={submit} className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={inputRef}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            maxLength={40}
            disabled={pending}
            aria-label="Hunter name"
            className="hp-input hunter-display w-[220px] max-w-full text-[20px] font-bold uppercase tracking-[0.08em]"
          />
          <button
            type="submit"
            disabled={pending}
            className="hp-btn hp-btn-gold h-11 w-11 px-0"
            aria-label="Save name"
          >
            <Check className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={cancel}
            disabled={pending}
            className="hp-btn hp-btn-ghost h-11 w-11 px-0"
            aria-label="Cancel name edit"
          >
            <X className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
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

  return (
    <div className="flex flex-wrap items-center gap-2">
      <h1 className="hunter-display text-[30px] leading-none font-bold text-[#DCEBFF] md:text-[38px]">
        {name}
      </h1>
      <button
        type="button"
        onClick={startEditing}
        aria-label="Edit hunter name"
        className="hp-btn hp-btn-ghost h-11 w-11 px-0"
      >
        <Pencil className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
      </button>
    </div>
  );
}
