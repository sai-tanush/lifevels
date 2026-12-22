import { describe, expect, it } from "vitest";
import {
  clearVoiceModelCache,
  countCachedModelFiles,
  isVoiceModelCached,
  modelFileUrls,
  type CacheStorageLike,
} from "./cache";
import { STT_CACHE_NAME } from "./models";

function fakeStorage(urls: string[]): CacheStorageLike & { deleted: string[]; keys: () => string[] } {
  const entries = urls.map((url) => ({ url }));
  const deleted: string[] = [];
  return {
    deleted,
    keys: () => entries.map((entry) => entry.url),
    open: async (name: string) => {
      if (name !== STT_CACHE_NAME) throw new Error("wrong cache");
      return { keys: async () => entries };
    },
    delete: async (name: string) => {
      deleted.push(name);
      return true;
    },
  };
}

describe("voice model cache", () => {
  const host = "https://huggingface.co/";
  const repo = "onnx-community/whisper-base";
  const urls = modelFileUrls(host, repo);

  it("lists the seven quantised files fetched by Transformers.js", () => {
    expect(urls).toHaveLength(7);
    expect(urls[0]).toBe("https://huggingface.co/onnx-community/whisper-base/resolve/main/config.json");
    expect(urls.some((url) => url.endsWith("onnx/encoder_model_quantized.onnx"))).toBe(true);
    expect(urls.some((url) => url.endsWith("onnx/decoder_model_merged_quantized.onnx"))).toBe(true);
  });

  it("resolves a relative mirror host for cache keys", () => {
    const relativeUrls = modelFileUrls("/models/", repo, "main", "https://planvell.example.com");
    expect(relativeUrls[0]).toBe(
      "https://planvell.example.com/models/onnx-community/whisper-base/resolve/main/config.json",
    );
    expect(modelFileUrls("/models/", repo, "main", undefined)[0]).toContain("/models/onnx-community/");
  });

  it("counts only files from this host and model", async () => {
    const other = modelFileUrls("https://mirror.example.com/", repo);
    const storage = fakeStorage([...urls.slice(0, 6), other[0]!, urls[6]!]);
    await expect(countCachedModelFiles(repo, host, storage)).resolves.toBe(7);
    await expect(countCachedModelFiles(repo, "https://other.example.com/", storage)).resolves.toBe(0);
  });

  it("detects a complete cached model", async () => {
    await expect(isVoiceModelCached(repo, host, fakeStorage(urls))).resolves.toBe(true);
    await expect(isVoiceModelCached(repo, host, fakeStorage(urls.slice(0, 6)))).resolves.toBe(false);
    await expect(isVoiceModelCached(repo, host, null)).resolves.toBe(false);
  });

  it("clears the Transformers.js cache and reports whether it existed", async () => {
    const storage = fakeStorage(urls);
    await expect(clearVoiceModelCache(storage)).resolves.toBe(true);
    expect(storage.deleted).toEqual([STT_CACHE_NAME]);
    const failing: CacheStorageLike = {
      open: async () => ({ keys: async () => [] }),
      delete: async () => {
        throw new Error("blocked");
      },
    };
    await expect(clearVoiceModelCache(failing)).resolves.toBe(false);
    await expect(clearVoiceModelCache(null)).resolves.toBe(false);
  });

  it("treats a missing cache API as not cached", async () => {
    await expect(countCachedModelFiles(repo, host, null)).resolves.toBe(0);
    await expect(isVoiceModelCached(repo, host, null)).resolves.toBe(false);
  });
});
