import http from "node:http";
import { GMAIL_SCOPE } from "./config";

export type FakeGmailMessage = {
  id: string;
  from: string;
  subject: string;
  body: string;
  receivedAt: number;
};

export type FakeGmailState = {
  messages: FakeGmailMessage[];
  validAccessTokens: Set<string>;
  validRefreshTokens: Set<string>;
  revoked: boolean;
  rejectNextApiWith401: boolean;
  tokenRequests: string[];
  lastCodeVerifier: string | null;
  listQueries: string[];
  messageGets: string[];
  profileGets: number;
  authorizeRequests: string[];
  accessCounter: number;
  refreshCounter: number;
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

function bearer(request: http.IncomingMessage): string {
  const header = request.headers.authorization ?? "";
  return header.replace(/^Bearer\s+/i, "").trim();
}

export async function startFakeGmailServer(): Promise<{
  baseUrl: string;
  state: FakeGmailState;
  close: () => Promise<void>;
}> {
  const state: FakeGmailState = {
    messages: [],
    validAccessTokens: new Set(),
    validRefreshTokens: new Set(),
    revoked: false,
    rejectNextApiWith401: false,
    tokenRequests: [],
    lastCodeVerifier: null,
    listQueries: [],
    messageGets: [],
    profileGets: 0,
    authorizeRequests: [],
    accessCounter: 0,
    refreshCounter: 0,
  };

  const server = http.createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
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
      target.searchParams.set("code", "fake-code");
      target.searchParams.set("state", url.searchParams.get("state") ?? "");
      response.writeHead(302, { Location: target.toString() });
      response.end();
      return;
    }

    if (request.method === "POST" && url.pathname === "/token") {
      const body = new URLSearchParams(await readBody(request));
      const grantType = body.get("grant_type") ?? "";
      state.tokenRequests.push(grantType);
      if (state.revoked) {
        send(400, { error: "invalid_grant" });
        return;
      }
      if (grantType === "authorization_code") {
        if (!body.get("code")) {
          send(400, { error: "invalid_request" });
          return;
        }
        state.lastCodeVerifier = body.get("code_verifier");
        state.accessCounter += 1;
        state.refreshCounter += 1;
        const accessToken = `access-${state.accessCounter}`;
        const refreshToken = `refresh-${state.refreshCounter}`;
        state.validAccessTokens.add(accessToken);
        state.validRefreshTokens.add(refreshToken);
        send(200, {
          access_token: accessToken,
          refresh_token: refreshToken,
          expires_in: 3600,
          scope: GMAIL_SCOPE,
          token_type: "Bearer",
        });
        return;
      }
      if (grantType === "refresh_token") {
        const refreshToken = body.get("refresh_token") ?? "";
        if (!state.validRefreshTokens.has(refreshToken)) {
          send(400, { error: "invalid_grant" });
          return;
        }
        state.accessCounter += 1;
        const accessToken = `access-${state.accessCounter}`;
        state.validAccessTokens.add(accessToken);
        send(200, {
          access_token: accessToken,
          expires_in: 3600,
          scope: GMAIL_SCOPE,
          token_type: "Bearer",
        });
        return;
      }
      send(400, { error: "unsupported_grant_type" });
      return;
    }

    if (url.pathname.startsWith("/gmail/v1/users/me/")) {
      if (state.rejectNextApiWith401) {
        state.rejectNextApiWith401 = false;
        send(401, { error: { code: 401, message: "Invalid Credentials" } });
        return;
      }
      const token = bearer(request);
      if (state.revoked || !state.validAccessTokens.has(token)) {
        send(401, { error: { code: 401, message: "Invalid Credentials" } });
        return;
      }
      if (request.method === "GET" && url.pathname === "/gmail/v1/users/me/profile") {
        state.profileGets += 1;
        send(200, { emailAddress: "owner@example.test" });
        return;
      }
      if (request.method === "GET" && url.pathname === "/gmail/v1/users/me/messages") {
        state.listQueries.push(url.searchParams.get("q") ?? "");
        send(200, { messages: state.messages.map((message) => ({ id: message.id })) });
        return;
      }
      const messageMatch = /^\/gmail\/v1\/users\/me\/messages\/([^/]+)$/.exec(url.pathname);
      if (request.method === "GET" && messageMatch) {
        const id = decodeURIComponent(messageMatch[1]);
        state.messageGets.push(id);
        const message = state.messages.find((item) => item.id === id);
        if (!message) {
          send(404, { error: { code: 404, message: "Requested entity was not found." } });
          return;
        }
        const encoded = Buffer.from(message.body, "utf8").toString("base64url");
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
            body: { data: encoded, size: message.body.length },
          },
        });
        return;
      }
    }

    send(404, { error: "not found" });
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    state,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}
