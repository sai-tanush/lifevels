import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FlaskConical } from "lucide-react";
import { E2EClientErrorTrigger } from "@/components/admin/errors/e2e-error-trigger";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { Section } from "@/components/lifeos/section";
import { Button } from "@/components/ui/button";
import { triggerServerActionError } from "./actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Error lab" };

export default function E2EErrorLabPage() {
  if (process.env.E2E_ALLOW_TEST_LOGIN !== "1") notFound();

  return (
    <Page width="default">
      <PageHeader
        icon={FlaskConical}
        title="Error lab"
        description="Test-only triggers for the admin error capture e2e suite. Hidden unless E2E_ALLOW_TEST_LOGIN=1."
      />
      <Section
        title="Triggers"
        description="Client errors go through the browser beacon; the server action error goes through instrumentation."
      >
        <div className="flex flex-wrap items-center gap-2">
          <E2EClientErrorTrigger />
          <form action={triggerServerActionError}>
            <Button
              type="submit"
              size="sm"
              data-testid="e2e-trigger-server-action-error"
            >
              Trigger server action error
            </Button>
          </form>
        </div>
      </Section>
    </Page>
  );
}
