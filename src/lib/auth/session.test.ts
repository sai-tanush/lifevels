import { SignJWT } from "jose";
import { afterEach, describe, expect, it } from "vitest";
import { createSessionToken, verifySessionToken } from "./session";

const secret = "session-test-secret-at-least-32-characters-long";
const saved = { ...process.env };

afterEach(() => {
  process.env = { ...saved };
});

describe("session tokens", () => {
  it("round-trips the user id and email", async () => {
    process.env.SESSION_SECRET = secret;
    const token = await createSessionToken({ userId: "user-123", email: "me@example.com" });
    await expect(verifySessionToken(token)).resolves.toEqual({
      userId: "user-123",
      email: "me@example.com",
      sessionVersion: 0,
    });
  });

  it("round-trips the session version and defaults a missing sv claim to 0", async () => {
    process.env.SESSION_SECRET = secret;
    const token = await createSessionToken({
      userId: "user-123",
      email: "me@example.com",
      sessionVersion: 4,
    });
    await expect(verifySessionToken(token)).resolves.toEqual({
      userId: "user-123",
      email: "me@example.com",
      sessionVersion: 4,
    });

    const legacy = await new SignJWT({ email: "me@example.com" })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject("user-123")
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(new TextEncoder().encode(secret));
    await expect(verifySessionToken(legacy)).resolves.toEqual({
      userId: "user-123",
      email: "me@example.com",
      sessionVersion: 0,
    });
  });

  it("rejects invalid tokens and missing secrets", async () => {
    process.env.SESSION_SECRET = secret;
    await expect(verifySessionToken("not-a-token")).resolves.toBeNull();
    await expect(verifySessionToken(null)).resolves.toBeNull();
    delete process.env.SESSION_SECRET;
    await expect(verifySessionToken("anything")).resolves.toBeNull();
    await expect(createSessionToken({ userId: "u", email: "e@x.com" })).rejects.toThrow(
      /SESSION_SECRET/,
    );
  });

  it("rejects old single-user owner sessions", async () => {
    process.env.SESSION_SECRET = secret;
    const legacy = await new SignJWT({ role: "owner", email: "me@example.com" })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject("owner")
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(new TextEncoder().encode(secret));
    await expect(verifySessionToken(legacy)).resolves.toBeNull();
  });
});
