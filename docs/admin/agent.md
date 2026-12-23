# Admin phase 5 — Agent run logs and kill switch

`/admin/agent-logs` records metadata about assistant runs and gives the owner one
global kill switch for chat, `/api/v1` and MCP. No prompt, reply, tool argument,
tool result, provider base URL or API key is ever written to the log.

## What is stored (`agent_runs`, system DB)

Each run stores only:

- `user_id`, `provider`, `model`, `status` (`ok` | `error` | `refused` | `capped`)
- `error_code` from the existing error classes (`ProviderError.code`,
  `ToolError` / `ToolInputError` / `Agent*Error` codes, guard outcomes such as
  `plausibility_ask`, `money_cap`, `daily_cap`, `duplicate`, `agent_disabled`)
- `latency_ms`, `tool_names_json`, `tokens_in`, `tokens_out`
- `auto_applied`, `auto_applied_count`
- `proposals_created`, `proposals_confirmed`, `proposals_rejected`,
  `proposals_undone` — derived at write time from the user's `agent_actions`
  rows (read-tool rows without a proposal preview title are ignored)
- `tool_failures_json`, `guard_hits_json`
- `daily_cap`, `calls_today` snapshots (used by the per-user table)
- `created_at`

The phase-1 `agent_runs` table shipped without the integer proposal counters,
failure/guard lists and usage snapshot columns. `src/server/admin/agent/record.ts`
adds those columns on demand with additive `ALTER TABLE` statements so no shared
schema or migration file is edited. They are created the first time a run is
recorded or the admin page is queried.

### Recording hooks

- Chat: `src/server/agent/loop.ts` `runAgentTurn()` records one run per turn
  after the provider loop (including refused/capped/aborted turns).
- API: `POST /api/v1/actions` records one run per tool call with provider `api`.
- MCP: `executeMcpToolCall()` records one run per `tools/call` with provider
  `mcp`.
- All hooks go through `logAgentRunSafely()` in `src/server/agent/run-log.ts`
  and `recordAgentRun()`, both of which swallow logging failures so the agent
  workflow never breaks when the system DB is unavailable.

## `/admin/agent-logs`

Owner-only (404 for everyone else), force-dynamic, metadata only:

- **Kill switch**: `system_settings` key `agent_kill_switch`. Changing it needs
  a super-admin session plus the 10-minute recent-auth cookie and writes an
  `admin_audit` row (`agent.kill_switch.enable` / `agent.kill_switch.disable`).
- **Last 24 hours**: runs, error rate, p50/p95 latency, capped users, and
  auto-applied / confirmed / rejected / undone proposal snapshots (latest run
  per user).
- **Runs**: filter by range, user, provider, model, status and error code;
  cursor pagination (50/page). The row detail drawer shows metadata only.
- **Error codes**, **By model**, **By user** (calls today vs cap),
  **Tool failures** (ranked), **Guard hits** (plausibility asks and money cap).

## Kill switch enforcement

- `isAgentDisabled()` in `src/server/agent/kill-switch.ts` reads
  `system_settings.agent_kill_switch` and fails open if the settings read fails.
- The plain message is `The assistant is turned off right now.`
- Chat: `runAgentTurn()` returns `code: "disabled"` with that message, and
  `getAgentChatState()` returns the same error so the assistant panel shows it
  without crashing.
- API and MCP: every `/api/v1/**` route and `/api/mcp` returns HTTP 503 with
  `{ error: { code: "agent_disabled", message } }`; `executeMcpToolCall()` also
  returns an MCP error result with the same message.

## Retention

The daily `admin-retention` job also purges `agent_runs` older than 90 days
(`AGENT_RUN_RETENTION_DAYS = 90`) alongside login events (180 d) and presence
(30 d). Audit rows are still kept forever.

## Tests and evidence

- `src/server/admin/agent/record.test.ts` — stored row keys and no content
  leakage, counter ints, failure tolerance, 90-day retention.
- `src/server/admin/agent/logs.test.ts` — summary, filters, cursor, breakdowns.
- `src/server/admin/agent/kill-switch.test.ts` — switch persistence and blocks
  chat, `/api/v1` and MCP.
- `src/server/agent/run-log.test.ts` — logging failure never breaks the loop.
- `e2e/50-admin-agent.spec.ts` — fake OpenAI-compatible server: run a chat, see
  the metadata-only run in `/admin/agent-logs`, flip the kill switch (with
  recent auth), see the same message in the chat UI and API, then turn it off.
- Screenshots: `docs/admin/screenshots/agent/agent-logs-{light,dark}-{1280,390}.webp`
  (all under 150 KB).
