"use client";

import * as React from "react";
import {
  revokeAllUserApiTokensAction,
  revokeUserApiTokenAction,
} from "@/server/admin/users/actions";
import { Badge } from "@/components/ui/badge";
import { ConfirmAction } from "./confirm-action";

export type TokenControlRow = {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  autoApply: boolean;
  createdAtLabel: string;
  lastUsedLabel: string;
  status: "active" | "revoked" | "expired";
};

function tokenStatusBadge(status: TokenControlRow["status"]) {
  if (status === "active") {
    return <Badge className="bg-bg-muted text-text">Active</Badge>;
  }
  if (status === "revoked") return <Badge>Revoked</Badge>;
  return <Badge>Expired</Badge>;
}

export function TokenControls({
  userId,
  email,
  tokens,
}: {
  userId: string;
  email: string;
  tokens: TokenControlRow[];
}) {
  if (tokens.length === 0) {
    return (
      <p className="text-[13px] text-text-muted">No API tokens have been created for this user.</p>
    );
  }
  const activeCount = tokens.filter((token) => token.status === "active").length;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12px] text-text-muted">
          {tokens.length} token{tokens.length === 1 ? "" : "s"} · prefixes only, hashes are never
          shown.
        </p>
        {activeCount > 0 ? (
          <ConfirmAction
            triggerLabel="Revoke all active tokens"
            title={`Revoke all tokens for ${email}?`}
            description={`${activeCount} active token${activeCount === 1 ? "" : "s"} will stop working.`}
            effect="Every app signed in with this user's API tokens stops working immediately. They can create new tokens in Settings → Agent."
            confirmLabel="Revoke all"
            successMessage="All active tokens revoked."
            destructive
            testId="admin-revoke-all-tokens"
            onConfirm={() => revokeAllUserApiTokensAction({ userId })}
          />
        ) : null}
      </div>

      <div className="hidden overflow-hidden rounded-lg border border-border md:block">
        <div
          className="overflow-x-auto"
          tabIndex={0}
          role="region"
          aria-label="API tokens table (scrollable)"
        >
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-border bg-bg-subtle text-[11px] font-medium uppercase tracking-[0.06em] text-text-muted">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">
                  Token
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  Scopes
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  Created
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  Last used
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  Status
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  Action
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {tokens.map((token) => (
                <tr
                  key={token.id}
                  className="align-top hover:bg-bg-subtle"
                  data-testid="admin-token-row"
                >
                  <td className="px-3 py-2.5">
                    <p className="font-medium text-text">{token.name}</p>
                    <p className="mt-0.5 font-mono text-[11px] text-text-muted">{token.prefix}…</p>
                  </td>
                  <td className="max-w-[220px] px-3 py-2.5 text-[12px] text-text-muted">
                    {token.scopes.length > 0 ? token.scopes.join(", ") : "—"}
                    {token.autoApply ? (
                      <span className="block text-[11px]">Auto-apply requested</span>
                    ) : null}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-[12px] tabular-nums text-text-muted">
                    {token.createdAtLabel}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-[12px] tabular-nums text-text-muted">
                    {token.lastUsedLabel}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5">
                    {tokenStatusBadge(token.status)}
                  </td>
                  <td className="px-3 py-2.5">
                    {token.status === "active" ? (
                      <ConfirmAction
                        triggerLabel="Revoke"
                        ariaLabel={`Revoke token ${token.name}`}
                        title={`Revoke "${token.name}"?`}
                        description={`Prefix ${token.prefix} stops working.`}
                        effect="Any app or automation using this token is signed out immediately. The token can't be restored; a new one has to be created."
                        confirmLabel="Revoke token"
                        successMessage="Token revoked."
                        destructive
                        onConfirm={() => revokeUserApiTokenAction({ userId, tokenId: token.id })}
                      />
                    ) : (
                      <span className="text-[12px] text-text-muted">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border md:hidden">
        {tokens.map((token) => (
          <li key={token.id} className="space-y-2 px-3 py-3" data-testid="admin-token-row-mobile">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-[13px] font-medium text-text">{token.name}</p>
                <p className="mt-0.5 font-mono text-[11px] text-text-muted">{token.prefix}…</p>
              </div>
              {tokenStatusBadge(token.status)}
            </div>
            <p className="text-[12px] leading-snug text-text-muted">
              Created {token.createdAtLabel} · Last used {token.lastUsedLabel}
            </p>
            {token.scopes.length > 0 ? (
              <p className="break-words text-[12px] leading-snug text-text-muted">
                {token.scopes.join(", ")}
              </p>
            ) : null}
            {token.status === "active" ? (
              <ConfirmAction
                triggerLabel="Revoke token"
                title={`Revoke "${token.name}"?`}
                description={`Prefix ${token.prefix} stops working.`}
                effect="Any app or automation using this token is signed out immediately. The token can't be restored; a new one has to be created."
                confirmLabel="Revoke token"
                successMessage="Token revoked."
                destructive
                onConfirm={() => revokeUserApiTokenAction({ userId, tokenId: token.id })}
              />
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
