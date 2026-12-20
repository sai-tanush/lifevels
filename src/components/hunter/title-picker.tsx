"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { setTitleAction } from "@/app/(hunter)/gym/actions";

type TitleOption = {
  title: string;
  source: string;
};

export function TitlePicker({
  options,
  active,
}: {
  options: TitleOption[];
  active: string;
}) {
  const router = useRouter();
  const [value, setValue] = React.useState(active);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    setValue(active);
  }, [active]);

  const handleChange = (next: string) => {
    const previous = value;
    setValue(next);
    setError(null);
    setPending(true);
    void setTitleAction({ title: next })
      .then((result) => {
        if (!result.ok) {
          setValue(previous);
          setError(result.error ?? "Could not change the title.");
          return;
        }
        router.refresh();
      })
      .catch(() => {
        setValue(previous);
        setError("Could not change the title.");
      })
      .finally(() => setPending(false));
  };

  return (
    <span className="title-picker">
      <label htmlFor="hunter-title-select" className="sr-only">
        Hunter title
      </label>
      <select
        id="hunter-title-select"
        value={value}
        onChange={(event) => handleChange(event.target.value)}
        disabled={pending}
        aria-label={`Title: ${value}`}
        title={options.find((option) => option.title === value)?.source ?? "Hunter title"}
        className="hp-input title-select"
      >
        {options.map((option) => (
          <option key={option.title} value={option.title}>
            {option.title}
          </option>
        ))}
      </select>
      {error ? (
        <span role="alert" className="hunter-mono block text-[10px] text-[#FF8A95]">
          {error}
        </span>
      ) : null}
    </span>
  );
}
