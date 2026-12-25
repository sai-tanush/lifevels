import crypto from "node:crypto";

/**
 * Encrypts a per-user model API key at rest. AES-256-GCM with a key derived
 * from AGENT_SECRET (or SESSION_SECRET as fallback) via HKDF-SHA256.
 * Format: v1.<iv>.<tag>.<ciphertext> (base64url).
 */

// Kept from before the Lifevels rename: changing it would make stored API keys undecryptable.
export const AGENT_KEY_INFO = "planvell-agent-key-v1";
export const AGENT_KEY_FORMAT = "v1";

export type EnvSource = Record<string, string | undefined>;

export class AgentKeyCryptoError extends Error {
  constructor(message = "Could not unlock the saved key.") {
    super(message);
    this.name = "AgentKeyCryptoError";
  }
}

function resolveSecret(env: EnvSource = process.env): string {
  const secret = env.AGENT_SECRET?.trim() || env.SESSION_SECRET?.trim();
  if (!secret) throw new AgentKeyCryptoError("No secret is available to encrypt the key.");
  return secret;
}

export function deriveAgentKey(secret: string): Buffer {
  const derived = crypto.hkdfSync(
    "sha256",
    Buffer.from(secret, "utf8"),
    Buffer.alloc(0),
    Buffer.from(AGENT_KEY_INFO, "utf8"),
    32,
  );
  return Buffer.from(derived);
}

export function encryptAgentKey(plaintext: string, env: EnvSource = process.env): string {
  const key = deriveAgentKey(resolveSecret(env));
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    AGENT_KEY_FORMAT,
    iv.toString("base64url"),
    tag.toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(".");
}

export function decryptAgentKey(encoded: string, env: EnvSource = process.env): string {
  const parts = encoded.split(".");
  if (parts.length !== 4 || parts[0] !== AGENT_KEY_FORMAT) {
    throw new AgentKeyCryptoError();
  }
  const [, ivPart, tagPart, ciphertextPart] = parts;
  try {
    const iv = Buffer.from(ivPart, "base64url");
    const tag = Buffer.from(tagPart, "base64url");
    const ciphertext = Buffer.from(ciphertextPart, "base64url");
    if (iv.length !== 12 || tag.length !== 16) throw new Error("bad shape");
    const key = deriveAgentKey(resolveSecret(env));
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
  } catch {
    throw new AgentKeyCryptoError();
  }
}

/** Last four characters shown after saving; never the full key. */
export function keyLast4(key: string): string {
  return key.slice(-4);
}
