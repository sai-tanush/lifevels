import { describe, expect, it } from "vitest";
import { formatAuditDetail, humanizeAuditKey } from "./audit-detail";

describe("humanizeAuditKey", () => {
  it("humanises camelCase and snake_case keys", () => {
    expect(humanizeAuditKey("maskedEmail")).toBe("Masked email");
    expect(humanizeAuditKey("email")).toBe("Email");
    expect(humanizeAuditKey("user_id")).toBe("User id");
    expect(humanizeAuditKey("targetType")).toBe("Target type");
    expect(humanizeAuditKey("")).toBe("Detail");
  });
});

describe("formatAuditDetail", () => {
  it("turns redacted JSON objects into labelled fields", () => {
    const view = formatAuditDetail('{"email":"a***@example.com","maskedEmail":"a***@example.com"}');
    expect(view.fields).toEqual([
      { key: "email", label: "Email", value: "a***@example.com" },
      { key: "maskedEmail", label: "Masked email", value: "a***@example.com" },
    ]);
    expect(view.raw).toBe('{"email":"a***@example.com","maskedEmail":"a***@example.com"}');
  });

  it("renders nested objects and arrays without [object Object]", () => {
    const nested = formatAuditDetail(
      '{"before":{"status":"active"},"roles":["owner","member"],"count":2,"ok":true,"empty":null}',
    );
    const byKey = Object.fromEntries(nested.fields.map((field) => [field.key, field.value]));
    expect(byKey.before).toBe('{"status":"active"}');
    expect(byKey.roles).toBe("owner, member");
    expect(byKey.count).toBe("2");
    expect(byKey.ok).toBe("true");
    expect(byKey.empty).toBe("—");
    expect(JSON.stringify(nested.fields)).not.toContain("[object Object]");
  });

  it("handles empty, malformed and primitive details", () => {
    expect(formatAuditDetail("{}").fields).toEqual([]);
    expect(formatAuditDetail("").fields).toEqual([]);
    expect(formatAuditDetail("not json").fields).toEqual([
      { key: "detail", label: "Detail", value: "not json" },
    ]);
    expect(formatAuditDetail('"hello"').fields).toEqual([
      { key: "detail", label: "Detail", value: "hello" },
    ]);
    expect(formatAuditDetail("[1,2]").fields.map((field) => field.label)).toEqual([
      "Item 1",
      "Item 2",
    ]);
  });
});
