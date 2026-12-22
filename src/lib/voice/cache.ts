/** Model download cache helpers (Transformers.js uses the Cache API by default). */

import { resolveVoiceHost } from "./env";
import { STT_CACHE_NAME } from "./models";

export type CacheStorageLike = {
  open: (name: string) => Promise<CacheLike>;
  delete: (name: string) => Promise<boolean>;
};

export type CacheLike = {
  keys: () => Promise<Array<{ url: string }>>;
};

function browserOrigin(): string | undefined {
  if (typeof location === "undefined") return undefined;
  return location.origin;
}

export function modelFileUrls(
  host: string,
  repository: string,
  revision = "main",
  origin: string | undefined = browserOrigin(),
): string[] {
  const resolved = resolveVoiceHost(host, origin);
  const base = `${resolved.replace(/\/+$/, "")}/${repository}/resolve/${revision}/`;
  return [
    "config.json",
    "tokenizer_config.json",
    "preprocessor_config.json",
    "generation_config.json",
    "tokenizer.json",
    "onnx/encoder_model_quantized.onnx",
    "onnx/decoder_model_merged_quantized.onnx",
  ].map((file) => `${base}${file}`);
}

function getCacheStorage(): CacheStorageLike | null {
  if (typeof caches === "undefined") return null;
  return caches as unknown as CacheStorageLike;
}

/** Counts cached files for a model repository. Used for "Downloaded" and resume text. */
export async function countCachedModelFiles(
  repository: string,
  host: string,
  storage: CacheStorageLike | null = getCacheStorage(),
): Promise<number> {
  if (!storage) return 0;
  try {
    const cache = await storage.open(STT_CACHE_NAME);
    const keys = await cache.keys();
    const resolved = resolveVoiceHost(host, browserOrigin());
    const prefix = `${resolved.replace(/\/+$/, "")}/${repository}/resolve/`;
    return keys.filter((key) => key.url.startsWith(prefix)).length;
  } catch {
    return 0;
  }
}

export async function isVoiceModelCached(
  repository: string,
  host: string,
  storage: CacheStorageLike | null = getCacheStorage(),
): Promise<boolean> {
  const count = await countCachedModelFiles(repository, host, storage);
  return count >= 7;
}

/** Clears the Transformers.js cache (model files and WASM). */
export async function clearVoiceModelCache(
  storage: CacheStorageLike | null = getCacheStorage(),
): Promise<boolean> {
  if (!storage) return false;
  try {
    return await storage.delete(STT_CACHE_NAME);
  } catch {
    return false;
  }
}


