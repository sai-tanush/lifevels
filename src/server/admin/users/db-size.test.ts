import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

type SizeModule = typeof import("./db-size");

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-admin-db-size-test-"));
let sizeMod: SizeModule;

beforeAll(async () => {
  sizeMod = await import("./db-size");
});

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("getUserDbSize", () => {
  it("returns null when the user's database file does not exist", () => {
    expect(sizeMod.getUserDbSize(path.join(tmpDir, "missing.db"))).toBeNull();
    expect(sizeMod.getUserDbSize("")).toBeNull();
    expect(sizeMod.getUserDbSize(null)).toBeNull();
    expect(sizeMod.formatDbSize(null)).toBe("Not created yet");
  });

  it("stats the file without opening it and caches for 60 seconds", () => {
    const file = path.join(tmpDir, "user.db");
    fs.writeFileSync(file, Buffer.alloc(2048));
    sizeMod.resetDbSizeCache();
    const start = 1_000_000;
    expect(sizeMod.getUserDbSize(file, start)).toBe(2048);

    fs.writeFileSync(file, Buffer.alloc(4096));
    expect(sizeMod.getUserDbSize(file, start + 30_000)).toBe(2048);
    expect(sizeMod.getUserDbSize(file, start + 60_001)).toBe(4096);
  });

  it("includes the -wal file and ignores -shm in on-disk sizes", () => {
    const file = path.join(tmpDir, "wal-user.db");
    fs.writeFileSync(file, Buffer.alloc(3000));
    fs.writeFileSync(`${file}-wal`, Buffer.alloc(1200));
    fs.writeFileSync(`${file}-shm`, Buffer.alloc(32768));
    sizeMod.resetDbSizeCache();

    expect(sizeMod.statDbFile(file)).toEqual({ size: 4200, exists: true });
    expect(sizeMod.getUserDbSize(file, 2_000_000)).toBe(4200);

    fs.writeFileSync(`${file}-wal`, Buffer.alloc(700));
    expect(sizeMod.getUserDbSize(file, 2_000_000)).toBe(4200);
    expect(sizeMod.getUserDbSize(file, 2_060_001)).toBe(3700);
  });

  it("still returns null/not found when only the -wal file exists", () => {
    const file = path.join(tmpDir, "wal-only.db");
    fs.writeFileSync(`${file}-wal`, Buffer.alloc(512));
    sizeMod.resetDbSizeCache();
    expect(sizeMod.statDbFile(file)).toEqual({ size: 0, exists: false });
    expect(sizeMod.getUserDbSize(file, 3_000_000)).toBeNull();
  });

  it("formats sizes with readable units", () => {
    expect(sizeMod.formatDbSize(0)).toBe("0 B");
    expect(sizeMod.formatDbSize(1024)).toBe("1 KB");
    expect(sizeMod.formatDbSize(1536)).toBe("1.5 KB");
    expect(sizeMod.formatDbSize(10 * 1024 * 1024)).toBe("10 MB");
    expect(sizeMod.formatDbSize(434556.1 * 1024 * 1024)).toBe("424.4 GB");
    expect(sizeMod.formatDbSize(2 * 1024 ** 4)).toBe("2 TB");
  });
});
