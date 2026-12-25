import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-strava-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");
process.env.SESSION_SECRET = "strava-test-session-secret-0123456789abcdef";
process.env.STRAVA_CLIENT_ID = "test-client-id";
process.env.STRAVA_CLIENT_SECRET = "test-client-secret";
process.env.STRAVA_WEBHOOK_VERIFY_TOKEN = "test-verify-token";
process.env.STRAVA_API_BASE = "https://strava.test/api/v3";
process.env.STRAVA_OAUTH_BASE = "https://strava.test";
delete process.env.APP_URL;

type LegacyClientModule = typeof import("@/server/db/client");
type SystemClientModule = typeof import("@/server/system/client");
type ContextModule = typeof import("@/server/db/context");
type SchemaModule = typeof import("@/server/db/schema");
type SystemSchemaModule = typeof import("@/server/system/schema");
type StravaModule = typeof import("./index");
type GamificationModule = typeof import("@/server/gamification");
type FetchLike = import("./client").FetchLike;

let legacyClient: LegacyClientModule;
let systemClient: SystemClientModule;
let context: ContextModule;
let schema: SchemaModule;
let systemSchema: SystemSchemaModule;
let strava: StravaModule;
let gamification: GamificationModule;

const USER_ID = "strava-test-user";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function makeFetch(
  handler: (url: URL, init?: RequestInit) => Response | Promise<Response>,
): FetchLike {
  return async (input, init) => handler(new URL(String(input)), init);
}

function rawActivity(overrides: Record<string, unknown> = {}) {
  return {
    id: 90001,
    name: "Morning Run",
    type: "Run",
    sport_type: "Run",
    start_date: "2026-12-21T00:30:00Z",
    elapsed_time: 1800,
    moving_time: 1750,
    distance: 5000,
    calories: 320,
    average_heartrate: 142,
    ...overrides,
  };
}

async function cleanupTables(): Promise<void> {
  legacyClient.sqlite.exec(`
    delete from external_activities;
    delete from workout_sets;
    delete from workouts;
    delete from personal_records;
    delete from tracker_logs;
    delete from xp_events;
    delete from integrations;
    delete from quests;
    delete from achievements;
    delete from job_runs;
  `);
  legacyClient.sqlite
    .prepare("insert or replace into settings (key, value) values ('timezone', 'Asia/Kolkata')")
    .run();
  systemClient.systemDb.delete(systemSchema.externalIdentities).run();
  systemClient.systemDb.delete(systemSchema.systemSettings).run();
}

beforeAll(async () => {
  const migrate = await import("@/server/db/migrate");
  migrate.runMigrations();
  legacyClient = await import("@/server/db/client");
  const seed = await import("@/server/db/seed");
  seed.seedDefaultsOnFirstBoot(legacyClient.db);
  legacyClient.sqlite.exec(`
    insert into trackers (id, name, kind, unit, target_value, target_period)
    values ('test-badminton', 'Badminton', 'duration', 'min', 60, 'week');
  `);

  const systemMigrate = await import("@/server/system/migrate");
  systemMigrate.runSystemMigrations();
  systemClient = await import("@/server/system/client");
  context = await import("@/server/db/context");
  schema = await import("@/server/db/schema");
  systemSchema = await import("@/server/system/schema");
  strava = await import("./index");
  gamification = await import("@/server/gamification");

  systemClient.systemDb
    .insert(systemSchema.users)
    .values({
      id: USER_ID,
      email: "athlete@example.com",
      name: "Test Athlete",
      dbPath: process.env.DATABASE_PATH!,
      role: "owner",
      status: "active",
    })
    .onConflictDoNothing()
    .run();
});

beforeEach(async () => {
  await cleanupTables();
  strava.setStoredStravaSubscriptionId(501);
  strava.resetStravaWebhookRateLimit();
});

afterAll(() => {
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
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("token refresh", () => {
  it("refreshes an expired access token and saves the rotated refresh token", async () => {
    await strava.saveStravaTokens({
      access_token: "old-access",
      refresh_token: "refresh-1",
      expires_at: Math.floor(Date.now() / 1000) - 120,
    });
    let sentBody = "";
    const fetchImpl = makeFetch((url, init) => {
      expect(url.toString()).toBe("https://strava.test/oauth/token");
      sentBody = String(init?.body ?? "");
      return jsonResponse({
        access_token: "new-access",
        refresh_token: "refresh-2",
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        token_type: "Bearer",
      });
    });

    const tokens = await strava.getAuthorizedStrava(fetchImpl);
    expect(tokens?.access_token).toBe("new-access");
    expect(sentBody).toContain("grant_type=refresh_token");
    expect(sentBody).toContain("refresh_token=refresh-1");

    const stored = await strava.loadStravaTokens();
    expect(stored?.access_token).toBe("new-access");
    expect(stored?.refresh_token).toBe("refresh-2");
  });

  it("keeps a valid token without calling Strava", async () => {
    await strava.saveStravaTokens({
      access_token: "still-valid",
      refresh_token: "refresh-1",
      expires_at: Math.floor(Date.now() / 1000) + 3600,
    });
    let calls = 0;
    const fetchImpl = makeFetch(() => {
      calls += 1;
      return jsonResponse({});
    });
    const tokens = await strava.getAuthorizedStrava(fetchImpl);
    expect(tokens?.access_token).toBe("still-valid");
    expect(calls).toBe(0);
  });
});

describe("activity import and idempotency", () => {
  it("imports a run as a cardio workout, updates quest progress and awards XP once", async () => {
    await gamification.ensureGymSystem("2026-12-21");
    const activity = strava.normalizeStravaActivity(rawActivity());
    expect(activity).not.toBeNull();

    const first = await strava.importStravaActivity(activity!);
    expect(first.action).toBe("created");
    expect(first.workoutId).toBeTruthy();

    const rows = legacyClient.db.select().from(schema.externalActivities).all();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      provider: "strava",
      externalId: "90001",
      kind: "cardio",
      durationSec: 1800,
      distanceM: 5000,
      calories: 320,
      avgHr: 142,
      rawType: "Run",
    });

    const workoutRows = legacyClient.db.select().from(schema.workouts).all();
    expect(workoutRows).toHaveLength(1);
    expect(workoutRows[0]).toMatchObject({
      date: "2026-12-21",
      type: "cardio",
      durationMin: 30,
      notes: "Morning Run",
    });
    expect(workoutRows[0].xpAwarded).toBeGreaterThan(50);

    const setRows = legacyClient.db.select().from(schema.workoutSets).all();
    expect(setRows).toHaveLength(1);
    expect(setRows[0].distanceKm).toBe(5);
    expect(setRows[0].durationSec).toBe(1800);

    const xpRows = legacyClient.db.select().from(schema.xpEvents).all();
    const workoutXp = xpRows.filter(
      (row) => row.sourceId === "strava:90001" && row.reason === "workout.finish",
    );
    expect(workoutXp).toHaveLength(1);

    const quest = await gamification.getDailyQuest("2026-12-21");
    const running = quest?.rows.find((row) => row.requirement.exercise === "Running");
    expect(running?.auto ?? 0).toBeGreaterThanOrEqual(5);
    expect(running?.done).toBe(true);

    const second = await strava.importStravaActivity(activity!);
    expect(second.action).toBe("updated");
    expect(legacyClient.db.select().from(schema.externalActivities).all()).toHaveLength(1);
    expect(legacyClient.db.select().from(schema.workouts).all()).toHaveLength(1);
    expect(legacyClient.db.select().from(schema.workoutSets).all()).toHaveLength(1);
    const xpAfter = legacyClient.db
      .select()
      .from(schema.xpEvents)
      .all()
      .filter((row) => row.sourceId === "strava:90001" && row.reason === "workout.finish");
    expect(xpAfter).toHaveLength(1);
  });

  it("caps a long imported activity at 400 session XP", async () => {
    const activity = strava.normalizeStravaActivity(
      rawActivity({ id: 90003, name: "Ultra Run", elapsed_time: 36000, moving_time: 36000 }),
    );
    expect(activity).not.toBeNull();
    const imported = await strava.importStravaActivity(activity!);
    expect(imported.workoutId).toBeTruthy();

    const rows = legacyClient.db
      .select()
      .from(schema.xpEvents)
      .all()
      .filter((row) => row.module === "gym");
    expect(rows.reduce((sum, row) => sum + row.xp, 0)).toBe(400);
    const workoutXp = rows.find((row) => row.reason === "workout.finish");
    expect(workoutXp?.xp).toBe(300);
  });

  it("logs badminton to the matching tracker and tennis as a generic sport workout", async () => {
    const badminton = strava.normalizeStravaActivity(
      rawActivity({
        id: 90002,
        name: "Evening badminton",
        type: "Badminton",
        sport_type: "Badminton",
        elapsed_time: 2400,
        distance: 0,
      }),
    );
    await strava.importStravaActivity(badminton!);
    const activityRows = legacyClient.db.select().from(schema.externalActivities).all();
    expect(activityRows[0]).toMatchObject({
      externalId: "90002",
      kind: "sport",
      workoutId: null,
    });
    expect(activityRows[0].trackerLogId).toBeTruthy();
    const logs = legacyClient.db.select().from(schema.trackerLogs).all();
    expect(logs).toHaveLength(1);
    expect(logs[0].date).toBe("2026-12-21");
    expect(logs[0].value).toBe(40);
    expect(legacyClient.db.select().from(schema.workouts).all()).toHaveLength(0);
    const hobbyXp = legacyClient.db
      .select()
      .from(schema.xpEvents)
      .all()
      .filter((row) => row.sourceId === "strava:90002");
    expect(hobbyXp).toHaveLength(1);
    expect(hobbyXp[0].module).toBe("hobbies");

    const tennis = strava.normalizeStravaActivity(
      rawActivity({
        id: 90003,
        name: "Tennis drills",
        type: "Tennis",
        sport_type: "Tennis",
        elapsed_time: 3600,
        distance: 0,
      }),
    );
    await strava.importStravaActivity(tennis!);
    const workouts = legacyClient.db.select().from(schema.workouts).all();
    expect(workouts).toHaveLength(1);
    expect(workouts[0]).toMatchObject({ type: "sport", durationMin: 60 });
  });
});

describe("duplicate detection and merge", () => {
  it("flags an import near a manual workout and merge keeps the manual one", async () => {
    legacyClient.db
      .insert(schema.workouts)
      .values({
        id: "manual-run",
        date: "2026-12-21",
        type: "cardio",
        durationMin: 30,
        notes: "Logged by hand",
        createdAt: new Date("2026-12-21T00:40:00Z"),
      })
      .run();

    const activity = strava.normalizeStravaActivity(rawActivity());
    const imported = await strava.importStravaActivity(activity!);
    const duplicates = await strava.findStravaDuplicates();
    expect(duplicates).toHaveLength(1);
    expect(duplicates[0]).toMatchObject({
      externalId: "90001",
      importedWorkoutId: imported.workoutId,
      manualWorkoutId: "manual-run",
      manualDurationMin: 30,
    });

    const merged = await strava.mergeStravaDuplicate(imported.workoutId!, "manual-run");
    expect(merged).toBe(true);
    const remaining = legacyClient.db.select().from(schema.workouts).all();
    expect(remaining.map((row) => row.id)).toEqual(["manual-run"]);
    expect(legacyClient.db.select().from(schema.externalActivities).all()).toHaveLength(0);
    const stravaXp = legacyClient.db
      .select()
      .from(schema.xpEvents)
      .all()
      .filter((row) => row.sourceId === "strava:90001");
    expect(stravaXp).toHaveLength(0);
  });

  it("detects duplicates only within 30 minutes and 20% duration", () => {
    const base = new Date("2026-12-21T00:00:00Z");
    const imported = { startedAt: base, durationSec: 3600, type: "cardio" as const };
    expect(
      strava.isPossibleDuplicate(imported, {
        createdAt: new Date(base.getTime() + 29 * 60_000),
        durationMin: 48,
        type: "cardio",
      }),
    ).toBe(true);
    expect(
      strava.isPossibleDuplicate(imported, {
        createdAt: new Date(base.getTime() + 31 * 60_000),
        durationMin: 60,
        type: "cardio",
      }),
    ).toBe(false);
    expect(
      strava.isPossibleDuplicate(imported, {
        createdAt: base,
        durationMin: 80,
        type: "cardio",
      }),
    ).toBe(false);
    expect(
      strava.isPossibleDuplicate(imported, {
        createdAt: base,
        durationMin: 60,
        type: "strength",
      }),
    ).toBe(false);
  });
});

describe("webhook verification and handling", () => {
  it("answers only the matching subscription challenge", () => {
    expect(
      strava.verifyWebhookChallenge({
        mode: "subscribe",
        token: "test-verify-token",
        challenge: "challenge-123",
        expectedToken: "test-verify-token",
      }),
    ).toBe("challenge-123");
    expect(
      strava.verifyWebhookChallenge({
        mode: "subscribe",
        token: "wrong",
        challenge: "challenge-123",
        expectedToken: "test-verify-token",
      }),
    ).toBeNull();
    expect(
      strava.verifyWebhookChallenge({
        mode: "unsubscribe",
        token: "test-verify-token",
        challenge: "challenge-123",
        expectedToken: "test-verify-token",
      }),
    ).toBeNull();
    expect(
      strava.verifyWebhookChallenge({
        mode: "subscribe",
        token: "test-verify-token",
        challenge: "challenge-123",
        expectedToken: null,
      }),
    ).toBeNull();
  });

  it("rejects malformed webhook events", () => {
    expect(
      strava.parseStravaWebhookEvent({
        object_type: "activity",
        object_id: 1,
        aspect_type: "create",
        owner_id: 2,
        subscription_id: 501,
      }),
    ).not.toBeNull();
    expect(strava.parseStravaWebhookEvent({ object_type: "activity" })).toBeNull();
    expect(
      strava.parseStravaWebhookEvent({
        object_type: "activity",
        object_id: 1,
        aspect_type: "create",
        owner_id: 2,
      }),
    ).toBeNull();
    expect(
      strava.parseStravaWebhookEvent({
        object_type: "activity",
        object_id: "nope",
        aspect_type: "create",
        owner_id: 2,
        subscription_id: 501,
      }),
    ).toBeNull();
    expect(
      strava.parseStravaWebhookEvent({
        object_type: "banana",
        object_id: 1,
        aspect_type: "create",
        owner_id: 2,
      }),
    ).toBeNull();
  });

  async function connectForWebhook() {
    await strava.saveStravaTokens({
      access_token: "valid-access",
      refresh_token: "valid-refresh",
      expires_at: Math.floor(Date.now() / 1000) + 3600,
    });
    await strava.updateStravaSettings({ athleteId: "555", athleteName: "Test Athlete" });
    strava.saveExternalIdentity({
      provider: "strava",
      externalId: "555",
      userId: USER_ID,
    });
  }

  it("creates, updates and deletes an activity from webhook events", async () => {
    await connectForWebhook();
    let activity: Record<string, unknown> = rawActivity({ id: 777 });
    const fetchImpl = makeFetch((url) => {
      expect(url.pathname).toBe("/api/v3/activities/777");
      return jsonResponse(activity);
    });

    const created = await strava.handleStravaWebhookEvent(
      {
        object_type: "activity",
        object_id: 777,
        aspect_type: "create",
        owner_id: 555,
        subscription_id: 501,
      },
      { fetchImpl },
    );
    expect(created).toMatchObject({ ok: true, handled: true, action: "created" });
    expect(legacyClient.db.select().from(schema.workouts).all()).toHaveLength(1);

    activity = rawActivity({ id: 777, name: "Evening Run", elapsed_time: 1200 });
    const updated = await strava.handleStravaWebhookEvent(
      {
        object_type: "activity",
        object_id: 777,
        aspect_type: "update",
        owner_id: 555,
        subscription_id: 501,
      },
      { fetchImpl },
    );
    expect(updated).toMatchObject({ ok: true, handled: true, action: "updated" });
    const workouts = legacyClient.db.select().from(schema.workouts).all();
    expect(workouts).toHaveLength(1);
    expect(workouts[0]).toMatchObject({ notes: "Evening Run", durationMin: 20 });

    const deleted = await strava.handleStravaWebhookEvent({
      object_type: "activity",
      object_id: 777,
      aspect_type: "delete",
      owner_id: 555,
      subscription_id: 501,
    });
    expect(deleted).toMatchObject({ ok: true, handled: true, action: "deleted" });
    expect(legacyClient.db.select().from(schema.workouts).all()).toHaveLength(0);
    expect(legacyClient.db.select().from(schema.externalActivities).all()).toHaveLength(0);
  });

  it("ignores events from unknown athletes", async () => {
    const result = await strava.handleStravaWebhookEvent({
      object_type: "activity",
      object_id: 777,
      aspect_type: "create",
      owner_id: 999999,
      subscription_id: 501,
    });
    expect(result).toMatchObject({ ok: true, handled: false, action: "ignored" });
  });

  it("ignores events whose subscription id does not match the stored one", async () => {
    await connectForWebhook();
    let calls = 0;
    const fetchImpl = makeFetch(() => {
      calls += 1;
      return jsonResponse({});
    });
    const result = await strava.handleStravaWebhookEvent(
      {
        object_type: "athlete",
        object_id: 555,
        aspect_type: "update",
        owner_id: 555,
        subscription_id: 999,
        updates: { authorized: "false" },
      },
      { fetchImpl },
    );
    expect(result).toMatchObject({ ok: true, handled: false, action: "ignored" });
    expect(calls).toBe(0);
    expect(await strava.getStravaIntegrationRow()).not.toBeNull();
    expect(strava.findUserIdByExternalIdentity("strava", "555")).toBe(USER_ID);

    strava.clearStoredStravaSubscriptionId();
    const noStored = await strava.handleStravaWebhookEvent(
      {
        object_type: "activity",
        object_id: 777,
        aspect_type: "create",
        owner_id: 555,
        subscription_id: 501,
      },
      { fetchImpl },
    );
    expect(noStored).toMatchObject({ ok: true, handled: false, action: "ignored" });
    expect(calls).toBe(0);
  });

  it("removes tokens and identity mapping only when Strava confirms the token was revoked", async () => {
    await connectForWebhook();
    expect(await strava.getStravaIntegrationRow()).not.toBeNull();
    expect(strava.findUserIdByExternalIdentity("strava", "555")).toBe(USER_ID);

    const fetchImpl = makeFetch((url) => {
      expect(url.pathname).toBe("/api/v3/athlete");
      return jsonResponse({ message: "Authorization Error" }, 401);
    });
    const result = await strava.handleStravaWebhookEvent(
      {
        object_type: "athlete",
        object_id: 555,
        aspect_type: "update",
        owner_id: 555,
        subscription_id: 501,
        updates: { authorized: "false" },
      },
      { fetchImpl },
    );
    expect(result).toMatchObject({ ok: true, handled: true, action: "deauthorized" });
    expect(await strava.getStravaIntegrationRow()).toBeNull();
    expect(strava.findUserIdByExternalIdentity("strava", "555")).toBeNull();
  });

  it("ignores a deauthorization event when Strava still accepts the token", async () => {
    await connectForWebhook();
    for (const response of [
      () => jsonResponse({ id: 555 }),
      () => jsonResponse({ error: "unavailable" }, 500),
      () => Promise.reject(new Error("network down")),
    ]) {
      const fetchImpl = makeFetch(response);
      const result = await strava.handleStravaWebhookEvent(
        {
          object_type: "athlete",
          object_id: 555,
          aspect_type: "update",
          owner_id: 555,
          subscription_id: 501,
          updates: { authorized: "false" },
        },
        { fetchImpl },
      );
      expect(result).toMatchObject({ ok: true, handled: false, action: "ignored" });
      expect(await strava.getStravaIntegrationRow()).not.toBeNull();
      expect(strava.findUserIdByExternalIdentity("strava", "555")).toBe(USER_ID);
    }
  });
});

describe("webhook route", () => {
  it("returns 200 ignored for an event with a mismatched subscription id", async () => {
    await strava.saveStravaTokens({
      access_token: "valid-access",
      refresh_token: "valid-refresh",
      expires_at: Math.floor(Date.now() / 1000) + 3600,
    });
    await strava.updateStravaSettings({ athleteId: "555", athleteName: "Test Athlete" });
    strava.saveExternalIdentity({
      provider: "strava",
      externalId: "555",
      userId: USER_ID,
    });
    const route = await import("@/app/api/integrations/strava/webhook/route");
    const response = await route.POST(
      new Request("http://localhost/api/integrations/strava/webhook", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.9" },
        body: JSON.stringify({
          object_type: "athlete",
          object_id: 555,
          aspect_type: "update",
          owner_id: 555,
          subscription_id: 999,
          updates: { authorized: "false" },
        }),
      }),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, handled: false, action: "ignored" });
    expect(await strava.getStravaIntegrationRow()).not.toBeNull();
  });

  it("rate limits webhook POSTs per IP with 429", async () => {
    const route = await import("@/app/api/integrations/strava/webhook/route");
    const body = JSON.stringify({
      object_type: "activity",
      object_id: 1,
      aspect_type: "create",
      owner_id: 2,
      subscription_id: 501,
    });
    for (let i = 0; i < 120; i += 1) {
      const response = await route.POST(
        new Request("http://localhost/api/integrations/strava/webhook", {
          method: "POST",
          headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.10" },
          body,
        }),
      );
      expect(response.status).toBe(200);
    }
    const blocked = await route.POST(
      new Request("http://localhost/api/integrations/strava/webhook", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.10" },
        body,
      }),
    );
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
  });
});

describe("sync, subscription and disconnect", () => {
  it("imports activities after the last synced time and keeps the cursor", async () => {
    const now = new Date("2026-12-22T00:00:00Z");
    await strava.saveStravaTokens({
      access_token: "valid-access",
      refresh_token: "valid-refresh",
      expires_at: Math.floor(now.getTime() / 1000) + 3600,
    });
    const seenAfters: string[] = [];
    const fetchImpl = makeFetch((url) => {
      seenAfters.push(url.searchParams.get("after") ?? "");
      return jsonResponse([rawActivity({ id: 80001 })]);
    });

    const first = await strava.syncStrava({ initial: true, now, fetchImpl });
    expect(first).toMatchObject({ ok: true, imported: 1, updated: 0 });
    const expectedInitial = Math.floor((now.getTime() - 30 * 86_400_000) / 1000);
    expect(Number(seenAfters[0])).toBe(expectedInitial);
    expect((await strava.getStravaSettings()).lastSyncAt).toBe(now.toISOString());
    expect(legacyClient.db.select().from(schema.workouts).all()).toHaveLength(1);

    const second = await strava.syncStrava({
      now: new Date("2026-12-22T00:30:00Z"),
      fetchImpl,
    });
    expect(second).toMatchObject({ ok: true, imported: 0, updated: 1 });
    expect(Number(seenAfters[1])).toBe(Math.floor(now.getTime() / 1000));
    expect(legacyClient.db.select().from(schema.workouts).all()).toHaveLength(1);
    expect(legacyClient.db.select().from(schema.externalActivities).all()).toHaveLength(1);
  });

  it("skips cleanly when Strava is not configured or connected", async () => {
    const skipped = await strava.syncStrava();
    expect(skipped).toMatchObject({ ok: false, skipped: true });
  });

  it("creates the webhook subscription once when APP_URL is https", async () => {
    const previousAppUrl = process.env.APP_URL;
    process.env.APP_URL = "https://lifevels.example.com";
    try {
      const calls: Array<{ method: string; url: string; body: string }> = [];
      let existing: unknown[] = [];
      const fetchImpl = makeFetch((url, init) => {
        const method = init?.method ?? "GET";
        calls.push({ method, url: url.toString(), body: String(init?.body ?? "") });
        if (method === "GET") return jsonResponse(existing);
        return jsonResponse({ id: 42 }, 201);
      });

      const created = await strava.ensureStravaSubscription(fetchImpl);
      expect(created).toMatchObject({ ok: true, action: "created" });
      expect(calls).toHaveLength(2);
      const post = calls.find((call) => call.method === "POST");
      expect(post?.body).toContain(
        "https://lifevels.example.com/api/integrations/strava/webhook",
      );
      expect(post?.body).toContain("test-verify-token");
      expect(strava.getStoredStravaSubscriptionId()).toBe("42");

      existing = [{ id: 43 }];
      const exists = await strava.ensureStravaSubscription(fetchImpl);
      expect(exists).toMatchObject({ ok: true, action: "exists" });
      expect(strava.getStoredStravaSubscriptionId()).toBe("43");
    } finally {
      if (previousAppUrl === undefined) delete process.env.APP_URL;
      else process.env.APP_URL = previousAppUrl;
    }
  });

  it("requires APP_URL https for the webhook subscription", async () => {
    const result = await strava.ensureStravaSubscription();
    expect(result).toMatchObject({ ok: false, skipped: true });
  });

  it("disconnects with or without keeping imported workouts", async () => {
    await strava.saveStravaTokens({
      access_token: "valid-access",
      refresh_token: "valid-refresh",
      expires_at: Math.floor(Date.now() / 1000) + 3600,
    });
    await strava.updateStravaSettings({ athleteId: "555" });
    strava.saveExternalIdentity({
      provider: "strava",
      externalId: "555",
      userId: USER_ID,
    });
    const activity = strava.normalizeStravaActivity(rawActivity({ id: 81001 }));
    await strava.importStravaActivity(activity!);

    const kept = await strava.disconnectStrava({ keepImported: true, userId: USER_ID });
    expect(kept.removedImports).toBe(0);
    expect(await strava.getStravaIntegrationRow()).toBeNull();
    expect(strava.findUserIdByExternalIdentity("strava", "555")).toBeNull();
    expect(legacyClient.db.select().from(schema.externalActivities).all()).toHaveLength(1);
    expect(legacyClient.db.select().from(schema.workouts).all()).toHaveLength(1);

    await strava.saveStravaTokens({
      access_token: "valid-access",
      refresh_token: "valid-refresh",
      expires_at: Math.floor(Date.now() / 1000) + 3600,
    });
    const removed = await strava.disconnectStrava({ keepImported: false, userId: USER_ID });
    expect(removed.removedImports).toBe(1);
    expect(legacyClient.db.select().from(schema.externalActivities).all()).toHaveLength(0);
    expect(legacyClient.db.select().from(schema.workouts).all()).toHaveLength(0);
    const remainingXp = legacyClient.db
      .select()
      .from(schema.xpEvents)
      .all()
      .filter((row) => row.sourceId === "strava:81001");
    expect(remainingXp).toHaveLength(0);
  });
});

describe("imported workout lookup", () => {
  it("returns only imported workout ids for the badge endpoint", async () => {
    const activity = strava.normalizeStravaActivity(rawActivity({ id: 82001 }));
    const result = await strava.importStravaActivity(activity!);
    const ids = await strava.getStravaImportedWorkoutIds([result.workoutId!, "not-imported"]);
    expect(ids).toEqual([result.workoutId]);
  });

  it("keeps external activities scoped by provider and external id", async () => {
    const activity = strava.normalizeStravaActivity(rawActivity({ id: 83001 }));
    await strava.importStravaActivity(activity!);
    const row = legacyClient.db
      .select()
      .from(schema.externalActivities)
      .where(eq(schema.externalActivities.externalId, "83001"))
      .get();
    expect(row?.provider).toBe("strava");
  });
});

describe("webhook rate limit", () => {
  it("allows 120 events per minute per IP then blocks with a retry delay", () => {
    const start = 1_000_000;
    for (let i = 0; i < 120; i += 1) {
      expect(strava.checkStravaWebhookRateLimit("203.0.113.5", start).allowed).toBe(true);
    }
    const blocked = strava.checkStravaWebhookRateLimit("203.0.113.5", start + 1);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
    expect(strava.checkStravaWebhookRateLimit("198.51.100.7", start + 1).allowed).toBe(true);
    expect(strava.checkStravaWebhookRateLimit("203.0.113.5", start + 60_001).allowed).toBe(true);
  });

  it("reads the first forwarded client IP", () => {
    expect(
      strava.getWebhookClientIp(
        new Headers({ "x-forwarded-for": "203.0.113.5, 10.0.0.1" }),
      ),
    ).toBe("203.0.113.5");
    expect(strava.getWebhookClientIp(new Headers({ "x-real-ip": "198.51.100.7" }))).toBe(
      "198.51.100.7",
    );
    expect(strava.getWebhookClientIp(new Headers())).toBe("unknown");
  });
});
