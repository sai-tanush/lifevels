type EnvSource = Record<string, string | undefined>;

/** True when the test-only login route may run for this environment. */
export function isTestLoginEnabled(env: EnvSource = process.env): boolean {
  if (!env.E2E_TEST_LOGIN_SECRET?.trim()) return false;
  if (env.NODE_ENV === "production" && env.E2E_ALLOW_TEST_LOGIN !== "1") return false;
  return true;
}
