import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/server/system/credentials", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/system/credentials")>();
  return {
    ...actual,
    runDummyPasswordCheck: vi.fn(actual.runDummyPasswordCheck),
  };
});

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-signup-timing-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");
process.env.EMAIL_PROVIDER = "log";
process.env.DEV_MAIL_DIR = path.join(tmpDir, "dev-mail");
delete process.env.MSG91_AUTH_KEY;

type FlowsModule = typeof import("./account-flows");
type CredentialsModule = typeof import("@/server/system/credentials");
type SchemaModule = typeof import("@/server/system/schema");
type ClientModule = typeof import("@/server/system/client");

let flows: FlowsModule;
let credentials: CredentialsModule;
let schema: SchemaModule;
let client: ClientModule;

const APP_URL = "http://localhost:3000";
const GOOD_PASSWORD = "correct-horse-battery";

function resetSignupEnv() {
  process.env.SIGNUP_MODE = "open";
  process.env.ALLOWED_EMAILS = "";
  delete process.env.OWNER_EMAIL;
  delete process.env.MAX_USERS;
}

function clearAuthData() {
  client.systemDb.delete(schema.emailOutbox).run();
  client.systemDb.delete(schema.authTokens).run();
  client.systemDb.delete(schema.userCredentials).run();
  client.systemDb.delete(schema.users).run();
}

function signUp(email: string, password = GOOD_PASSWORD) {
  return flows.signUpWithPassword({
    name: "Timing User",
    email,
    password,
    appUrl: APP_URL,
  });
}

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  flows = await import("./account-flows");
  credentials = await import("@/server/system/credentials");
  schema = await import("@/server/system/schema");
  client = await import("@/server/system/client");
});

beforeEach(() => {
  resetSignupEnv();
  clearAuthData();
  vi.mocked(credentials.runDummyPasswordCheck).mockClear();
});

afterAll(() => {
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("sign-up timing", () => {
  it(
    "runs the dummy bcrypt check for existing, allowlist-refused, max-users and owner emails",
    async () => {
      const dummy = vi.mocked(credentials.runDummyPasswordCheck);

      // Refused by the allowlist.
      process.env.SIGNUP_MODE = "allowlist";
      process.env.ALLOWED_EMAILS = "allowed@example.com";
      process.env.OWNER_EMAIL = "owner@example.com";
      expect(await signUp("stranger@example.com")).toEqual({ ok: true });
      expect(dummy).toHaveBeenCalledTimes(1);
      expect(dummy).toHaveBeenLastCalledWith(GOOD_PASSWORD);

      // A new member account doesn't use the dummy (it hashes a real credential).
      dummy.mockClear();
      expect(await signUp("allowed@example.com")).toEqual({ ok: true });
      expect(dummy).not.toHaveBeenCalled();

      // Existing email.
      dummy.mockClear();
      expect(await signUp("allowed@example.com")).toEqual({ ok: true });
      expect(dummy).toHaveBeenCalledTimes(1);
      expect(dummy).toHaveBeenLastCalledWith(GOOD_PASSWORD);

      // Refused by MAX_USERS.
      clearAuthData();
      resetSignupEnv();
      process.env.MAX_USERS = "1";
      expect(await signUp("one@example.com")).toEqual({ ok: true });
      dummy.mockClear();
      expect(await signUp("two@example.com")).toEqual({ ok: true });
      expect(dummy).toHaveBeenCalledTimes(1);

      // Owner email is refused neutrally.
      clearAuthData();
      resetSignupEnv();
      process.env.SIGNUP_MODE = "allowlist";
      process.env.OWNER_EMAIL = "owner@example.com";
      dummy.mockClear();
      expect(await signUp("owner@example.com")).toEqual({ ok: true });
      expect(dummy).toHaveBeenCalledTimes(1);
      expect(dummy).toHaveBeenLastCalledWith(GOOD_PASSWORD);
    },
    60000,
  );
});
