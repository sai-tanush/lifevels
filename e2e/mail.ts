import fs from "node:fs";
import path from "node:path";

export type DevMail = {
  file: string;
  to: string;
  template: string;
  subject: string;
  variables: Record<string, string | number>;
  html: string;
  text: string;
};

function mailDir(): string {
  const configured = process.env.DEV_MAIL_DIR?.trim() || "./data/e2e-dev-mail";
  return path.resolve(process.cwd(), configured);
}

function fileOrder(name: string): number {
  const epoch = Number.parseInt(name.split("-")[0] ?? "", 10);
  return Number.isFinite(epoch) ? epoch : 0;
}

export function readDevMail(): DevMail[] {
  const dir = mailDir();
  if (!fs.existsSync(dir)) return [];
  const entries = fs
    .readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .sort((a, b) => fileOrder(a) - fileOrder(b) || a.localeCompare(b));
  const mails: DevMail[] = [];
  for (const name of entries) {
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(dir, name), "utf8")) as Omit<
        DevMail,
        "file"
      >;
      mails.push({ ...raw, file: name });
    } catch {
      // ignore a partially written file and try again on the next poll
    }
  }
  return mails;
}

export function countDevMail(to: string, template: string): number {
  const normalized = to.trim().toLowerCase();
  return readDevMail().filter(
    (mail) => mail.to === normalized && mail.template === template,
  ).length;
}

/** Waits until the dev log provider has written at least `minCount` matching mails. */
export async function waitForMail({
  to,
  template,
  minCount = 1,
  timeoutMs = 15_000,
}: {
  to: string;
  template: string;
  minCount?: number;
  timeoutMs?: number;
}): Promise<DevMail> {
  const normalized = to.trim().toLowerCase();
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const matches = readDevMail().filter(
      (mail) => mail.to === normalized && mail.template === template,
    );
    if (matches.length >= minCount) return matches[minCount - 1];
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Timed out waiting for ${template} mail to ${normalized} (count ${minCount}).`);
}

/** Extracts the one-time token from a verify_email or password_reset mail. */
export function tokenFromMail(mail: DevMail): string {
  const urlValue = mail.variables.verifyUrl ?? mail.variables.resetUrl;
  const url = new URL(String(urlValue));
  const token = url.searchParams.get("token");
  if (!token) throw new Error(`No token in ${mail.template} mail.`);
  return token;
}
