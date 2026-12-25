import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderEmail } from "../render";
import { sampleVariables } from "../samples";
import type { EmailTemplate } from "../types";
import {
  buildMsg91Payload,
  createMsg91Provider,
  MSG91_TIMEOUT_MS,
  type Msg91Payload,
} from "./msg91";
import { EmailSendError, type RenderedEmail } from "./types";

function rendered(template: EmailTemplate = "verify_email"): RenderedEmail {
  const variables = sampleVariables(template);
  const content = renderEmail(template, variables);
  return {
    to: "jane@example.com",
    subject: content.subject,
    html: content.html,
    text: content.text,
    template,
    variables,
  };
}

const config = {
  authKey: "key-123",
  domain: "lifevels.example.com",
  fromEmail: "no-reply@lifevels.example.com",
  fromName: "Lifevels",
  replyTo: "help@lifevels.example.com",
  templateIds: {
    verify_email: "tpl_verify",
    welcome: "tpl_welcome",
    password_reset: "tpl_reset",
    password_changed: "tpl_changed",
    account_deleted: "tpl_deleted",
    account_deletion_scheduled: "tpl_scheduled",
  },
};

describe("buildMsg91Payload", () => {
  it("maps the contract fields for the MSG91 send API", () => {
    const mail = rendered();
    const payload = buildMsg91Payload(mail, {
      domain: config.domain,
      fromEmail: config.fromEmail,
      fromName: config.fromName,
      replyTo: config.replyTo,
      templateId: "tpl_verify",
    });
    expect(payload).toMatchObject({
      recipients: [
        {
          to: [{ name: "Ari", email: "jane@example.com" }],
          variables: { ...mail.variables, subject: mail.subject },
        },
      ],
      from: { name: "Lifevels", email: "no-reply@lifevels.example.com" },
      domain: "lifevels.example.com",
      template_id: "tpl_verify",
      reply_to: [{ email: "help@lifevels.example.com" }],
    });
    expect(payload.recipients[0].variables.subject).toBe("Confirm your email for Lifevels");
    expect("attachments" in payload).toBe(false);
  });

  it("omits reply_to when not configured", () => {
    const payload = buildMsg91Payload(rendered("welcome"), {
      domain: config.domain,
      fromEmail: config.fromEmail,
      fromName: config.fromName,
      replyTo: "",
      templateId: "tpl_welcome",
    });
    expect("reply_to" in payload).toBe(false);
  });
});

type Handler = (req: http.IncomingMessage, body: string, res: http.ServerResponse) => void;

async function startServer(handler: Handler): Promise<{ base: string; close: () => Promise<void> }> {
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => handler(req, body, res));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    base: `http://127.0.0.1:${port}`,
    close: async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

let closeServer: (() => Promise<void>) | null = null;
let lastBody = "";

afterEach(async () => {
  vi.restoreAllMocks();
  if (closeServer) {
    await closeServer();
    closeServer = null;
  }
  lastBody = "";
});

function envFor(base: string) {
  return {
    MSG91_AUTH_KEY: config.authKey,
    MSG91_EMAIL_DOMAIN: config.domain,
    MSG91_FROM_EMAIL: config.fromEmail,
    MSG91_FROM_NAME: config.fromName,
    MSG91_REPLY_TO: config.replyTo,
    MSG91_API_BASE: base,
    MSG91_TEMPLATE_VERIFY_EMAIL: "tpl_verify",
    MSG91_TEMPLATE_WELCOME: "tpl_welcome",
    MSG91_TEMPLATE_PASSWORD_RESET: "tpl_reset",
    MSG91_TEMPLATE_PASSWORD_CHANGED: "tpl_changed",
    MSG91_TEMPLATE_ACCOUNT_DELETED: "tpl_deleted",
    MSG91_TEMPLATE_ACCOUNT_DELETION_SCHEDULED: "tpl_scheduled",
  };
}

describe("msg91 provider", () => {
  it("sends a verified payload and returns the message id", async () => {
    let seenHeaders: http.IncomingHttpHeaders = {};
    let seenPath = "";
    const server = await startServer((req, body, res) => {
      seenHeaders = req.headers;
      seenPath = req.url ?? "";
      lastBody = body;
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ status: "success", hasError: false, data: { unique_id: "msg-1" } }));
    });
    closeServer = server.close;
    const provider = createMsg91Provider(envFor(server.base));
    const result = await provider.send(rendered());
    expect(result).toEqual({ messageId: "msg-1" });
    expect(seenPath).toBe("/api/v5/email/send");
    expect(seenHeaders.authkey).toBe("key-123");
    expect(seenHeaders.accept).toBe("application/json");
    expect(seenHeaders["content-type"]).toBe("application/json");
    const payload = JSON.parse(lastBody) as Msg91Payload;
    expect(payload.template_id).toBe("tpl_verify");
    expect(payload.recipients[0].to[0].email).toBe("jane@example.com");
  });

  it("treats 401 as non-retryable", async () => {
    const server = await startServer((_req, _body, res) => {
      res.writeHead(401, { "content-type": "application/json" });
      res.end(JSON.stringify({ status: "error", message: "Invalid authkey secret-value" }));
    });
    closeServer = server.close;
    const provider = createMsg91Provider(envFor(server.base));
    const error = await provider.send(rendered()).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(EmailSendError);
    const sendError = error as EmailSendError;
    expect(sendError.retryable).toBe(false);
    expect(sendError.status).toBe(401);
    expect(sendError.message).not.toContain("secret-value");
  });

  it("treats 429 and 500 as retryable", async () => {
    for (const status of [429, 500]) {
      const server = await startServer((_req, _body, res) => {
        res.writeHead(status, { "content-type": "application/json" });
        res.end("{}");
      });
      closeServer = server.close;
      const provider = createMsg91Provider(envFor(server.base));
      const error = (await provider.send(rendered()).catch((caught: unknown) => caught)) as EmailSendError;
      expect(error).toBeInstanceOf(EmailSendError);
      expect(error.retryable).toBe(true);
      expect(error.status).toBe(status);
      await server.close();
      closeServer = null;
    }
  });

  it("times out after the configured 10 second signal", async () => {
    const server = await startServer(() => {
      // Never respond.
    });
    closeServer = server.close;
    const realTimeout = AbortSignal.timeout.bind(AbortSignal);
    const timeoutSpy = vi
      .spyOn(AbortSignal, "timeout")
      .mockImplementation(() => realTimeout(30));
    const provider = createMsg91Provider(envFor(server.base));
    const error = (await provider.send(rendered()).catch((caught: unknown) => caught)) as EmailSendError;
    expect(error).toBeInstanceOf(EmailSendError);
    expect(error.retryable).toBe(true);
    expect(error.message).toMatch(/timed out/i);
    expect(timeoutSpy).toHaveBeenCalledWith(MSG91_TIMEOUT_MS);
    expect(MSG91_TIMEOUT_MS).toBe(10_000);
  });

  it("refuses a missing template id as non-retryable with a clear message", async () => {
    const { MSG91_TEMPLATE_VERIFY_EMAIL: _omitted, ...env } = envFor("http://127.0.0.1:1");
    void _omitted;
    const provider = createMsg91Provider(env);
    const error = (await provider.send(rendered()).catch((caught: unknown) => caught)) as EmailSendError;
    expect(error).toBeInstanceOf(EmailSendError);
    expect(error.retryable).toBe(false);
    expect(error.message).toContain("MSG91_TEMPLATE_VERIFY_EMAIL");
  });

  it("fails an optional template non-retryably when its template id is missing", async () => {
    const { MSG91_TEMPLATE_WELCOME: _omitted, ...env } = envFor("http://127.0.0.1:1");
    void _omitted;
    const provider = createMsg91Provider(env);
    const error = (await provider
      .send(rendered("welcome"))
      .catch((caught: unknown) => caught)) as EmailSendError;
    expect(error).toBeInstanceOf(EmailSendError);
    expect(error.retryable).toBe(false);
    expect(error.message).toContain("MSG91_TEMPLATE_WELCOME");
  });
});
