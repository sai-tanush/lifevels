import { describe, expect, it } from "vitest";
import {
  LAST_ACCOUNT_STORAGE_KEY,
  pickInitialAccountId,
  readLastAccountId,
  writeLastAccountId,
} from "./last-account";

function memoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
  };
}

describe("last used account storage", () => {
  it("round trips an account id", () => {
    const storage = memoryStorage();
    writeLastAccountId(storage, "acc-1");
    expect(storage.getItem(LAST_ACCOUNT_STORAGE_KEY)).toBe("acc-1");
    expect(readLastAccountId(storage)).toBe("acc-1");
  });

  it("swallows storage failures", () => {
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("quota");
      },
      removeItem: () => {
        throw new Error("quota");
      },
    };
    expect(readLastAccountId(broken)).toBeNull();
    expect(() => writeLastAccountId(broken, "acc-1")).not.toThrow();
  });

  it("falls back to the first account when the stored one is gone", () => {
    const accounts = [{ id: "a" }, { id: "b" }];
    expect(pickInitialAccountId(accounts, "b")).toBe("b");
    expect(pickInitialAccountId(accounts, "gone")).toBe("a");
    expect(pickInitialAccountId([], "b")).toBeNull();
  });
});
