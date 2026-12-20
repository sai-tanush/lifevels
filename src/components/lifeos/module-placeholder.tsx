import type { LucideIcon } from "lucide-react";
import { EmptyState } from "./empty-state";
import { Page } from "./page";
import { PageHeader } from "./page-header";

/** Placeholder page used until a module is built out. Real copy only, no lorem. */
export function ModulePlaceholder({
  icon,
  title,
  description,
  emptyLine,
  wide = false,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  emptyLine: string;
  wide?: boolean;
}) {
  return (
    <Page wide={wide}>
      <PageHeader icon={icon} title={title} description={description} />
      <EmptyState icon={icon} title={emptyLine} />
    </Page>
  );
}
