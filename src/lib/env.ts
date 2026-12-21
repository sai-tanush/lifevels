/**
 * Every setting Planvell reads from the environment, in one place.
 * `checkEnv()` runs at boot and prints what is missing or wrong, so the only
 * thing needed to run or deploy is filling in `.env` (see `.env.example`).
 */

export type EnvIssue = { level: "error" | "warning"; message: string };

type EnvSource = Record<string, string | undefined>;

function value(env: EnvSource, name: string): string {
  return env[name]?.trim() ?? "";
}

function isEmail(text: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text);
}

export function checkEnv(env: EnvSource = process.env): EnvIssue[] {
  const issues: EnvIssue[] = [];
  const error = (message: string) => issues.push({ level: "error", message });
  const warn = (message: string) => issues.push({ level: "warning", message });
  const production = env.NODE_ENV === "production";

  // Session
  const secret = value(env, "SESSION_SECRET");
  if (!secret) error("SESSION_SECRET is missing. Run `npm run setup` or set a long random string.");
  else if (secret.length < 32) error("SESSION_SECRET is too short; use at least 32 characters.");
  else if (secret.startsWith("replace-with")) error("SESSION_SECRET is still the example value.");

  // Sign-in methods and access rules
  const clientId = value(env, "GOOGLE_CLIENT_ID");
  const clientSecret = value(env, "GOOGLE_CLIENT_SECRET");
  const allowed = value(env, "ALLOWED_EMAILS")
    .split(/[,\s]+/)
    .filter(Boolean);
  const password = value(env, "APP_PASSWORD") || value(env, "APP_PASSWORD_HASH");
  const signupModeRaw = value(env, "SIGNUP_MODE");
  const signupMode = signupModeRaw.toLowerCase() === "open" ? "open" : "allowlist";
  if (
    signupModeRaw &&
    signupModeRaw.toLowerCase() !== "open" &&
    signupModeRaw.toLowerCase() !== "allowlist"
  ) {
    error(`SIGNUP_MODE must be "allowlist" or "open" (got "${signupModeRaw}").`);
  }
  const ownerEmail = value(env, "OWNER_EMAIL");
  if (ownerEmail && !isEmail(ownerEmail)) {
    error(`OWNER_EMAIL is not a valid email address: "${ownerEmail}".`);
  }
  const maxUsers = value(env, "MAX_USERS");
  if (maxUsers && !/^[1-9]\d*$/.test(maxUsers)) {
    error("MAX_USERS must be a positive whole number.");
  }
  const googleSignIn = Boolean(
    clientId && clientSecret && (allowed.length > 0 || signupMode === "open"),
  );

  if (Boolean(clientId) !== Boolean(clientSecret)) {
    error("Set both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET (only one is set).");
  }
  if (clientId && !clientId.endsWith(".apps.googleusercontent.com")) {
    warn(
      "GOOGLE_CLIENT_ID doesn't look like a Google OAuth client ID (…apps.googleusercontent.com).",
    );
  }
  if (clientId && clientSecret && allowed.length === 0 && signupMode !== "open") {
    warn(
      "ALLOWED_EMAILS is empty, so nobody can sign in with Google. Add your Gmail address or set SIGNUP_MODE=open.",
    );
  }
  for (const email of allowed) {
    if (!isEmail(email)) error(`ALLOWED_EMAILS has an invalid address: "${email}".`);
  }
  if (!googleSignIn && !password) {
    error(
      "No sign-in method: set Google sign-in (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, ALLOWED_EMAILS) or APP_PASSWORD.",
    );
  }
  if (value(env, "APP_PASSWORD") === "change-me") {
    (production ? error : warn)('APP_PASSWORD is still the example value "change-me".');
  }

  // Public URL
  const appUrl = value(env, "APP_URL");
  if (appUrl) {
    try {
      const url = new URL(appUrl);
      if (production && url.protocol !== "https:" && url.hostname !== "localhost") {
        warn("APP_URL is not https. Google sign-in requires https outside localhost.");
      }
    } catch {
      error(`APP_URL is not a valid URL: "${appUrl}".`);
    }
  } else if (production && clientId) {
    warn(
      "APP_URL is not set. Set it to your public address (e.g. https://planvell.example.com) so Google redirects match.",
    );
  }

  const testLoginSecret = value(env, "E2E_TEST_LOGIN_SECRET");
  if (testLoginSecret && /^https:/i.test(appUrl)) {
    error(
      "E2E_TEST_LOGIN_SECRET is set while APP_URL is https. Remove the test-login secret from production.",
    );
  }

  // Strava (optional)
  const stravaId = value(env, "STRAVA_CLIENT_ID");
  const stravaSecret = value(env, "STRAVA_CLIENT_SECRET");
  if (Boolean(stravaId) !== Boolean(stravaSecret)) {
    warn("Set both STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET (only one is set).");
  }
  if (stravaId && stravaSecret && !value(env, "STRAVA_WEBHOOK_VERIFY_TOKEN")) {
    warn(
      "STRAVA_WEBHOOK_VERIFY_TOKEN is not set; Strava webhooks are off and the 30-minute sync is used.",
    );
  }

  // Gmail bank alerts (owner only, optional)
  const gmailAlertsEnabled = value(env, "GMAIL_ALERTS_ENABLED").toLowerCase() === "true";
  if (gmailAlertsEnabled && (!clientId || !clientSecret)) {
    warn(
      "GMAIL_ALERTS_ENABLED is true but GOOGLE_CLIENT_ID/GOOGLE_CLIENT_SECRET are not set; Gmail alerts will show as not set up.",
    );
  }

  // Push reminders
  const vapid = ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"].map((name) =>
    value(env, name),
  );
  if (vapid.some(Boolean) && !vapid.every(Boolean)) {
    warn("Push reminders need all of VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT.");
  }

  return issues;
}

/** Logs the env report once at boot. Never prints secret values. */
export function reportEnv(env: EnvSource = process.env): void {
  const issues = checkEnv(env);
  const allowed = value(env, "ALLOWED_EMAILS")
    .split(/[,\s]+/)
    .filter(Boolean);
  const openSignup = value(env, "SIGNUP_MODE").toLowerCase() === "open";
  const googleSignIn = Boolean(
    value(env, "GOOGLE_CLIENT_ID") &&
    value(env, "GOOGLE_CLIENT_SECRET") &&
    (allowed.length > 0 || openSignup),
  );
  const features = [
    googleSignIn ? "Google sign-in" : null,
    value(env, "APP_PASSWORD") || value(env, "APP_PASSWORD_HASH") ? "password sign-in" : null,
    value(env, "GOOGLE_CLIENT_ID") ? "Google Calendar" : null,
    value(env, "GMAIL_ALERTS_ENABLED").toLowerCase() === "true" && value(env, "GOOGLE_CLIENT_ID")
      ? "Gmail bank alerts"
      : null,
    value(env, "STRAVA_CLIENT_ID") && value(env, "STRAVA_CLIENT_SECRET") ? "Strava" : null,
    value(env, "VAPID_PRIVATE_KEY") ? "push reminders" : null,
  ].filter(Boolean);
  console.log(`[env] Enabled: ${features.length > 0 ? features.join(", ") : "nothing yet"}.`);
  for (const issue of issues) {
    const line = `[env] ${issue.level === "error" ? "ERROR" : "Warning"}: ${issue.message}`;
    if (issue.level === "error") console.error(line);
    else console.warn(line);
  }
  if (issues.some((issue) => issue.level === "error")) {
    console.error("[env] Fix the errors above in .env (see .env.example), then restart.");
  }
}
