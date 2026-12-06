import { Trans } from "@lingui/react/macro"
import { useState } from "react"
import { Navigate, useParams } from "react-router"

import { CopyText } from "@/components/CopyText"
import { SettingsPart } from "@/components/SettingsPart"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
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
import { Loaded } from "@/features/settings/Loaded"
import { useWorkspaceSettings } from "@/features/settings/queries"
import { SettingsPage } from "@/features/settings/SettingsPage"
import type { OAuthGrant } from "@/lib/api"
import { useSession } from "@/lib/session"

function State({ a, name, grants }: { a: Assistant; name: string; grants: OAuthGrant[] }) {
  const { membership } = useSession()
  const [before] = useState(() => new Set(grants.map((g) => g.id)))
  const fresh = new Set(grants.filter((g) => !before.has(g.id)).map((g) => g.id))
  return grantsFor(a, grants, membership.member_id, fresh).length > 0 ? (
    <Alert>
      <AlertTitle>
        <Trans>{name} is connected</Trans>
      </AlertTitle>
    </Alert>
  ) : (
    <p className="text-sm text-muted-foreground" role="status">
      <Trans>Not connected yet. This page updates when you finish signing in.</Trans>
    </p>
  )
}

export function AssistantPage() {
  const { assistant } = useParams()
  const text = useApiText()
  const nameOf = useAssistantName()
  const grants = useGrants()
  const sends = useWorkspaceSettings().data?.bots_may_send
  const a = ASSISTANTS.find((x) => x.id === assistant)
  if (!a) return <Navigate to="/settings/connected-apps" replace />
  const name = nameOf(a)
  const url = mcpUrl()
  return (
    <SettingsPage
      part="connected-apps"
      back={{ label: <Trans>Connected apps</Trans>, to: "/settings/connected-apps" }}
      title={name}
    >
      <Loaded query={grants}>{(rows) => <State a={a} name={name} grants={rows} />}</Loaded>
      {a.cloud && !reachableFromCloud() && (
        <Alert>
          <AlertDescription>
            <Trans>
              {name} connects from its vendor's cloud, so it needs this server at a public https address. The panel is
              open at {url}, which it probably cannot reach.
            </Trans>
          </AlertDescription>
        </Alert>
      )}
      <SettingsPart title={<Trans>Server URL</Trans>}>
        <CopyText value={url} />
      </SettingsPart>
      <SettingsPart title={<Trans>Steps</Trans>}>
        <AssistantSteps id={a.id} clientName={name} />
        <a href={a.docs} target="_blank" rel="noreferrer" className="self-start text-sm underline">
          {a.id === "other" ? <Trans>Setup guide</Trans> : <Trans>{name} docs</Trans>}
        </a>
      </SettingsPart>
      <SettingsPart
        title={<Trans>Suggested scopes</Trans>}
        text={
          <Trans>
            The consent page ticks what the client asks for. Leave out what you do not want it to do; it never gets more
            than your role allows.
          </Trans>
        }
      >
        <ul className="flex list-disc flex-col gap-1.5 ps-5 text-sm">
          {SUGGESTED_SCOPES.map((s) => (
            <li key={s}>{text.scope[s]}</li>
          ))}
        </ul>
        {sends !== undefined && (
          <p className="text-sm text-muted-foreground">
            {sends ? (
              <Trans>
                <b>Bots may send</b> is on in this workspace, so an assistant with the scope to write messages can send
                replies itself. Without it, replies stay drafts.
              </Trans>
            ) : (
              <Trans>
                Replies the assistant writes are drafts: you or a teammate review them in the conversation and send
                them. It shows as you, via the assistant.
              </Trans>
            )}
          </p>
        )}
      </SettingsPart>
    </SettingsPage>
  )
}
