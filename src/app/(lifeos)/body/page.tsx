import type { Metadata } from "next";
import { HeartPulse } from "lucide-react";
import { ModulePlaceholder } from "@/components/lifeos/module-placeholder";

export const metadata: Metadata = { title: "Body" };

export default function BodyPage() {
  return (
    <ModulePlaceholder
      icon={HeartPulse}
      title="Body"
      description="Weight, body fat, measurements, sleep and steps over time."
      emptyLine="No body metrics logged yet."
    />
  );
}
