import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { AGENT_DISABLED_MESSAGE, AGENT_KILL_SWITCH_KEY } from "@/lib/agent-kill-switch";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-admin-agent-kill-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");
process.env.SESSION_SECRET = "kill-switch-test-session-secret-0123456789abcdef";
process.env.SIGNUP_MODE = "open";

type AgentKillModule = typeof import("@/server/agent/kill-switch");
type AdminKillModule = typeof import("./kill-switch");
type LoopModule = typeof import("@/server/agent/loop");
type ClientModule = typeof import("@/server/system/client");
type ToolsRoute = typeof import("@/app/api/v1/tools/route");
type ActionsRoute = typeof import("@/app/api/v1/actions/route");
type McpRoute = typeof import("@/app/api/mcp/route");
type McpModule = typeof import("@/server/agent/mcp");

let agentKill: AgentKillModule;
let adminKill: AdminKillModule;
let loop: LoopModule;
let client: ClientModule;
let toolsRoute: ToolsRoute;
let actionsRoute: ActionsRoute;
let mcpRoute: McpRoute;
let mcp: McpModule;

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  agentKill = await import("@/server/agent/kill-switch");
  adminKill = await import("./kill-switch");
  loop = await import("@/server/agent/loop");
  client = await import("@/server/system/client");
  toolsRoute = await import("@/app/api/v1/tools/route");
  actionsRoute = await import("@/app/api/v1/actions/route");
  mcpRoute = await import("@/app/api/mcp/route");
  mcp = await import("@/server/agent/mcp");
});

beforeEach(() => {
  client.systemSqlite.exec("DELETE FROM system_settings");
  client.systemSqlite.exec("DELETE FROM agent_runs");
});

afterAll(() => {
  try {
    client.systemSqlite.close();
  } catch {
    // already closed
  }
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("global agent kill switch", () => {
  it("persists in system_settings and reads through isAgentDisabled", () => {
    expect(agentKill.isAgentDisabled()).toBe(false);
    expect(adminKill.getAgentKillSwitch()).toBe(false);

    adminKill.setAgentKillSwitch(true);
    const stored = client.systemSqlite
      .prepare("SELECT value FROM system_settings WHERE key = ?")
      .get(AGENT_KILL_SWITCH_KEY) as { value: string };
    expect(stored.value).toBe("true");
    expect(adminKill.getAgentKillSwitch()).toBe(true);
    expect(agentKill.isAgentDisabled()).toBe(true);

    adminKill.setAgentKillSwitch(false);
    expect(agentKill.isAgentDisabled()).toBe(false);
  });

  it("blocks chat with the plain message and never calls the provider or logs content", async () => {
    adminKill.setAgentKillSwitch(true);
    let providerCalled = false;
    const result = await loop.runAgentTurn({
      userText: "secret user prompt",
      conversationId: "conv-killed-1",
      userId: "killed-user",
      provider: async () => {
        providerCalled = true;
        return {
          text: "should not run",
          toolCalls: [],
          usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
        };
      },
    });
    expect(providerCalled).toBe(false);
    expect(result).toEqual({
      ok: false,
      conversationId: "conv-killed-1",
      code: "disabled",
      error: AGENT_DISABLED_MESSAGE,
    });
    const row = client.systemSqlite
      .prepare("SELECT status, error_code FROM agent_runs WHERE user_id = ?")
      .get("killed-user") as { status: string; error_code: string } | undefined;
    expect(row).toMatchObject({ status: "refused", error_code: "agent_disabled" });
  });

  it("blocks /api/v1 and MCP entry points with the same plain message", async () => {
    adminKill.setAgentKillSwitch(true);

    const toolsResponse = await toolsRoute.GET(new NextRequest("http://localhost/api/v1/tools"));
    expect(toolsResponse.status).toBe(503);
    expect(await toolsResponse.text()).toContain(AGENT_DISABLED_MESSAGE);

    const actionsResponse = await actionsRoute.POST(
      new NextRequest("http://localhost/api/v1/actions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      }),
    );
    expect(actionsResponse.status).toBe(503);
    expect(await actionsResponse.text()).toContain(AGENT_DISABLED_MESSAGE);

    const mcpResponse = await mcpRoute.POST(
      new NextRequest("http://localhost/api/mcp", {
        method: "POST",
        headers: {
          host: "localhost",
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      }),
    );
    expect(mcpResponse.status).toBe(503);
    expect(await mcpResponse.text()).toContain(AGENT_DISABLED_MESSAGE);

    const direct = await mcp.executeMcpToolCall({
      auth: {
        kind: "token",
        userId: "killed-user",
        scopes: ["tasks:read"],
        autoApply: false,
        tokenId: null,
        tokenPrefix: null,
      },
      name: "list_tasks",
      args: {},
      appUrl: "http://localhost",
    });
    expect(direct.isError).toBe(true);
    expect(direct.content.map((part) => ("text" in part ? part.text : "")).join(" ")).toContain(
      AGENT_DISABLED_MESSAGE,
    );
  });
});
