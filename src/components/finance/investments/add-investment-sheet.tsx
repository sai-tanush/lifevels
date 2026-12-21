"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ResponsiveSheet } from "@/components/lifeos/responsive-sheet";
import { useToast } from "@/components/lifeos/toast";
import { createHoldingAction } from "@/app/(lifeos)/finance/investments/actions";
import { cn } from "@/lib/utils";
import { HoldingForm } from "./holding-form";

export function AddInvestmentSheet({
  customTypes,
  variant = "default",
  className,
}: {
  customTypes: string[];
  variant?: "default" | "outline";
  className?: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = React.useState(false);
  const formKey = React.useRef(0);

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) formKey.current += 1;
      }}
      title="Add investment"
      description="A fund, stock, deposit or anything else you hold."
      trigger={
        <Button type="button" variant={variant} size="sm" className={cn("h-11 md:h-9", className)}>
          <Plus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          Add investment
        </Button>
      }
    >
      <HoldingForm
        key={formKey.current}
        mode="create"
        customTypes={customTypes}
        submitLabel="Add investment"
        pendingLabel="Adding…"
        onSubmit={(values) =>
          createHoldingAction({
            name: values.name,
            type: values.type,
            platform: values.platform,
            startDate: values.startDate,
            note: values.note,
            alreadyInvestedPaise: values.alreadyInvestedPaise,
            currentValuePaise: values.currentValuePaise,
          })
        }
        onDone={(message) => {
          setOpen(false);
          router.refresh();
          toast.success(message ?? "Investment added");
        }}
      />
    </ResponsiveSheet>
  );
}
