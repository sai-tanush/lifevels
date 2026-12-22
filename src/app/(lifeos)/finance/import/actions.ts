"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { setNavRefreshEnabled } from "@/server/services/cas/nav";

export type CasActionResult = { ok: true; message?: string } | { ok: false; error: string };

export async function setNavRefreshEnabledAction(enabled: boolean): Promise<CasActionResult> {
  const parsed = z.boolean().safeParse(enabled);
  if (!parsed.success) return { ok: false, error: "Choose on or off." };
  try {
    await setNavRefreshEnabled(parsed.data);
    revalidatePath("/finance/import");
    return {
      ok: true,
      message: parsed.data ? "AMFI value updates turned on." : "AMFI value updates turned off.",
    };
  } catch {
    return { ok: false, error: "Could not save that setting." };
  }
}
