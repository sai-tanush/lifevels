import path from "node:path";
import Database from "better-sqlite3";
import { expect, test } from "@playwright/test";
import { waitForHydrated } from "./helpers";

const DB_PATH = path.resolve(process.cwd(), process.env.DATABASE_PATH?.trim() || "./data/e2e.db");
const SYSTEM_DB_PATH = process.env.SYSTEM_DATABASE_PATH?.trim()
  ? path.resolve(process.cwd(), process.env.SYSTEM_DATABASE_PATH.trim())
  : DB_PATH.replace(/\.db$/i, ".system.db");

function withSystemDb<T>(fn: (sqlite: Database.Database) => T): T {
  const sqlite = new Database(SYSTEM_DB_PATH);
  try {
    sqlite.pragma("busy_timeout = 5000");
    return fn(sqlite);
  } finally {
    sqlite.close();
  }
}

function ownerRow(): { id: string; email: string } {
  return withSystemDb((sqlite) => {
    const row = sqlite
      .prepare("select id, email from users where role = 'owner' order by created_at limit 1")
      .get() as { id: string; email: string } | undefined;
    if (!row) throw new Error("Owner account is missing from the e2e system database.");
    return row;
  });
}

type SavedCredential = {
  user_id: string;
  password_hash: string;
  created_at: number;
  updated_at: number;
};

test("owner without a stored password sees Confirm with Google and the start link", async ({
  page,
  baseURL,
}) => {
  const owner = ownerRow();
  const savedCredential = withSystemDb((sqlite) => {
    const row =
      (sqlite
        .prepare(
          "select user_id, password_hash, created_at, updated_at from user_credentials where user_id = ?",
        )
        .get(owner.id) as SavedCredential | undefined) ?? null;
    sqlite.prepare("delete from user_credentials where user_id = ?").run(owner.id);
    return row;
  });

  try {
    await page.context().clearCookies({ name: "lifevels_admin_reauth" });
    await page.goto(`/admin/users/${owner.id}`);
    await waitForHydrated(page);

    await page.getByTestId("admin-delete-reauth").click();
    const sheet = page.getByRole("dialog");
    await expect(sheet).toBeVisible();

    // Both options are possible here (configured owner password and Google).
    await expect(sheet.getByLabel("Password", { exact: true })).toBeVisible();
    const googleLink = sheet.getByRole("link", { name: "Confirm with Google" });
    await expect(googleLink).toBeVisible();

    const href = await googleLink.getAttribute("href");
    expect(href).toBeTruthy();
    const link = new URL(href!, baseURL!);
    expect(link.pathname).toBe("/api/auth/google");
    expect(link.searchParams.get("reauth")).toBe("1");
    expect(link.searchParams.get("next")).toBe(`/admin/users/${owner.id}`);

    // The start route forces re-authentication and stops before Google.
    const started = await page.request.get(link.toString(), { maxRedirects: 0 });
    expect([302, 303, 307, 308]).toContain(started.status());
    const location = started.headers()["location"];
    expect(location).toBeTruthy();
    const googleUrl = new URL(location!);
    expect(`${googleUrl.origin}${googleUrl.pathname}`).toBe(
      "https://accounts.google.com/o/oauth2/v2/auth",
    );
    expect(googleUrl.searchParams.get("prompt")).toBe("login");
    expect(googleUrl.searchParams.get("state")).toBeTruthy();
    expect(googleUrl.searchParams.get("code_challenge_method")).toBe("S256");
  } finally {
    if (savedCredential) {
      const credential = savedCredential;
      withSystemDb((sqlite) => {
        sqlite
          .prepare(
            `insert into user_credentials (user_id, password_hash, created_at, updated_at)
             values (?, ?, ?, ?)
             on conflict(user_id) do update set
               password_hash = excluded.password_hash,
               created_at = excluded.created_at,
               updated_at = excluded.updated_at`,
          )
          .run(
            credential.user_id,
            credential.password_hash,
            credential.created_at,
            credential.updated_at,
          );
      });
    }
  }
});
