"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AREA_COLORS, AREA_COLOR_NAMES, areaColorVar, type AreaColor } from "@/lib/area-colors";
import { ICON_OPTIONS } from "@/lib/icons";
import {
  createCategoryAction,
  deleteCategoryAction,
  updateCategoryAction,
} from "@/app/(lifeos)/finance/actions";
import {
  createCategorizeRuleAction,
  deleteCategorizeRuleAction,
  updateCategorizeRuleAction,
} from "@/app/(lifeos)/finance/categories/rules-actions";
import type { FinType } from "./types";
import { EmptyState } from "@/components/lifeos/empty-state";
import { ResponsiveSheet } from "@/components/lifeos/responsive-sheet";
import { CategoryIcon } from "./category-icon";

export type CategoryItem = {
  id: string;
  name: string;
  type: FinType;
  icon: string;
  color: string;
};

export type RuleItem = {
  id: string;
  pattern: string;
  match: "contains" | "starts_with";
  categoryId: string;
  priority: number;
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
            <CategoryIcon name={name || "Other"} icon={icon} color={color} size="md" />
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

  React.useEffect(() => {
    setName(category.name);
    setIcon(category.icon);
    setColor(category.color as AreaColor);
  }, [category.name, category.icon, category.color]);

  const dirty = name.trim() !== category.name || icon !== category.icon || color !== category.color;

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
      <form
        onSubmit={handleSave}
        className="flex flex-col gap-3 @min-[640px]:flex-row @min-[640px]:items-center"
      >
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <CategoryIcon name={name || category.name} icon={icon} color={color} size="md" />
          <Input
            aria-label={`${category.name} name`}
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={60}
            required
            disabled={pending}
            className="@min-[640px]:max-w-[240px]"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 pl-[46px] @min-[640px]:pl-0">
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
              className="flex h-11 w-11 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-danger lg:h-8 lg:w-8"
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
      <div className="flex min-h-4 flex-wrap items-center gap-x-3 pl-[46px] pt-1 text-[12px]">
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

function RuleCategoryOptions({ categories }: { categories: CategoryItem[] }) {
  return (
    <>
      <optgroup label="Expense">
        {categories
          .filter((category) => category.type === "expense")
          .map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
      </optgroup>
      <optgroup label="Income">
        {categories
          .filter((category) => category.type === "income")
          .map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
      </optgroup>
    </>
  );
}

function AddRuleForm({ categories }: { categories: CategoryItem[] }) {
  const router = useRouter();
  const [pattern, setPattern] = React.useState("");
  const [match, setMatch] = React.useState<"contains" | "starts_with">("contains");
  const [categoryId, setCategoryId] = React.useState(() => categories[0]?.id ?? "");
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pattern.trim()) {
      setError("Enter a word or phrase.");
      return;
    }
    if (!categoryId) {
      setError("Choose a category.");
      return;
    }
    setPending(true);
    setError(null);
    const result = await createCategorizeRuleAction({ pattern, match, categoryId });
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setPattern("");
    router.refresh();
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-3 border-y border-border py-3 @min-[640px]:flex-row @min-[640px]:items-end"
    >
      <div className="min-w-0 flex-1 space-y-1.5">
        <Label htmlFor="new-rule-pattern">Word or phrase</Label>
        <Input
          id="new-rule-pattern"
          value={pattern}
          onChange={(event) => setPattern(event.target.value)}
          placeholder="e.g. swiggy or school fees"
          maxLength={80}
          required
          disabled={pending}
        />
      </div>
      <div className="space-y-1.5 @min-[640px]:w-[140px]">
        <Label htmlFor="new-rule-match">Match</Label>
        <NativeSelect
          id="new-rule-match"
          value={match}
          onChange={(event) => setMatch(event.target.value as "contains" | "starts_with")}
          disabled={pending}
        >
          <option value="contains">Contains</option>
          <option value="starts_with">Starts with</option>
        </NativeSelect>
      </div>
      <div className="space-y-1.5 @min-[640px]:w-[180px]">
        <Label htmlFor="new-rule-category">Category</Label>
        <NativeSelect
          id="new-rule-category"
          value={categoryId}
          onChange={(event) => setCategoryId(event.target.value)}
          disabled={pending}
        >
          {categories.length === 0 ? <option value="">No categories</option> : null}
          <RuleCategoryOptions categories={categories} />
        </NativeSelect>
      </div>
      <Button type="submit" size="sm" className="h-11 lg:h-9" disabled={pending || categories.length === 0}>
        <Plus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
        {pending ? "Adding…" : "Add rule"}
      </Button>
      {error ? (
        <p role="alert" className="text-[12px] text-danger @min-[640px]:w-full">
          {error}
        </p>
      ) : null}
    </form>
  );
}

function RuleRow({ rule, categories }: { rule: RuleItem; categories: CategoryItem[] }) {
  const router = useRouter();
  const [pattern, setPattern] = React.useState(rule.pattern);
  const [match, setMatch] = React.useState<"contains" | "starts_with">(rule.match);
  const [categoryId, setCategoryId] = React.useState(rule.categoryId);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [confirming, setConfirming] = React.useState(false);

  React.useEffect(() => {
    setPattern(rule.pattern);
    setMatch(rule.match);
    setCategoryId(rule.categoryId);
  }, [rule.pattern, rule.match, rule.categoryId]);

  const dirty =
    pattern.trim() !== rule.pattern || match !== rule.match || categoryId !== rule.categoryId;

  async function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const result = await updateCategorizeRuleAction(rule.id, {
      pattern,
      match,
      categoryId,
      priority: rule.priority,
    });
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.refresh();
  }

  async function handleDelete() {
    setPending(true);
    setError(null);
    const result = await deleteCategorizeRuleAction(rule.id);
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
      <form
        onSubmit={handleSave}
        className="flex flex-col gap-3 @min-[640px]:flex-row @min-[640px]:items-center"
      >
        <Input
          aria-label={`${rule.pattern} rule pattern`}
          value={pattern}
          onChange={(event) => setPattern(event.target.value)}
          maxLength={80}
          required
          disabled={pending}
          className="@min-[640px]:max-w-[240px]"
        />
        <NativeSelect
          aria-label={`${rule.pattern} rule match`}
          value={match}
          onChange={(event) => setMatch(event.target.value as "contains" | "starts_with")}
          disabled={pending}
          className="w-[128px]"
        >
          <option value="contains">Contains</option>
          <option value="starts_with">Starts with</option>
        </NativeSelect>
        <NativeSelect
          aria-label={`${rule.pattern} rule category`}
          value={categoryId}
          onChange={(event) => setCategoryId(event.target.value)}
          disabled={pending}
          className="w-[180px]"
        >
          <RuleCategoryOptions categories={categories} />
        </NativeSelect>
        <div className="flex items-center gap-2">
          <Button type="submit" variant="outline" size="sm" disabled={pending || !dirty}>
            <Check className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            {pending ? "Saving…" : "Save"}
          </Button>
          {!confirming ? (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              aria-label={`Delete rule ${rule.pattern}`}
              className="flex h-11 w-11 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-danger lg:h-8 lg:w-8"
            >
              <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          ) : (
            <span className="flex flex-wrap items-center gap-2 text-[12px] text-text-muted">
              Delete rule?
              <button
                type="button"
                onClick={() => void handleDelete()}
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
      {error ? (
        <p role="alert" className="pt-1 text-[12px] text-danger">
          {error}
        </p>
      ) : null}
    </li>
  );
}

function RulesSection({
  categories,
  rules,
}: {
  categories: CategoryItem[];
  rules: RuleItem[];
}) {
  return (
    <section id="auto-categorise" className="space-y-3">
      <div>
        <h2 className="text-[13px] font-semibold text-text">Auto-categorise rules</h2>
        <p className="mt-0.5 max-w-[620px] text-[12px] leading-relaxed text-text-muted">
          Words in an imported narration that pick a category. Your rules are checked before the
          built-in merchant defaults (like Swiggy → Food).
        </p>
      </div>
      {categories.length > 0 ? <AddRuleForm categories={categories} /> : null}
      {rules.length === 0 ? (
        <EmptyState
          title="No custom rules yet."
          description="Add one above, or use “Always categorise like this” while importing a statement."
        />
      ) : (
        <ul className="divide-y divide-border border-t border-border">
          {rules.map((rule) => (
            <RuleRow key={rule.id} rule={rule} categories={categories} />
          ))}
        </ul>
      )}
    </section>
  );
}

export function CategoriesManager({
  categories,
  rules,
}: {
  categories: CategoryItem[];
  rules: RuleItem[];
}) {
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
            <EmptyState title={group.empty} />
          ) : (
            <ul className="divide-y divide-border border-t border-border">
              {group.items.map((category) => (
                <CategoryRow key={category.id} category={category} />
              ))}
            </ul>
          )}
        </div>
      ))}
      <RulesSection categories={categories} rules={rules} />
    </div>
  );
}
