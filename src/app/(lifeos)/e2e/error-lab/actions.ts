"use server";

/** Test-only server action used by the admin errors e2e spec. */
export async function triggerServerActionError(): Promise<void> {
  if (process.env.E2E_ALLOW_TEST_LOGIN !== "1") {
    throw new Error("Not found.");
  }
  throw new Error("E2E server action boom");
}
