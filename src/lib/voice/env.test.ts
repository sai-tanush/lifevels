import { describe, expect, it } from "vitest";
import {
  DEFAULT_STT_MODEL_HOST,
  normalizeVoiceHost,
  parseVoiceModelEnv,
  resolveVoiceModelRepository,
} from "./env";
import { VOICE_MODELS } from "./models";

describe("voice env parsing", () => {
  it("defaults to Hugging Face and no model override", () => {
    const env = parseVoiceModelEnv({});
    expect(env.host).toBe(DEFAULT_STT_MODEL_HOST);
    expect(env.modelIdOverride).toBeNull();
    expect(env.customHost).toBe(false);
  });

  it("normalises a self-hosted host with a trailing slash", () => {
    const env = parseVoiceModelEnv({ host: "https://models.example.com/voice" });
    expect(env.host).toBe("https://models.example.com/voice/");
    expect(env.customHost).toBe(true);
  });

  it("allows localhost mirrors over http but rejects remote http", () => {
    expect(normalizeVoiceHost("http://localhost:8000")).toBe("http://localhost:8000/");
    expect(normalizeVoiceHost("http://127.0.0.1:9000/models")).toBe(
      "http://127.0.0.1:9000/models/",
    );
    expect(normalizeVoiceHost("http://models.example.com")).toBe(DEFAULT_STT_MODEL_HOST);
    expect(normalizeVoiceHost("ftp://models.example.com")).toBe(DEFAULT_STT_MODEL_HOST);
    expect(normalizeVoiceHost("not a url")).toBe(DEFAULT_STT_MODEL_HOST);
  });

  it("rejects credentials in the host URL", () => {
    expect(normalizeVoiceHost("https://user:pass@models.example.com")).toBe(
      DEFAULT_STT_MODEL_HOST,
    );
  });

  it("accepts a valid repository override and rejects unsafe ids", () => {
    expect(parseVoiceModelEnv({ modelId: "my-org/whisper-base-mirror" }).modelIdOverride).toBe(
      "my-org/whisper-base-mirror",
    );
    for (const bad of ["../evil/model", "no-slash", "a/b/c", "org/..", "org/model?x=1"]) {
      expect(parseVoiceModelEnv({ modelId: bad }).modelIdOverride, bad).toBeNull();
    }
  });

  it("applies the repository override only to the default Base model", () => {
    const env = parseVoiceModelEnv({
      host: "https://mirror.example.com/",
      modelId: "mirror/base",
    });
    expect(resolveVoiceModelRepository("whisper-base", env)).toBe("mirror/base");
    expect(resolveVoiceModelRepository("whisper-tiny", env)).toBe(
      VOICE_MODELS["whisper-tiny"].repository,
    );
    expect(resolveVoiceModelRepository("moonshine-tiny", env)).toBe(
      VOICE_MODELS["moonshine-tiny"].repository,
    );
  });
});
