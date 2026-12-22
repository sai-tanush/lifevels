"use client";

import { CopyButton } from "@/components/lifeos/copy-button";

function Snippet({
  label,
  value,
  copyLabel,
  testId,
}: {
  label: string;
  value: string;
  copyLabel: string;
  testId: string;
}) {
  return (
    <div className="min-w-0 rounded-md border border-border bg-bg p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] font-medium text-text">{label}</p>
        <CopyButton value={value} label={copyLabel} />
      </div>
      <div className="max-w-full overflow-x-auto rounded bg-bg-subtle p-2.5">
        <code
          data-testid={testId}
          className="block whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-text"
        >
          {value}
        </code>
      </div>
    </div>
  );
}

/** Endpoint URL and copy-paste MCP client configs with a token placeholder. */
export function McpConnect({ appUrl }: { appUrl: string }) {
  const endpoint = `${appUrl.replace(/\/+$/, "")}/api/mcp`;
  const claudeCode = `claude mcp add --transport http planvell ${endpoint} --header "Authorization: Bearer <token>"`;
  const claudeDesktop = JSON.stringify(
    {
      mcpServers: {
        planvell: {
          command: "npx",
          args: ["-y", "mcp-remote", endpoint, "--header", "Authorization: Bearer <token>"],
        },
      },
    },
    null,
    2,
  );
  const genericHttp = JSON.stringify(
    {
      mcpServers: {
        planvell: {
          url: endpoint,
          headers: { Authorization: "Bearer <token>" },
        },
      },
    },
    null,
    2,
  );

  return (
    <div className="max-w-[720px] space-y-3">
      <p className="text-[13px] leading-relaxed text-text-muted">
        Create a token above and replace <code className="font-mono text-text">&lt;token&gt;</code>{" "}
        in these snippets. Write and money tools propose changes that wait for your confirmation
        here; money tools never run automatically.
      </p>
      <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-bg-subtle p-3">
        <span className="mr-auto text-[12px] font-medium text-text-muted">Endpoint</span>
        <code
          data-testid="mcp-endpoint"
          className="order-3 min-w-0 flex-1 basis-full break-all font-mono text-[12px] text-text sm:order-2 sm:basis-0"
        >
          {endpoint}
        </code>
        <div className="order-2 sm:order-3">
          <CopyButton value={endpoint} label="Copy endpoint" />
        </div>
      </div>
      <Snippet
        label="Claude Code"
        value={claudeCode}
        copyLabel="Copy Claude Code command"
        testId="mcp-snippet-claude-code"
      />
      <div className="grid gap-3 md:grid-cols-2">
        <Snippet
          label="Claude Desktop (mcp-remote)"
          value={claudeDesktop}
          copyLabel="Copy Claude Desktop JSON"
          testId="mcp-snippet-claude-desktop"
        />
        <Snippet
          label="Cursor / other HTTP clients"
          value={genericHttp}
          copyLabel="Copy HTTP client JSON"
          testId="mcp-snippet-http"
        />
      </div>
    </div>
  );
}
