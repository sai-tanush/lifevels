import type { Metadata } from "next";
import { Activity } from "lucide-react";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { Section } from "@/components/lifeos/section";
import { ActivityLiveFeed } from "@/components/admin/activity/live-feed";
import {
  ACTIVITY_ACTIONS,
  ACTIVITY_AREAS,
  actionLabel,
} from "@/server/admin/activity/catalog";
import { getActivityFeed, listActivityUserOptions } from "@/server/admin/activity/feed";
import { requireSuperAdmin } from "@/server/admin/guard";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Activity" };

const actionOptions = ACTIVITY_ACTIONS.map((action) => ({
  value: action,
  label: actionLabel(action),
}));

export default async function AdminActivityPage() {
  await requireSuperAdmin();
  const initial = getActivityFeed();
  const userOptions = listActivityUserOptions();

  return (
    <Page width="dashboard">
      <PageHeader
        icon={Activity}
        title="Activity"
        description="Live metadata feed of who did what, by area and action. Never notes, titles, amounts or other content."
      />
      <Section
        title="Live feed"
        description="Newest first, refreshed every 10 seconds while open. Pause to read without the list moving."
      >
        <ActivityLiveFeed
          initial={initial}
          userOptions={userOptions}
          areaOptions={ACTIVITY_AREAS}
          actions={actionOptions}
        />
      </Section>
    </Page>
  );
}
