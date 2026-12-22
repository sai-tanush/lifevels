import { randomUUID } from "node:crypto";
import http from "node:http";
import { expect, test } from "@playwright/test";
import { todayISO, uniqueName, withE2eDb } from "./helpers";

const FAKE_PORT = 4892;
const FAKE_BASE = `http://127.0.0.1:${FAKE_PORT}`;

type FakeMessage = {
  id: string;
  from: string;
  subject: string;
  body: string;
  receivedAt: number;
};

function readBody(request: http.IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    let body = "";
    request.on("data", (chunk) => {
      body += String(chunk);
    });
    request.on("end", () => resolve(body));
  });
}

async function startFakeGmail(messages: FakeMessage[]) {
  const validAccessTokens = new Set<string>();
  const validRefreshTokens = new Set<string>();
  const state = {
    messages,
    listQueries: [] as string[],
    messageGets: [] as string[],
    authorizeRequests: [] as string[],
    tokenRequests: [] as string[],
    accessCounter: 0,
  };

  const server = http.createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", FAKE_BASE);
    const send = (status: number, body: unknown) => {
      response.writeHead(status, { "Content-Type": "application/json" });
      response.end(JSON.stringify(body));
    };

    if (request.method === "GET" && url.pathname === "/o/oauth2/v2/auth") {
      state.authorizeRequests.push(url.search);
      const redirectUri = url.searchParams.get("redirect_uri");
      if (!redirectUri) {
        send(400, { error: "missing redirect_uri" });
        return;
      }
      const target = new URL(redirectUri);
      target.searchParams.set("code", "e2e-code");
      target.searchParams.set("state", url.searchParams.get("state") ?? "");
      response.writeHead(302, { Location: target.toString() });
      response.end();
      return;
    }

    if (request.method === "POST" && url.pathname === "/token") {
      const body = new URLSearchParams(await readBody(request));
      const grantType = body.get("grant_type") ?? "";
      state.tokenRequests.push(grantType);
      if (grantType === "authorization_code") {
        state.accessCounter += 1;
        const accessToken = `e2e-access-${state.accessCounter}`;
        validAccessTokens.add(accessToken);
        validRefreshTokens.add("e2e-refresh");
        send(200, {
          access_token: accessToken,
          refresh_token: "e2e-refresh",
          expires_in: 3600,
          scope: "https://www.googleapis.com/auth/gmail.readonly",
          token_type: "Bearer",
        });
        return;
      }
      if (grantType === "refresh_token") {
        if (!validRefreshTokens.has(body.get("refresh_token") ?? "")) {
          send(400, { error: "invalid_grant" });
          return;
        }
        state.accessCounter += 1;
        const accessToken = `e2e-access-${state.accessCounter}`;
        validAccessTokens.add(accessToken);
        send(200, {
          access_token: accessToken,
          expires_in: 3600,
          scope: "https://www.googleapis.com/auth/gmail.readonly",
          token_type: "Bearer",
        });
        return;
      }
      send(400, { error: "unsupported_grant_type" });
      return;
    }

    if (url.pathname.startsWith("/gmail/v1/users/me/")) {
      const token = (request.headers.authorization ?? "").replace(/^Bearer\s+/i, "").trim();
      if (!validAccessTokens.has(token)) {
        send(401, { error: { code: 401, message: "Invalid Credentials" } });
        return;
      }
      if (url.pathname === "/gmail/v1/users/me/profile") {
        send(200, { emailAddress: "owner@example.test" });
        return;
      }
      if (url.pathname === "/gmail/v1/users/me/messages") {
        state.listQueries.push(url.searchParams.get("q") ?? "");
        send(200, { messages: state.messages.map((message) => ({ id: message.id })) });
        return;
      }
      const match = /^\/gmail\/v1\/users\/me\/messages\/([^/]+)$/.exec(url.pathname);
      if (match) {
        const id = decodeURIComponent(match[1]);
        state.messageGets.push(id);
        const message = state.messages.find((item) => item.id === id);
        if (!message) {
          send(404, { error: { code: 404, message: "Not found" } });
          return;
        }
        send(200, {
          id: message.id,
          internalDate: String(message.receivedAt),
          snippet: message.body.slice(0, 120),
          payload: {
            mimeType: "text/plain",
            headers: [
              { name: "From", value: message.from },
              { name: "Subject", value: message.subject },
              { name: "Date", value: new Date(message.receivedAt).toUTCString() },
            ],
            body: {
              data: Buffer.from(message.body, "utf8").toString("base64url"),
              size: message.body.length,
            },
          },
        });
        return;
      }
    }
    send(404, { error: "not found" });
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(FAKE_PORT, "127.0.0.1", () => resolve());
  });

  return {
    state,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}

function createAlertAccount(options: {
  name: string;
  type: "savings" | "credit_card";
  last4: string;
  openingBalancePaise: number;
}): { id: string; name: string } {
  const id = `e2e-gmail-${randomUUID()}`;
  withE2eDb((sqlite) => {
    sqlite
      .prepare(
        `insert into fin_accounts
          (id, name, type, institution, last4, opening_balance_paise, opening_date, color, archived, sort_order)
         values (?, ?, ?, ?, ?, ?, ?, ?, 0, 0)`,
      )
      .run(
        id,
        options.name,
        options.type,
        "Synthetic Bank",
        options.last4,
        options.openingBalancePaise,
        todayISO(),
        options.type === "credit_card" ? "red" : "blue",
      );
  });
  return { id, name: options.name };
}

function dmy(iso: string): string {
  const [year, month, day] = iso.split("-");
  return `${day}-${month}-${year}`;
}

test("connects Gmail against the fake server, reviews alerts and turns them into transactions and transfers", async ({
  page,
}) => {
  const tag = uniqueName("Gmail");
  const today = todayISO();
  const dateText = dmy(today);
  const hdfc = createAlertAccount({
    name: `${tag} Savings`,
    type: "savings",
    last4: "8642",
    openingBalancePaise: 5_000_000,
  });
  const card = createAlertAccount({
    name: `${tag} Card`,
    type: "credit_card",
    last4: "9753",
    openingBalancePaise: 0,
  });

  const now = Date.now();
  const messages: FakeMessage[] = [
    {
      id: "e2e-gmail-upi",
      from: "alerts@hdfcbank.net",
      subject: "Alert: Rs.450.00 debited from your HDFC Bank A/c XX8642",
      body: `Dear Customer, Rs.450.00 is debited from your account XX8642 on ${dateText}. UPI/P2M/123456789012/SYNTHETIC CAFE/syntheticcafe@icici. Available Balance: Rs.12,345.67.`,
      receivedAt: now,
    },
    {
      id: "e2e-gmail-books",
      from: "alerts@hdfcbank.net",
      subject: "Alert: Rs.199.00 debited from your HDFC Bank A/c XX8642",
      body: `Dear Customer, Rs.199.00 is debited from your account XX8642 on ${dateText}. UPI/P2M/123456789013/SYNTHETIC BOOKS/syntheticbooks@icici. Available Balance: Rs.12,000.00.`,
      receivedAt: now + 1000,
    },
    {
      id: "e2e-gmail-cardbill",
      from: "alerts@hdfcbank.net",
      subject: "Alert: Rs.5,000.00 debited from your HDFC Bank A/c XX8642",
      body: `Dear Customer, Rs.5,000.00 is debited from your account XX8642 on ${dateText}. UPI/CREDIT CARD PAYMENT 9753/cardpay@axis/9988776655. Ref 9988776655.`,
      receivedAt: now + 2000,
    },
    {
      id: "e2e-gmail-unreadable",
      from: "alerts@hdfcbank.net",
      subject: "Transaction alert from your bank",
      body: "A transaction was debited from your account. Open the app for details.",
      receivedAt: now + 3000,
    },
  ];

  withE2eDb((sqlite) => {
    sqlite.prepare("delete from alert_inbox").run();
    sqlite.prepare("delete from integrations where provider = 'gmail_alerts'").run();
  });

  const fake = await startFakeGmail(messages);
  try {
    await page.goto("/settings/integrations");
    await expect(page.getByRole("heading", { name: "Integrations", level: 1 })).toBeVisible();
    const gmailSection = page.locator("section", {
      has: page.getByRole("heading", { name: "Gmail bank alerts" }),
    });
    await expect(gmailSection).toBeVisible();
    await expect(gmailSection.getByText("Not connected", { exact: true })).toBeVisible();
    await gmailSection.getByText("How to set this up").click();
    await expect(gmailSection.getByText(/api\/integrations\/gmail\/callback/)).toBeVisible();

    await gmailSection.getByRole("link", { name: "Connect Gmail" }).click();
    await expect(page).toHaveURL(/\/settings\/integrations\?success=gmail_connected/);
    await expect(
      page.getByText("Gmail connected. Recent bank alerts are in Finance → Alerts to review."),
    ).toBeVisible();
    await expect(gmailSection.getByText("Connected as owner@example.test")).toBeVisible();
    await expect(gmailSection.getByRole("link", { name: "Review 4 alerts" })).toBeVisible();
    expect(fake.state.authorizeRequests[0]).toContain("gmail.readonly");
    expect(fake.state.authorizeRequests[0]).toContain("code_challenge_method=S256");
    expect(fake.state.listQueries[0]).toContain("from:alerts@hdfcbank.net");
    expect(fake.state.listQueries[0]).toMatch(/after:\d+/);

    await page.goto("/finance/transactions");
    await expect(page.getByRole("heading", { name: "Transactions", level: 1 })).toBeVisible();
    await page.getByRole("link", { name: "Review 4 alerts" }).click();
    await expect(page).toHaveURL(/\/finance\/alerts$/);
    await expect(
      page.getByRole("heading", { name: "Alerts to review", level: 1 }),
    ).toBeVisible();
    await expect(page.getByText("4 pending alerts")).toBeVisible();

    const cafeRow = page.locator("li", { hasText: "syntheticcafe@icici" }).first();
    await expect(cafeRow.locator("select").nth(0)).toHaveValue(hdfc.id);
    await expect(cafeRow.locator("select").nth(1).locator("option:checked")).toHaveText("Food");
    const billRow = page.locator("li", { hasText: "cardpay@axis" }).first();
    await expect(billRow).toContainText("Transfer");
    await expect(billRow).toContainText(card.name);
    const unreadableRow = page
      .locator("li", { hasText: "Transaction alert from your bank" })
      .first();
    await expect(unreadableRow).toContainText("Couldn't read");
    await expect(unreadableRow.getByRole("button", { name: "Accept" })).toHaveCount(0);

    await page.setViewportSize({ width: 390, height: 844 });
    await expect
      .poll(
        () =>
          page.evaluate(
            () => document.documentElement.scrollWidth - window.innerWidth,
          ),
        { timeout: 3_000 },
      )
      .toBeLessThanOrEqual(1);
    await page.setViewportSize({ width: 1280, height: 900 });

    await cafeRow.getByRole("button", { name: "Edit" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByLabel("Category", { exact: true }).selectOption({ label: "Shopping" });
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText("Changes saved.")).toBeVisible();
    await expect(cafeRow.locator("select").nth(1).locator("option:checked")).toHaveText("Shopping");

    await cafeRow.getByRole("button", { name: "Accept" }).click();
    await expect(page.getByText("Transaction added.")).toBeVisible();
    await expect(page.locator("li", { hasText: "syntheticcafe@icici" })).toHaveCount(0);
    await expect(page.getByText("3 pending alerts")).toBeVisible();

    await page.getByRole("button", { name: "Accept all" }).click();
    await expect(page.getByText(/Accepted 2 alerts/)).toBeVisible();
    await expect(page.getByText("1 pending alert")).toBeVisible();
    await expect(
      page.locator("li", { hasText: "Transaction alert from your bank" }).first(),
    ).toBeVisible();

    await page
      .locator("li", { hasText: "Transaction alert from your bank" })
      .first()
      .getByRole("button", { name: "Ignore" })
      .click();
    await expect(page.getByText("Alert ignored.")).toBeVisible();
    await expect(page.getByText("No alerts to review.")).toBeVisible();

    const autoBox = page.getByRole("checkbox", { name: "alerts@hdfcbank.net" });
    await autoBox.check();
    await page.getByRole("button", { name: "Save auto-accept" }).click();
    await expect
      .poll(() =>
        withE2eDb((sqlite) => {
          const row = sqlite
            .prepare("select settings from integrations where provider = 'gmail_alerts'")
            .get() as { settings: string | null } | undefined;
          if (!row?.settings) return false;
          const parsed = JSON.parse(row.settings) as { autoAcceptSenders?: string[] };
          return parsed.autoAcceptSenders?.includes("alerts@hdfcbank.net") ?? false;
        }),
      )
      .toBe(true);

    fake.state.messages.push({
      id: "e2e-gmail-auto",
      from: "alerts@hdfcbank.net",
      subject: "Alert: Rs.99.00 debited from your HDFC Bank A/c XX8642",
      body: `Dear Customer, Rs.99.00 is debited from your account XX8642 on ${dateText}. UPI/P2M/123456789014/SYNTHETIC CAFE/syntheticcafe@icici. Available Balance: Rs.12,000.00.`,
      receivedAt: Date.now() + 4000,
    });
    await page.getByRole("button", { name: "Check now" }).click();
    await expect(page).toHaveURL(/\/finance\/alerts\?synced=1/);
    await expect(
      page.getByText("Gmail checked: 1 alert added, 1 auto-accepted."),
    ).toBeVisible();
    await expect(page.getByText("No alerts to review.")).toBeVisible();

    const dbState = withE2eDb((sqlite) => {
      const txns = sqlite
        .prepare(
          `select t.amount_paise, t.type, t.import_key, c.name as category, t.note
           from transactions t
           left join fin_categories c on c.id = t.category_id
           where t.account_id = ?
           order by t.amount_paise`,
        )
        .all(hdfc.id) as Array<{
        amount_paise: number;
        type: string;
        import_key: string | null;
        category: string | null;
        note: string | null;
      }>;
      const transfers = sqlite
        .prepare(
          `select amount_paise, import_key from fin_transfers
           where from_account_id = ? and to_account_id = ?`,
        )
        .all(hdfc.id, card.id) as Array<{ amount_paise: number; import_key: string | null }>;
      const alerts = sqlite
        .prepare(
          "select message_id, status, transaction_id from alert_inbox order by message_id",
        )
        .all() as Array<{ message_id: string; status: string; transaction_id: string | null }>;
      return { txns, transfers, alerts };
    });

    expect(dbState.txns.map((row) => row.amount_paise).sort((a, b) => a - b)).toEqual([
      9_900, 19_900, 45_000,
    ]);
    expect(dbState.txns.every((row) => row.import_key === null)).toBe(true);
    expect(dbState.txns.every((row) => row.type === "expense")).toBe(true);
    expect(dbState.txns.find((row) => row.amount_paise === 45_000)).toMatchObject({
      category: "Shopping",
    });
    expect(dbState.txns.find((row) => row.amount_paise === 45_000)?.note).toContain(
      "syntheticcafe@icici",
    );
    expect(dbState.transfers).toEqual([{ amount_paise: 500_000, import_key: null }]);
    expect(dbState.alerts).toHaveLength(5);
    expect(dbState.alerts.find((row) => row.message_id === "e2e-gmail-unreadable")).toMatchObject({
      status: "ignored",
      transaction_id: null,
    });
    expect(
      dbState.alerts
        .filter((row) => row.message_id !== "e2e-gmail-unreadable")
        .every((row) => row.status === "accepted" && Boolean(row.transaction_id)),
    ).toBe(true);

    await page.goto("/settings/integrations");
    const settingsGmail = page.locator("section", {
      has: page.getByRole("heading", { name: "Gmail bank alerts" }),
    });
    await expect(settingsGmail.getByText("Connected as owner@example.test")).toBeVisible();
    await expect(settingsGmail.getByLabel("Alert sender addresses")).toHaveValue(
      /alerts@hdfcbank\.net/,
    );
    await expect(
      settingsGmail.getByRole("checkbox", { name: "alerts@hdfcbank.net" }),
    ).toBeChecked();
  } finally {
    await fake.close();
    withE2eDb((sqlite) => {
      sqlite.prepare("delete from alert_inbox").run();
      sqlite.prepare("delete from integrations where provider = 'gmail_alerts'").run();
      sqlite.prepare("delete from transactions where account_id in (?, ?)").run(hdfc.id, card.id);
      sqlite
        .prepare("delete from fin_transfers where from_account_id in (?, ?) or to_account_id in (?, ?)")
        .run(hdfc.id, card.id, hdfc.id, card.id);
      sqlite.prepare("delete from fin_accounts where id in (?, ?)").run(hdfc.id, card.id);
    });
  }
});
