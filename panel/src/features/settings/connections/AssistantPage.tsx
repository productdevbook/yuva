import { Trans, useLingui } from "@lingui/react/macro"
import { CheckIcon, ExternalLinkIcon, TriangleAlertIcon } from "lucide-react"
import { useState } from "react"
import { Link, Navigate, useRoute } from "@hamur/adapter-react"

import { CopyText } from "@/components/CopyText"
import { useApiText } from "@/features/settings/connections/apiText"
import {
  ASSISTANTS,
  grantsFor,
  mcpUrl,
  reachableFromCloud,
  SUGGESTED_SCOPES,
  useAssistantName,
  type Assistant,
} from "@/features/settings/connections/assistants"
import { AssistantSteps } from "@/features/settings/connections/AssistantSteps"
import { useGrants } from "@/features/settings/connections/grants"
import { Card } from "@/components/SettingsCard"
import { Dot } from "@/components/SettingsBlocks"
import { useWorkspaceSettings } from "@/features/settings/queries"
import { SettingsPage } from "@/features/settings/SettingsPage"
import type { OAuthGrant } from "@/lib/api"
import { formatDate, formatRelative } from "@/lib/format"
import { useSession } from "@/lib/session"

function useMine(a: Assistant | undefined, grants: OAuthGrant[] | undefined) {
  const { membership } = useSession()
  const [before, setBefore] = useState<Set<string> | null>(null)
  if (grants && !before) setBefore(new Set(grants.map((g) => g.id)))
  if (!a || !grants) return []
  const fresh = new Set(grants.filter((g) => !before?.has(g.id)).map((g) => g.id))
  return grantsFor(a, grants, membership.member_id, fresh)
}

export function AssistantPage() {
  const { assistant } = useRoute("settings-connected-apps-assistant").params
  const { i18n } = useLingui()
  const text = useApiText()
  const nameOf = useAssistantName()
  const grants = useGrants()
  const sends = useWorkspaceSettings().data?.bots_may_send
  const a = ASSISTANTS.find((x) => x.id === assistant)
  const mine = useMine(a, grants.data)
  if (!a) return <Navigate to="/settings/connected-apps" replace />
  const name = nameOf(a)
  const url = mcpUrl()
  const I = a.icon
  const g = mine[0]
  const since = g && formatDate(g.created_at, i18n.locale)
  const used = g?.last_used_at && formatRelative(g.last_used_at, i18n.locale)
  return (
    <SettingsPage
      part="connected-apps"
      back={{ label: <Trans>Connected apps</Trans>, to: "/settings/connected-apps" }}
      title={name}
      icon={
        <span className="grid size-10 shrink-0 place-items-center rounded-[10px] bg-muted text-muted-foreground">
          <I className="size-4" />
        </span>
      }
      intro={
        g ? (
          <>
            <Trans>You connected it on {since}</Trans>
            {used && (
              <>
                {" · "}
                <Trans>last used {used}</Trans>
              </>
            )}
            {g.drafts_only && (
              <>
                {" · "}
                <Trans>drafts only</Trans>
              </>
            )}
          </>
        ) : (
          <span role="status">
            <Trans>Not connected yet. This page updates when you finish signing in.</Trans>
          </span>
        )
      }
      meta={
        g && (
          <Dot tone="good">
            <Trans>Connected</Trans>
          </Dot>
        )
      }
    >
      {a.cloud && !reachableFromCloud() && (
        <Card
          tone="warn"
          icon={<TriangleAlertIcon />}
          title={<Trans>{name} may not reach this server</Trans>}
          text={
            <Trans>
              {name} connects from its vendor’s cloud, so it needs this server at a public https address. The panel is
              open at {url}, which it probably cannot reach.
            </Trans>
          }
        />
      )}
      <Card title={<Trans>Server address</Trans>}>
        <CopyText value={url} />
      </Card>
      <Card
        title={<Trans>Steps</Trans>}
        foot={
          <>
            <p>
              <Trans>The setup is described in {name}’s own documentation.</Trans>
            </p>
            <a
              href={a.docs}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 font-medium text-foreground hover:underline"
            >
              {a.id === "other" ? <Trans>Setup guide</Trans> : <Trans>{name} docs</Trans>}
              <ExternalLinkIcon className="size-3.5" />
            </a>
          </>
        }
      >
        <AssistantSteps id={a.id} clientName={name} />
      </Card>
      <Card
        title={<Trans>Suggested permissions</Trans>}
        text={
          <Trans>
            The consent page ticks what the client asks for. Untick what you do not want it to do; it never gets more
            than your role allows.
          </Trans>
        }
        foot={
          sends !== undefined && (
            <p>
              {sends ? (
                <Trans>
                  <b>Bots may send</b> is on, so an assistant allowed to write messages sends replies itself, unless it
                  was connected as drafts only.
                </Trans>
              ) : (
                <Trans>
                  Replies stay drafts because{" "}
                  <Link to="/settings/api-keys" className="font-medium text-primary">
                    Bots may send
                  </Link>{" "}
                  is off; you or a teammate review and send them.
                </Trans>
              )}
            </p>
          )
        }
      >
        <ul className="flex flex-col gap-1.5 text-sm">
          {SUGGESTED_SCOPES.map((s) => (
            <li key={s} className="flex items-start gap-2">
              <CheckIcon className="mt-0.5 size-4 shrink-0 text-good" />
              {text.scope[s]}
            </li>
          ))}
        </ul>
      </Card>
    </SettingsPage>
  )
}
