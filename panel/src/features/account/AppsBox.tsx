import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useMutation, useQueries, useQueryClient } from "@tanstack/react-query"
import { BlocksIcon, TerminalIcon } from "lucide-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { GrantProducts } from "@/components/GrantProducts"
import { LinkButton } from "@/components/LinkButton"
import { Button } from "@/components/ui/button"
import { AccountBox, AccountRow, RowIcon } from "@/features/account/AccountBox"
import { useMyApps } from "@/features/account/queries"
import { api, unwrap, type OAuthGrant } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { formatRelative } from "@/lib/format"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"

const grantsKey = (ws: string) => ["account", "grants", ws] as const

export function AppsBox() {
  const { t, i18n } = useLingui()
  const qc = useQueryClient()
  const { me, workspaceId } = useSession()
  const [confirm, dialog] = useConfirm()
  const lists = useQueries({
    queries: me.memberships.map((m) => ({
      queryKey: grantsKey(m.workspace.id),
      queryFn: () =>
        unwrap(api.GET("/v1/oauth/grants", { params: { header: { "Yuva-Workspace": m.workspace.id } } })).then((r) =>
          r.items.filter((g) => g.member_id === m.member_id)
        ),
    })),
  })
  const revoke = useMutation({
    mutationFn: ({ ws, id }: { ws: string; id: string }) =>
      unwrap(
        api.DELETE("/v1/oauth/grants/{oauthGrantId}", {
          params: { path: { oauthGrantId: id }, header: { "Yuva-Workspace": ws } },
        })
      ),
    onSuccess: (_, { ws }) => {
      void qc.invalidateQueries({ queryKey: grantsKey(ws) })
      void qc.invalidateQueries({ queryKey: keys.oauthGrants(ws) })
    },
  })
  const signedIn = useMyApps().data
  const grantsIn = (i: number) => (lists[i]?.data ?? []).filter((g) => !signedIn?.some((a) => a.id === g.id))
  const limitedIn = me.memberships.filter((_, i) => lists[i]?.data?.some((g) => g.inbox_ids))
  const inboxLists = useQueries({
    queries: limitedIn.map((m) => ({
      queryKey: ["account", "inboxes", m.workspace.id],
      queryFn: () =>
        unwrap(api.GET("/v1/inboxes", { params: { header: { "Yuva-Workspace": m.workspace.id } } })).then(
          (r) => r.items
        ),
    })),
  })
  const inboxesOf = (ws: string) => inboxLists[limitedIn.findIndex((m) => m.workspace.id === ws)]?.data ?? []
  const rows = me.memberships.flatMap((m, i) =>
    grantsIn(i).map((g) => ({ ws: m.workspace, g, current: m.workspace.id === workspaceId }))
  )
  const loaded = lists.every((l) => l.data)
  const empty = loaded ? me.memberships.filter((_, i) => grantsIn(i).length === 0).map((m) => m.workspace.name) : []
  const emptyNames = new Intl.ListFormat(i18n.locale, { type: "conjunction" }).format(empty)
  const access = (g: OAuthGrant) => (g.resource === "mcp" ? t`MCP only` : t`Full API`)
  const error = lists.find((l) => l.error)?.error ?? revoke.error
  return (
    <AccountBox
      title={<Trans>Apps working for you</Trans>}
      text={
        <Trans>
          The assistants you connected work as you, in the workspace you chose and only with the access you gave.
        </Trans>
      }
      foot={
        <>
          <Trans>Revoking ends the access at once; to use it again, connect it again.</Trans>
          {dialog}
        </>
      }
    >
      {rows.map(({ ws, g, current }) => {
        const used = g.last_used_at ? formatRelative(g.last_used_at, i18n.locale) : null
        const n = g.requests_this_month
        return (
          <AccountRow
            key={g.id}
            icon={
              <RowIcon>
                <TerminalIcon />
              </RowIcon>
            }
            title={<span className="truncate">{g.client.name}</span>}
            text={
              <>
                {ws.name} · {access(g)}
                {g.drafts_only && (
                  <>
                    {" · "}
                    <Trans>drafts only</Trans>
                  </>
                )}
                {used && (
                  <>
                    {" · "}
                    <Trans>last used {used}</Trans>
                  </>
                )}
                {" · "}
                <Plural value={n} one="# request this month" other="# requests this month" />
                <GrantProducts ids={g.inbox_ids} inboxes={inboxesOf(ws.id)} />
              </>
            }
            end={
              <>
                {current && (
                  <LinkButton variant="ghost" size="sm" to="/settings/connected-apps">
                    <Trans>Details</Trans>
                  </LinkButton>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={revoke.isPending}
                  onClick={() =>
                    confirm({
                      title: <Trans>Revoke {g.client.name}?</Trans>,
                      description: (
                        <Trans>Its access to {ws.name} ends at once. To use it again, connect it again.</Trans>
                      ),
                      confirm: <Trans>Revoke</Trans>,
                      run: () => revoke.mutate({ ws: ws.id, id: g.id }),
                    })
                  }
                >
                  <Trans>Revoke</Trans>
                </Button>
              </>
            }
          />
        )
      })}
      {empty.length > 0 && (
        <AccountRow
          icon={
            <RowIcon>
              <BlocksIcon />
            </RowIcon>
          }
          title={
            <span className="text-sm text-muted-foreground">
              {rows.length === 0 ? (
                <Trans>You have not connected any apps.</Trans>
              ) : (
                <Trans>You have no connected apps in {emptyNames}.</Trans>
              )}
            </span>
          }
        />
      )}
      {error && (
        <li className="p-4">
          <ErrorAlert error={error} />
        </li>
      )}
    </AccountBox>
  )
}
