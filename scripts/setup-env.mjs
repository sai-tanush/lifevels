#!/usr/bin/env node
/**
 * `npm run setup` (or `node scripts/setup-env.mjs`): creates .env from
 * .env.example, or adds new settings to an existing .env, and generates the
 * secrets. Values you already set are never changed. Needs only Node, so it
 * also runs on a Docker-only VM:
 *   docker run --rm -v "$PWD":/app -w /app node:22-alpine node scripts/setup-env.mjs
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const envPath = path.resolve(root, process.argv[2] ?? ".env");
const examplePath = path.join(root, ".env.example");

function parse(text) {
  const values = new Map();
  for (const line of text.split("\n")) {
    const match = /^([A-Z0-9_]+)=(.*)$/.exec(line);
    if (match) values.set(match[1], match[2].trim());
  }
  return values;
}

const created = !fs.existsSync(envPath);
let text = fs.readFileSync(created ? examplePath : envPath, "utf8");
const current = parse(text);

if (!created) {
  for (const [name, fallback] of parse(fs.readFileSync(examplePath, "utf8"))) {
    if (!current.has(name)) {
      text = `${text.replace(/\n*$/, "")}\n${name}=${fallback}\n`;
      current.set(name, fallback);
    }
  }
}

const generated = {};
const sessionSecret = current.get("SESSION_SECRET") ?? "";
if (!sessionSecret || sessionSecret.startsWith("replace-with")) {
  generated.SESSION_SECRET = crypto.randomBytes(48).toString("base64url");
}
if (!current.get("VAPID_PUBLIC_KEY") && !current.get("VAPID_PRIVATE_KEY")) {
  // Web Push (VAPID) keys are a P-256 key pair in URL-safe base64.
  const ecdh = crypto.createECDH("prime256v1");
  ecdh.generateKeys();
  generated.VAPID_PUBLIC_KEY = ecdh.getPublicKey().toString("base64url");
  generated.VAPID_PRIVATE_KEY = ecdh.getPrivateKey().toString("base64url");
}

for (const [name, secret] of Object.entries(generated)) {
  const pattern = new RegExp(`^${name}=.*$`, "m");
  text = pattern.test(text) ? text.replace(pattern, `${name}=${secret}`) : `${text}\n${name}=${secret}\n`;
  current.set(name, secret);
}

fs.writeFileSync(envPath, text.endsWith("\n") ? text : `${text}\n`, { mode: 0o600 });

const names = Object.keys(generated);
console.log(`${created ? "Created" : "Updated"} ${path.basename(envPath)}.`);
console.log(names.length > 0 ? `Generated: ${names.join(", ")}.` : "No secrets needed generating.");

const google = current.get("GOOGLE_CLIENT_ID") && current.get("GOOGLE_CLIENT_SECRET");
const todo = [];
if (!current.get("APP_URL")) todo.push("APP_URL: your public address, e.g. https://lifevels.example.com (production only)");
if (!google) todo.push("GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET: from Google Cloud Console (see .env.example)");
if (!current.get("ALLOWED_EMAILS")) todo.push("ALLOWED_EMAILS: your Gmail address");
if (!google && !current.get("APP_PASSWORD") && !current.get("APP_PASSWORD_HASH")) {
  todo.push("or APP_PASSWORD, if you'd rather sign in with a password for now");
}
if (!current.get("VAPID_SUBJECT")) todo.push("VAPID_SUBJECT: mailto:you@example.com (for push reminders)");
if (todo.length > 0) {
  console.log("\nFill in .env:");
  for (const item of todo) console.log(`  - ${item}`);
}
console.log("\nThe app checks .env at startup and prints [env] lines if anything is wrong.");
