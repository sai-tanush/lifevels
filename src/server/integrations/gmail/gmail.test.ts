import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startFakeGmailServer, type FakeGmailState } from "./fake-gmail";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-gmail-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");
process.env.SESSION_SECRET = "gmail-test-session-secret-0123456789abcdef";
process.env.GOOGLE_CLIENT_ID = "gmail-test.apps.googleusercontent.com";
process.env.GOOGLE_CLIENT_SECRET = "gmail-test-secret";
process.env.APP_URL = "";
process.env.GMAIL_ALERTS_ENABLED = "true";

type ContextModule = typeof import("@/server/db/context");
type SystemClientModule = typeof import("@/server/system/client");
type SystemSchemaModule = typeof import("@/server/system/schema");
type LegacyClientModule = typeof import("@/server/db/client");
type SchemaModule = typeof import("@/server/db/schema");
type GmailModule = typeof import("./index");
type SyncModule = typeof import("./sync");
type StatusModule = typeof import("./status");
type ConfigModule = typeof import("./config");
type AccountsModule = typeof import("@/server/services/accounts");
type FixturesModule = typeof import("@/server/services/alerts/fixtures");

let context: ContextModule;
let systemClient: SystemClientModule;
let systemSchema: SystemSchemaModule;
let legacyClient: LegacyClientModule;
let schema: SchemaModule;
let gmail: GmailModule;
let syncMod: SyncModule;
let statusMod: StatusModule;
let configMod: ConfigModule;
let accounts: AccountsModule;
let fixtures: FixturesModule;
let ownerDb: ReturnType<ContextModule["openUserDb"]>;
let memberDb: ReturnType<ContextModule["openUserDb"]>;
let fake: Awaited<ReturnType<typeof startFakeGmailServer>>;
let fakeState: FakeGmailState;

beforeAll(async () => {
  fake = await startFakeGmailServer();
  fakeState = fake.state;
  process.env.GMAIL_API_BASE = fake.baseUrl;
  process.env.GMAIL_OAUTH_BASE = fake.baseUrl;

  (await import("@/server/system/migrate")).runSystemMigrations();
  systemClient = await import("@/server/system/client");
  systemSchema = await import("@/server/system/schema");
  context = await import("@/server/db/context");
  legacyClient = await import("@/server/db/client");
  schema = await import("@/server/db/schema");
  gmail = await import("./index");
  syncMod = await import("./sync");
  statusMod = await import("./status");
  configMod = await import("./config");
  accounts = await import("@/server/services/accounts");
  fixtures = await import("@/server/services/alerts/fixtures");

  const usersDir = process.env.USERS_DIR!;
  systemClient.systemDb
    .insert(systemSchema.users)
    .values([
      {
        id: "gmail-owner",
        email: "gmail-owner@example.test",
        dbPath: path.join(usersDir, "gmail-owner.db"),
        role: "owner",
        status: "active",
      },
      {
        id: "gmail-member",
        email: "gmail-member@example.test",
        dbPath: path.join(usersDir, "gmail-member.db"),
        role: "member",
        status: "active",
      },
    ])
    .run();
  ownerDb = context.openUserDb("gmail-owner");
  memberDb = context.openUserDb("gmail-member");
});

afterAll(async () => {
  context.closeAllUserDbs();
  try {
    legacyClient.sqlite.close();
  } catch {
    // already closed
  }
  try {
    systemClient.systemSqlite.close();
  } catch {
    // already closed
  }
  await fake.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function resetDb() {
  for (const table of [
    "alert_inbox",
    "transactions",
    "fin_transfers",
    "categorize_rules",
    "fin_accounts",
    "integrations",
    "xp_events",
    "job_runs",
  ]) {
    ownerDb.sqlite.prepare(`delete from ${table}`).run();
  }
}

function resetFake() {
  fakeState.messages = [];
  fakeState.validAccessTokens.clear();
  fakeState.validRefreshTokens.clear();
  fakeState.revoked = false;
  fakeState.rejectNextApiWith401 = false;
  fakeState.tokenRequests = [];
  fakeState.lastCodeVerifier = null;
  fakeState.listQueries = [];
  fakeState.messageGets = [];
  fakeState.profileGets = 0;
  fakeState.authorizeRequests = [];
  fakeState.accessCounter = 0;
  fakeState.refreshCounter = 0;
}

beforeEach(() => {
  resetDb();
  resetFake();
  process.env.GMAIL_ALERTS_ENABLED = "true";
  process.env.GMAIL_API_BASE = fake.baseUrl;
  process.env.GMAIL_OAUTH_BASE = fake.baseUrl;
});

function asOwner<T>(fn: () => Promise<T>): Promise<T> {
  return context.runWithUserDb(ownerDb, fn);
}

function asMember<T>(fn: () => Promise<T>): Promise<T> {
  return context.runWithUserDb(memberDb, fn);
}

function asMessage(input: (typeof fixtures.HDFC_UPI_ALERT)): FakeGmailState["messages"][number] {
  return {
    id: input.messageId ?? crypto.randomUUID(),
    from: input.from,
    subject: input.subject,
    body: input.body,
    receivedAt: input.receivedAt.getTime(),
  };
}

async function setupOwnerAccount() {
  return asOwner(async () => {
    const hdfc = await accounts.createAccount({
      name: "Gmail Test Savings",
      type: "savings",
      institution: "HDFC Bank",
      last4: "4321",
      openingBalancePaise: 5_000_000,
      openingDate: "2026-01-01",
      color: "blue",
      note: null,
    });
    const card = await accounts.createAccount({
      name: "Gmail Test Card",
      type: "credit_card",
      institution: "HDFC Bank",
      last4: "5555",
      openingBalancePaise: 0,
      openingDate: "2026-01-01",
      color: "red",
      note: null,
    });
    return { hdfc, card };
  });
}

async function storeFreshTokens(nowMs = Date.now()) {
  return asOwner(async () => {
    const tokens = await gmail.exchangeGmailCode({
      code: "fake-code",
      codeVerifier: gmail.createPkcePair().codeVerifier,
      redirectUri: "http://localhost:3000/api/integrations/gmail/callback",
      now: nowMs,
    });
    await gmail.saveGmailTokens(tokens);
    return tokens;
  });
}

describe("Gmail OAuth and feature access", () => {
  it("builds an authorize URL with only gmail.readonly, state and PKCE", () => {
    const { codeVerifier, codeChallenge } = gmail.createPkcePair();
    expect(codeChallenge).toBe(
      crypto.createHash("sha256").update(codeVerifier).digest("base64url"),
    );
    const url = new URL(
      gmail.buildGmailAuthUrl({
        state: "state-123",
        codeChallenge,
        redirectUri: "http://localhost:3000/api/integrations/gmail/callback",
      }),
    );
    expect(url.origin + url.pathname).toBe(`${fake.baseUrl}/o/oauth2/v2/auth`);
    expect(url.searchParams.getAll("scope")).toEqual([
      "https://www.googleapis.com/auth/gmail.readonly",
    ]);
    expect(url.searchParams.get("state")).toBe("state-123");
    expect(url.searchParams.get("code_challenge")).toBe(codeChallenge);
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("access_type")).toBe("offline");
    expect(url.searchParams.get("redirect_uri")).toBe(
      "http://localhost:3000/api/integrations/gmail/callback",
    );
  });

  it("exchanges the code with PKCE, stores tokens encrypted and disconnects cleanly", async () => {
    const { codeVerifier } = gmail.createPkcePair();
    const tokens = await gmail.exchangeGmailCode({
      code: "fake-code",
      codeVerifier,
      redirectUri: "http://localhost:3000/api/integrations/gmail/callback",
      fetchImpl: fetch,
    });
    expect(fakeState.lastCodeVerifier).toBe(codeVerifier);
    expect(tokens.access_token).toBe("access-1");
    expect(tokens.refresh_token).toBe("refresh-1");
    await asOwner(async () => {
      await gmail.saveGmailTokens(tokens);
      const [row] = await ownerDb.db.select().from(schema.integrations);
      expect(row.provider).toBe("gmail_alerts");
      expect(row.tokensEncrypted).toBeTruthy();
      expect(row.tokensEncrypted).not.toContain("access-1");
      expect(row.tokensEncrypted).not.toContain("refresh-1");
      expect((await gmail.loadGmailTokens())?.access_token).toBe("access-1");
      await gmail.deleteGmailIntegration();
      expect(await gmail.getGmailIntegrationRow()).toBeNull();
      expect(await gmail.loadGmailTokens()).toBeNull();
    });
  });

  it("enforces the flag and owner role on access, the sync job and OAuth routes", async () => {
    expect(configMod.isGmailAlertsEnabled({ GMAIL_ALERTS_ENABLED: "true" })).toBe(true);
    expect(configMod.isGmailAlertsEnabled({ GMAIL_ALERTS_ENABLED: "false" })).toBe(false);
    expect(configMod.canUseGmailAlerts("owner", true)).toBe(true);
    expect(configMod.canUseGmailAlerts("member", true)).toBe(false);
    expect(configMod.canUseGmailAlerts("owner", false)).toBe(false);

    await asOwner(async () => {
      const access = await gmail.getGmailAccess();
      expect(access).toMatchObject({ enabled: true, owner: true, allowed: true });
    });
    await asMember(async () => {
      const access = await gmail.getGmailAccess();
      expect(access).toMatchObject({ enabled: true, owner: false, allowed: false });
    });

    const connectRoute = await import("@/app/api/integrations/gmail/connect/route");
    const callbackRoute = await import("@/app/api/integrations/gmail/callback/route");
    const requestUrl = "http://localhost:3000/api/integrations/gmail/connect";

    const memberConnect = await asMember(() =>
      connectRoute.GET(new Request(requestUrl)),
    );
    expect(memberConnect.status).toBe(404);
    const memberCallback = await asMember(() =>
      callbackRoute.GET(new Request(`${requestUrl.replace("connect", "callback")}?code=x&state=y`)),
    );
    expect(memberCallback.status).toBe(404);

    const ownerConnect = await asOwner(() => connectRoute.GET(new Request(requestUrl)));
    expect(ownerConnect.status).toBe(307);
    const location = new URL(ownerConnect.headers.get("location") ?? "");
    expect(location.searchParams.get("scope")).toBe(
      "https://www.googleapis.com/auth/gmail.readonly",
    );
    expect(location.searchParams.get("code_challenge_method")).toBe("S256");
    expect(ownerConnect.headers.get("set-cookie") ?? "").toContain("gmail_oauth_state=");

    process.env.GMAIL_ALERTS_ENABLED = "false";
    const ownerFlagOff = await asOwner(() => connectRoute.GET(new Request(requestUrl)));
    expect(ownerFlagOff.status).toBe(404);
    const ownerFlagOffCallback = await asOwner(() =>
      callbackRoute.GET(new Request(`${requestUrl.replace("connect", "callback")}?code=x&state=y`)),
    );
    expect(ownerFlagOffCallback.status).toBe(404);
    process.env.GMAIL_ALERTS_ENABLED = "true";

    const syncMember = await asMember(() => syncMod.syncGmailAlerts());
    expect(syncMember).toMatchObject({ ok: false, skipped: true });
    expect(syncMember.message).toMatch(/owner/i);
    expect(fakeState.listQueries).toHaveLength(0);

    process.env.GMAIL_ALERTS_ENABLED = "false";
    const syncFlagOff = await asOwner(() => syncMod.syncGmailAlerts());
    expect(syncFlagOff).toMatchObject({ ok: false, skipped: true });
    expect(syncFlagOff.message).toMatch(/off/i);
    expect(fakeState.listQueries).toHaveLength(0);

    const { getJob } = await import("@/server/jobs/registry");
    const job = getJob("gmail-alerts-sync");
    expect(job).toMatchObject({ name: "gmail-alerts-sync", cron: "*/10 * * * *", perUser: true });
    const jobResult = await asOwner(async () => (await job!.fn()) as string);
    expect(jobResult).toMatch(/skipped: Gmail alerts are off/i);
    expect(fakeState.listQueries).toHaveLength(0);
    process.env.GMAIL_ALERTS_ENABLED = "true";
  });
});

describe("Gmail alert sync", () => {
  it("fetches with q + after, parses alerts, stores only parsed fields and is idempotent", async () => {
    const { hdfc } = await setupOwnerAccount();
    const nowMs = Date.now();
    await storeFreshTokens(nowMs);
    await asOwner(() =>
      gmail.updateGmailSettings({
        senders: ["alerts@hdfcbank.net", "alerts@examplebank.test"],
      }),
    );
    fakeState.messages = [
      asMessage(fixtures.HDFC_UPI_ALERT),
      asMessage(fixtures.UNREADABLE_ALERT),
    ];
    const first = await asOwner(() =>
      syncMod.syncGmailAlerts({ now: new Date(nowMs + 1_000) }),
    );
    expect(first).toMatchObject({ ok: true, skipped: false, added: 2, unreadable: 1 });
    expect(fakeState.listQueries[0]).toContain("from:alerts@hdfcbank.net");
    expect(fakeState.listQueries[0]).toContain("from:alerts@examplebank.test");
    expect(fakeState.listQueries[0]).toContain("debited");
    expect(fakeState.listQueries[0]).toContain("UPI");
    expect(fakeState.listQueries[0]).toMatch(/after:\d+/);
    expect(fakeState.messageGets.sort()).toEqual(
      [fixtures.HDFC_UPI_ALERT.messageId!, fixtures.UNREADABLE_ALERT.messageId!].sort(),
    );

    const rows = await asOwner(async () => ownerDb.db.select().from(schema.alertInbox));
    expect(rows).toHaveLength(2);
    const parsedRow = rows.find((row) => row.messageId === fixtures.HDFC_UPI_ALERT.messageId);
    expect(parsedRow).toMatchObject({
      bank: "hdfc",
      sender: "alerts@hdfcbank.net",
      accountId: hdfc.id,
      amountPaise: 45_000,
      type: "expense",
      txnDate: "2026-12-01",
      reference: "123456789012",
      status: "pending",
    });
    expect(parsedRow?.categoryId).toBeTruthy();
    expect(parsedRow?.narration).toContain("syntheticcafe@icici");
    const unreadableRow = rows.find(
      (row) => row.messageId === fixtures.UNREADABLE_ALERT.messageId,
    );
    expect(unreadableRow).toMatchObject({
      amountPaise: null,
      type: null,
      narration: fixtures.UNREADABLE_ALERT.subject,
      status: "pending",
    });
    // The email body is never stored.
    const stored = JSON.stringify(rows);
    expect(stored).not.toContain("Dear Customer");
    expect(stored).not.toContain("Available Balance");

    const secondNow = nowMs + 10 * 60_000;
    const second = await asOwner(() => syncMod.syncGmailAlerts({ now: new Date(secondNow) }));
    expect(second).toMatchObject({ ok: true, added: 0, checked: 0 });
    expect(fakeState.messageGets).toHaveLength(2);
    expect(fakeState.listQueries[1]).toContain(
      `after:${Math.floor((nowMs + 1_000 - 1_000) / 1000)}`,
    );
    expect(await asOwner(async () => ownerDb.db.select().from(schema.alertInbox))).toHaveLength(2);
  });

  it("refreshes an expired access token before calling Gmail", async () => {
    const { hdfc } = await setupOwnerAccount();
    const nowMs = Date.now();
    fakeState.validRefreshTokens.add("refresh-expired");
    await asOwner(() =>
      gmail.saveGmailTokens({
        access_token: "access-expired",
        refresh_token: "refresh-expired",
        expiry_date: nowMs - 5_000,
      }),
    );
    await asOwner(() => gmail.updateGmailSettings({ senders: ["alerts@hdfcbank.net"] }));
    fakeState.messages = [asMessage(fixtures.HDFC_UPI_ALERT)];

    const result = await asOwner(() => syncMod.syncGmailAlerts({ now: new Date(nowMs + 1_000) }));
    expect(result).toMatchObject({ ok: true, added: 1 });
    expect(fakeState.tokenRequests).toEqual(["refresh_token"]);
    const tokens = await asOwner(() => gmail.loadGmailTokens());
    expect(tokens?.access_token).not.toBe("access-expired");
    expect(tokens?.refresh_token).toBe("refresh-expired");
    expect(tokens?.expiry_date).toBeGreaterThan(nowMs + 1_000);
    const [row] = await asOwner(async () =>
      ownerDb.db.select().from(schema.alertInbox),
    );
    expect(row.accountId).toBe(hdfc.id);
  });

  it("refreshes once when Gmail answers 401", async () => {
    await setupOwnerAccount();
    const nowMs = Date.now();
    await storeFreshTokens(nowMs);
    await asOwner(() => gmail.updateGmailSettings({ senders: ["alerts@hdfcbank.net"] }));
    fakeState.messages = [asMessage(fixtures.HDFC_UPI_ALERT)];
    fakeState.tokenRequests = [];
    fakeState.rejectNextApiWith401 = true;

    const result = await asOwner(() => syncMod.syncGmailAlerts({ now: new Date(nowMs + 1_000) }));
    expect(result).toMatchObject({ ok: true, added: 1 });
    expect(fakeState.tokenRequests).toEqual(["refresh_token"]);
    expect((await asOwner(() => gmail.loadGmailTokens()))?.access_token).toBe("access-2");
  });

  it("handles a revoked refresh token and shows Reconnect Gmail", async () => {
    await setupOwnerAccount();
    fakeState.validRefreshTokens.add("refresh-revoked");
    fakeState.revoked = true;
    await asOwner(() =>
      gmail.saveGmailTokens({
        access_token: "access-old",
        refresh_token: "refresh-revoked",
        expiry_date: Date.now() - 5_000,
      }),
    );

    const result = await asOwner(() => syncMod.syncGmailAlerts());
    expect(result).toMatchObject({ ok: false, skipped: true, needsReconnect: true });
    expect(result.message).toMatch(/Reconnect Gmail/);

    await asOwner(async () => {
      expect(await gmail.loadGmailTokens()).toBeNull();
      const settings = await gmail.getGmailSettings();
      expect(settings.needsReconnect).toBe(true);
      expect(settings.lastSyncError).toMatch(/Reconnect Gmail/);
      const status = await statusMod.getGmailConnectionStatus();
      expect(status).toMatchObject({
        connected: false,
        needsReconnect: true,
        pendingCount: 0,
      });
      expect(status.lastSyncError).toMatch(/Reconnect Gmail/);
    });
  });

  it("auto-accepts alerts from trusted senders when the account maps", async () => {
    const { hdfc } = await setupOwnerAccount();
    const nowMs = Date.now();
    await storeFreshTokens(nowMs);
    await asOwner(() =>
      gmail.updateGmailSettings({
        senders: ["alerts@hdfcbank.net"],
        autoAcceptSenders: ["alerts@hdfcbank.net"],
      }),
    );
    fakeState.messages = [asMessage(fixtures.HDFC_UPI_ALERT)];

    const result = await asOwner(() => syncMod.syncGmailAlerts({ now: new Date(nowMs + 1_000) }));
    expect(result).toMatchObject({ ok: true, added: 1, accepted: 1 });
    const rows = await asOwner(async () => ownerDb.db.select().from(schema.alertInbox));
    expect(rows[0].status).toBe("accepted");
    const txns = await asOwner(async () => ownerDb.db.select().from(schema.transactions));
    expect(txns).toHaveLength(1);
    expect(txns[0]).toMatchObject({
      amountPaise: 45_000,
      type: "expense",
      accountId: hdfc.id,
      importKey: null,
    });
    expect(rows[0].transactionId).toBe(txns[0].id);
  });

  it("does not auto-accept when the sender toggle is off", async () => {
    await setupOwnerAccount();
    const nowMs = Date.now();
    await storeFreshTokens(nowMs);
    await asOwner(() => gmail.updateGmailSettings({ senders: ["alerts@hdfcbank.net"] }));
    fakeState.messages = [asMessage(fixtures.HDFC_UPI_ALERT)];
    const result = await asOwner(() => syncMod.syncGmailAlerts({ now: new Date(nowMs + 1_000) }));
    expect(result).toMatchObject({ added: 1, accepted: 0 });
    const rows = await asOwner(async () => ownerDb.db.select().from(schema.alertInbox));
    expect(rows[0].status).toBe("pending");
  });
});
