"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AREA_COLORS, AREA_COLOR_NAMES, areaColorVar, type AreaColor } from "@/lib/area-colors";
import { ICON_OPTIONS, resolveIcon } from "@/lib/icons";
import {
  createCategoryAction,
  deleteCategoryAction,
  updateCategoryAction,
} from "@/app/(lifeos)/finance/actions";
import type { FinType } from "./types";
import { ResponsiveSheet } from "@/components/lifeos/responsive-sheet";

export type CategoryItem = {
  id: string;
  name: string;
  type: FinType;
  icon: string;
  color: string;
};

function ColorOptions() {
  return (
    <>
      {AREA_COLOR_NAMES.map((color) => (
        <option key={color} value={color}>
          {AREA_COLORS[color].label}
        </option>
      ))}
    </>
  );
}

function IconOptions() {
  return (
    <>
      {ICON_OPTIONS.map((option) => (
        <option key={option.name} value={option.name}>
          {option.label}
        </option>
      ))}
    </>
  );
}

function AddCategoryForm({ onDone }: { onDone?: () => void }) {
  const router = useRouter();
  const [name, setName] = React.useState("");
  const [type, setType] = React.useState<FinType>("expense");
  const [icon, setIcon] = React.useState("circle");
  const [color, setColor] = React.useState<AreaColor>("gray");
  const [error, setError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);
  const Icon = resolveIcon(icon);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) {
      setError("Name is required.");
      return;
    }
    setPending(true);
    setError(null);
    setSuccess(null);
    const result = await createCategoryAction({ name: name.trim(), type, icon, color });
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setSuccess(result.message ?? "Added.");
    setName("");
    router.refresh();
    onDone?.();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2 space-y-1.5">
          <Label htmlFor="new-category-name">Name</Label>
          <div className="flex items-center gap-2">
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-bg-muted md:h-8 md:w-8"
              aria-hidden="true"
              style={{ color: areaColorVar(color) }}
            >
              <Icon className="h-4 w-4" strokeWidth={1.75} />
            </span>
            <Input
              id="new-category-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. Insurance"
              maxLength={60}
              required
              disabled={pending}
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="new-category-type">Type</Label>
          <NativeSelect
            id="new-category-type"
            value={type}
            onChange={(event) => setType(event.target.value as FinType)}
            disabled={pending}
          >
            <option value="expense">Expense</option>
            <option value="income">Income</option>
          </NativeSelect>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="new-category-icon">Icon</Label>
          <NativeSelect
            id="new-category-icon"
            value={icon}
            onChange={(event) => setIcon(event.target.value)}
            disabled={pending}
          >
            <IconOptions />
          </NativeSelect>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="new-category-color">Color</Label>
          <NativeSelect
            id="new-category-color"
            value={color}
            onChange={(event) => setColor(event.target.value as AreaColor)}
            disabled={pending}
          >
            <ColorOptions />
          </NativeSelect>
        </div>
        <Button type="submit" disabled={pending} className="col-span-2">
          <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          {pending ? "Adding…" : "Add category"}
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-[12px] text-danger">
          {error}
        </p>
      ) : null}
      {success ? (
        <p role="status" className="text-[12px] text-success">
          {success}
        </p>
      ) : null}
    </form>
  );
}

function CategoryRow({ category }: { category: CategoryItem }) {
  const router = useRouter();
  const [name, setName] = React.useState(category.name);
  const [icon, setIcon] = React.useState(category.icon);
  const [color, setColor] = React.useState<AreaColor>(category.color as AreaColor);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState<string | null>(null);
  const [confirming, setConfirming] = React.useState(false);
  const Icon = resolveIcon(icon);

  React.useEffect(() => {
    setName(category.name);
    setIcon(category.icon);
    setColor(category.color as AreaColor);
  }, [category.name, category.icon, category.color]);

  const dirty =
    name.trim() !== category.name || icon !== category.icon || color !== category.color;

  async function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    setSuccess(null);
    const result = await updateCategoryAction(category.id, {
      name: name.trim(),
      type: category.type,
      icon,
      color,
    });
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setSuccess("Saved.");
    router.refresh();
  }

  async function handleDelete() {
    setPending(true);
    setError(null);
    const result = await deleteCategoryAction(category.id);
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      setConfirming(false);
      return;
    }
    router.refresh();
  }

  return (
    <li className="py-3">
      <form onSubmit={handleSave} className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-bg-muted md:h-8 md:w-8"
            style={{ color: areaColorVar(color) }}
            aria-hidden="true"
          >
            <Icon className="h-4 w-4" strokeWidth={1.75} />
          </span>
          <Input
            aria-label={`${category.name} name`}
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={60}
            required
            disabled={pending}
            className="max-w-[240px]"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 pl-[46px] sm:pl-0">
          <NativeSelect
            aria-label={`${category.name} icon`}
            value={icon}
            onChange={(event) => setIcon(event.target.value)}
            disabled={pending}
            className="w-[128px]"
          >
            <IconOptions />
          </NativeSelect>
          <div className="relative">
            <span
              className="pointer-events-none absolute left-2.5 top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full"
              style={{ backgroundColor: areaColorVar(color) }}
              aria-hidden="true"
            />
            <NativeSelect
              aria-label={`${category.name} color`}
              value={color}
              onChange={(event) => setColor(event.target.value as AreaColor)}
              disabled={pending}
              className="w-[112px] pl-7"
            >
              <ColorOptions />
            </NativeSelect>
          </div>
          <Button type="submit" variant="outline" size="sm" disabled={pending || !dirty}>
            <Check className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            {pending ? "Saving…" : "Save"}
          </Button>
          {!confirming ? (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              aria-label={`Delete ${category.name}`}
              className="flex h-11 w-11 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-danger md:h-8 md:w-8"
            >
              <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          ) : (
            <span className="flex flex-wrap items-center gap-2 text-[12px] text-text-muted">
              Delete? Existing transactions become uncategorized.
              <button
                type="button"
                onClick={handleDelete}
                disabled={pending}
                className="font-medium text-danger hover:underline"
              >
                Delete
              </button>
              <button
                type="button"
                onClick={() => setConfirming(false)}
                className="inline-flex items-center gap-1 text-text-muted hover:text-text"
              >
                <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                Cancel
              </button>
            </span>
          )}
        </div>
      </form>
      <div className="flex min-h-4 flex-wrap items-center gap-x-3 pl-[46px] pt-1 text-[12px] sm:pl-[46px]">
        {error ? (
          <span role="alert" className="text-danger">
            {error}
          </span>
        ) : null}
        {success ? (
          <span role="status" className="text-success">
            {success}
          </span>
        ) : null}
      </div>
    </li>
  );
}

export function CategoriesManager({ categories }: { categories: CategoryItem[] }) {
  const expense = categories.filter((category) => category.type === "expense");
  const income = categories.filter((category) => category.type === "income");
  const [newOpen, setNewOpen] = React.useState(false);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[13px] font-semibold text-text">Manage categories</h2>
        <Button type="button" variant="outline" size="sm" onClick={() => setNewOpen(true)}>
          <Plus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          New category
        </Button>
      </div>
      <ResponsiveSheet
        open={newOpen}
        onOpenChange={setNewOpen}
        title="New category"
        description="Give it a name, type, icon and color."
      >
        <AddCategoryForm onDone={() => setNewOpen(false)} />
      </ResponsiveSheet>
      {[
        { title: "Expense categories", items: expense, empty: "No expense categories yet." },
        { title: "Income categories", items: income, empty: "No income categories yet." },
      ].map((group) => (
        <div key={group.title}>
          <h2 className="mb-2 text-[13px] font-semibold text-text">{group.title}</h2>
          {group.items.length === 0 ? (
            <p className="text-[13px] text-text-muted">{group.empty}</p>
          ) : (
            <ul className="divide-y divide-border border-t border-border">
              {group.items.map((category) => (
                <CategoryRow key={category.id} category={category} />
              ))}
            </ul>
          )}
        </div>
      ))}
    </div>
  );
}
