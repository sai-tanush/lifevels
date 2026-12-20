import bcrypt from "bcryptjs";

const BCRYPT_ROUNDS = 10;

let cachedHash: string | null = null;

/**
 * At boot (first use in this process) a plain APP_PASSWORD is hashed with bcrypt
 * and kept in memory only. APP_PASSWORD_HASH (pre-hashed bcrypt) takes precedence
 * when present.
 */
function getExpectedHash(): string | null {
  const explicitHash = process.env.APP_PASSWORD_HASH?.trim();
  if (explicitHash) return explicitHash;

  const plain = process.env.APP_PASSWORD;
  if (!plain) return null;
  if (!cachedHash) {
    cachedHash = bcrypt.hashSync(plain, BCRYPT_ROUNDS);
  }
  return cachedHash;
}

export function isAuthConfigured(): boolean {
  return Boolean(process.env.APP_PASSWORD_HASH?.trim() || process.env.APP_PASSWORD);
}

/** Hash APP_PASSWORD once at process start so the first login stays fast. */
export function warmPasswordCache(): void {
  getExpectedHash();
}

export function verifyPassword(password: string): boolean {
  const hash = getExpectedHash();
  if (!hash) return false;
  try {
    return bcrypt.compareSync(password, hash);
  } catch {
    return false;
  }
}
