import crypto from "node:crypto";
import { z } from "zod";
import { GMAIL_SCOPE, getGmailEnv } from "./config";
import type { GmailTokens } from "./store";

export type FetchLike = (input: string | URL, init?: RequestInit) => Promise<Response>;

export class GmailOAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GmailOAuthError";
  }
}

export class GmailRevokedError extends Error {
  constructor(message = "Gmail access was revoked.") {
    super(message);
    this.name = "GmailRevokedError";
  }
}

export class GmailReconnectRequiredError extends Error {
  constructor(message = "Gmail needs to be reconnected.") {
    super(message);
    this.name = "GmailReconnectRequiredError";
  }
}

export class GmailApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "GmailApiError";
    this.status = status;
  }
}

const tokenResponseSchema = z
  .object({
    access_token: z.string().min(1),
    refresh_token: z.string().min(1).nullable().optional(),
    expires_in: z.coerce.number().positive().optional(),
    expiry_date: z.coerce.number().optional(),
    scope: z.string().optional(),
    token_type: z.string().nullable().optional(),
  })
  .passthrough();

const messageListSchema = z
  .object({
    messages: z
      .array(
        z
          .object({ id: z.string().min(1), threadId: z.string().optional() })
          .passthrough(),
      )
      .optional(),
    nextPageToken: z.string().optional(),
  })
  .passthrough();

const profileSchema = z.object({ emailAddress: z.string().optional() }).passthrough();

const messageSchema = z
  .object({
    id: z.string().min(1),
    internalDate: z.union([z.string(), z.number()]).optional(),
    snippet: z.string().optional(),
    payload: z
      .object({
        mimeType: z.string().optional(),
        headers: z
          .array(z.object({ name: z.string(), value: z.string() }).passthrough())
          .optional(),
        body: z.object({ data: z.string().optional() }).passthrough().optional(),
        parts: z.array(z.any()).optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

export type GmailAlertMessage = {
  id: string;
  from: string;
  subject: string;
  body: string;
  receivedAt: Date;
};

export function createPkcePair(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = crypto.randomBytes(48).toString("base64url");
  const codeChallenge = crypto.createHash("sha256").update(codeVerifier).digest("base64url");
  return { codeVerifier, codeChallenge };
}

export function buildGmailAuthUrl(input: {
  state: string;
  codeChallenge: string;
  redirectUri: string;
}): string {
  const env = getGmailEnv();
  if (!env.clientId || !env.clientSecret) throw new GmailOAuthError("Gmail OAuth is not configured.");
  const url = new URL(env.authorizeUrl);
  url.searchParams.set("client_id", env.clientId);
  url.searchParams.set("redirect_uri", input.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", GMAIL_SCOPE);
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("include_granted_scopes", "false");
  url.searchParams.set("state", input.state);
  url.searchParams.set("code_challenge", input.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  return url.toString();
}

async function requestToken(
  body: Record<string, string>,
  fetchImpl: FetchLike,
  now: number,
): Promise<GmailTokens> {
  const env = getGmailEnv();
  if (!env.clientId || !env.clientSecret) throw new GmailOAuthError("Gmail OAuth is not configured.");
  const response = await fetchImpl(`${env.oauthBase}/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({
      client_id: env.clientId,
      client_secret: env.clientSecret,
      ...body,
    }).toString(),
    cache: "no-store",
  });
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  if (!response.ok) {
    const errorCode =
      payload && typeof payload === "object" && "error" in payload
        ? String((payload as { error?: unknown }).error ?? "")
        : "";
    if (
      response.status === 400 ||
      response.status === 401 ||
      response.status === 403
    ) {
      if (/invalid_grant|revoked|invalid_token|unauthorized/i.test(errorCode)) {
        throw new GmailRevokedError("Gmail access was revoked. Reconnect Gmail.");
      }
    }
    throw new GmailOAuthError(`Gmail token request failed (${response.status}).`);
  }
  const parsed = tokenResponseSchema.safeParse(payload);
  if (!parsed.success) throw new GmailOAuthError("Gmail returned an unexpected token response.");
  const data = parsed.data;
  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token ?? null,
    expiry_date: data.expiry_date ?? now + (data.expires_in ?? 3600) * 1000,
    ...(data.scope ? { scope: data.scope } : {}),
    ...(data.token_type ? { token_type: data.token_type } : {}),
  };
}

export async function exchangeGmailCode(input: {
  code: string;
  codeVerifier: string;
  redirectUri: string;
  fetchImpl?: FetchLike;
  now?: number;
}): Promise<GmailTokens> {
  return requestToken(
    {
      grant_type: "authorization_code",
      code: input.code,
      code_verifier: input.codeVerifier,
      redirect_uri: input.redirectUri,
    },
    input.fetchImpl ?? fetch,
    input.now ?? Date.now(),
  );
}

export async function refreshGmailAccessToken(
  refreshToken: string,
  fetchImpl: FetchLike = fetch,
  now: number = Date.now(),
): Promise<GmailTokens> {
  return requestToken(
    { grant_type: "refresh_token", refresh_token: refreshToken },
    fetchImpl,
    now,
  );
}

async function gmailApiRequest<T>(
  path: string,
  accessToken: string,
  fetchImpl: FetchLike,
  schema: z.ZodType<T>,
): Promise<T> {
  const env = getGmailEnv();
  const response = await fetchImpl(`${env.apiBase}${path}`, {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
    cache: "no-store",
  });
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  if (!response.ok) {
    const errorCode =
      payload && typeof payload === "object" && "error" in payload
        ? (payload as { error?: unknown }).error
        : null;
    const message =
      errorCode && typeof errorCode === "object" && "message" in errorCode
        ? String((errorCode as { message?: unknown }).message ?? "")
        : "";
    throw new GmailApiError(
      response.status,
      `Gmail API request failed (${response.status})${message ? `: ${message.slice(0, 120)}` : ""}.`,
    );
  }
  const parsed = schema.safeParse(payload);
  if (!parsed.success) throw new GmailApiError(response.status, "Gmail returned an unexpected response.");
  return parsed.data;
}

export async function listGmailMessageIds(
  accessToken: string,
  query: string,
  fetchImpl: FetchLike = fetch,
): Promise<string[]> {
  const ids: string[] = [];
  const seen = new Set<string>();
  let pageToken: string | undefined;
  let pages = 0;
  do {
    const params = new URLSearchParams({
      maxResults: "100",
      q: query,
    });
    if (pageToken) params.set("pageToken", pageToken);
    const data = await gmailApiRequest(
      `/gmail/v1/users/me/messages?${params.toString()}`,
      accessToken,
      fetchImpl,
      messageListSchema,
    );
    for (const message of data.messages ?? []) {
      if (seen.has(message.id)) continue;
      seen.add(message.id);
      ids.push(message.id);
    }
    pageToken = data.nextPageToken;
    pages += 1;
  } while (pageToken && pages < 10);
  return ids;
}

export async function fetchGmailProfileEmail(
  accessToken: string,
  fetchImpl: FetchLike = fetch,
): Promise<string | null> {
  const data = await gmailApiRequest(
    "/gmail/v1/users/me/profile",
    accessToken,
    fetchImpl,
    profileSchema,
  );
  return data.emailAddress?.trim() || null;
}

function decodeBody(data: string | undefined): string {
  if (!data) return "";
  try {
    return Buffer.from(data, "base64url").toString("utf8");
  } catch {
    return "";
  }
}

function stripHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function collectBodyText(part: Record<string, unknown>, texts: string[], html: string[]): void {
  const mimeType = typeof part.mimeType === "string" ? part.mimeType.toLowerCase() : "";
  const body = part.body as { data?: string } | undefined;
  const data = body?.data;
  if (data) {
    if (mimeType === "text/plain") texts.push(decodeBody(data));
    else if (mimeType === "text/html") html.push(decodeBody(data));
  }
  const parts = part.parts;
  if (Array.isArray(parts)) {
    for (const child of parts) {
      if (child && typeof child === "object") {
        collectBodyText(child as Record<string, unknown>, texts, html);
      }
    }
  }
}

export function extractSenderAddress(fromHeader: string): string {
  const match = /[^\s<>"@]+@[^\s<>"@]+/.exec(fromHeader);
  return (match ? match[0] : fromHeader).trim().toLowerCase();
}

function headerValue(
  headers: Array<{ name: string; value: string }> | undefined,
  name: string,
): string {
  return (
    headers?.find((header) => header.name.toLowerCase() === name.toLowerCase())?.value?.trim() ??
    ""
  );
}

export async function getGmailMessage(
  accessToken: string,
  id: string,
  fetchImpl: FetchLike = fetch,
  now: Date = new Date(),
): Promise<GmailAlertMessage> {
  const raw = await gmailApiRequest(
    `/gmail/v1/users/me/messages/${encodeURIComponent(id)}?format=full`,
    accessToken,
    fetchImpl,
    messageSchema,
  );
  const payload = raw.payload ?? {};
  const headers = payload.headers;
  const fromHeader = headerValue(headers, "From");
  const subject = headerValue(headers, "Subject");
  const dateHeader = headerValue(headers, "Date");
  const texts: string[] = [];
  const html: string[] = [];
  collectBodyText(payload as Record<string, unknown>, texts, html);
  const body = (
    texts.join("\n").trim() ||
    (html.length > 0 ? stripHtml(html.join("\n")) : raw.snippet?.trim() || "")
  ).slice(0, 200_000);

  let receivedAt = now;
  const internal = Number(raw.internalDate);
  if (Number.isFinite(internal) && internal > 0) {
    receivedAt = new Date(internal);
  } else if (dateHeader) {
    const parsed = new Date(dateHeader);
    if (!Number.isNaN(parsed.getTime())) receivedAt = parsed;
  }
  return {
    id: raw.id ?? id,
    from: extractSenderAddress(fromHeader || "unknown"),
    subject: subject.slice(0, 500),
    body,
    receivedAt,
  };
}
