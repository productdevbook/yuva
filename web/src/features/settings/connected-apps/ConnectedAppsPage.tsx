import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { PlugIcon } from "lucide-react"
import { Link, useParams } from "react-router"

import { ErrorLine, useConfirm } from "@/components/common"
import { EmptyView } from "@/components/common/EmptyView"
import { ListRow } from "@/components/common/ListRow"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { CodeLine } from "@/components/common"
import { API_KEY_SCOPES, formatDate, formatDateTime, useEnumText } from "@/components/common/text"
import { Button } from "@/components/ui/button"
import {
  ASSISTANTS,
  grantsFor,
  mcpUrl,
  useAssistantName,
  type AssistantId,
} from "@/features/settings/connected-apps/assistants"
import { AssistantDetail } from "@/features/settings/connected-apps/AssistantPage"
import { useGrants, useRevokeGrant } from "@/features/settings/connected-apps/queries"
import { DeveloperHeader } from "@/features/settings/DeveloperTabs"
import { SettingsGroup, SettingsList } from "@/components/common/SettingsGroup"
import { Row, Rows, Section } from "@/components/common/FormParts"
import { Pill } from "@/components/common/ToneChip"
import type { OAuthGrant } from "@/lib/api"
import { useSession } from "@/lib/session"
import { useMemberMap } from "@/lib/workspace"

function GrantRow({ g, showMember, onRevoke }: { g: OAuthGrant; showMember: boolean; onRevoke: () => void }) {
  const { t, i18n } = useLingui()
  const text = useEnumText()
  const members = useMemberMap()
  const { membership } = useSession()
  const created = formatDateTime(g.created_at, i18n.locale)
  const used = g.last_used_at ? formatDateTime(g.last_used_at, i18n.locale) : null
  const member = members.get(g.member_id)
  const memberName =
    g.member_id === membership.member_id ? t`You` : member ? member.name || member.email : t`Deleted member`
  const allScopes = API_KEY_SCOPES.every((s) => g.scopes.includes(s))
  return (
    <Row className="items-start" data-testid="grant-row">
      <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-raise text-faint">
        <PlugIcon className="size-4" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex min-w-0 items-start justify-between gap-2">
          <p className="min-w-0 text-body font-medium break-words" data-testid="grant-client">
            {g.client.name}
          </p>
          <Button variant="plain" size="bar" className="-my-1" onClick={onRevoke} data-testid="grant-revoke">
            <Trans>Revoke</Trans>
          </Button>
        </div>
        <dl className="grid grid-cols-kv gap-x-3 gap-y-0.5 text-caption text-muted-foreground">
          {showMember && (
            <>
              <dt className="text-faint">
                <Trans>Member</Trans>
              </dt>
              <dd className="truncate" data-testid="grant-member">
                {memberName}
              </dd>
            </>
          )}
          <dt className="text-faint">
            <Trans>Access</Trans>
          </dt>
          <dd className="truncate" data-testid="grant-resource">
            {g.resource === "mcp" ? <Trans>MCP only</Trans> : <Trans>Full API</Trans>}
          </dd>
          <dt className="text-faint">
            <Trans>Scopes</Trans>
          </dt>
          <dd title={g.scopes.map((s) => text.scope[s]).join("\n")} data-testid="grant-scopes">
            {allScopes ? (
              <Trans>All scopes</Trans>
            ) : (
              <span className="flex flex-wrap gap-x-2 font-mono">
                {g.scopes.map((s) => (
                  <span key={s} className="whitespace-nowrap">
                    {s}
                  </span>
                ))}
              </span>
            )}
          </dd>
          <dt className="text-faint">
            <Trans>This month</Trans>
          </dt>
          <dd className="truncate" data-testid="grant-requests">
            <Plural value={g.requests_this_month} one="# request" other="# requests" />
          </dd>
        </dl>
        <p className="text-caption text-faint">
          <Trans>Connected {created}</Trans>
          {" · "}
          {used ? <Trans>last used {used}</Trans> : <Trans>never used</Trans>}
        </p>
      </div>
    </Row>
  )
}

function Assistants({ grants }: { grants: OAuthGrant[] | undefined }) {
  const { t, i18n } = useLingui()
  const { membership } = useSession()
  const nameOf = useAssistantName()
  const details: Record<AssistantId, React.ReactNode> = {
    claude: <Trans>claude.ai and Claude Desktop</Trans>,
    "claude-code": <Trans>From the terminal</Trans>,
    codex: <Trans>CLI and IDE extension</Trans>,
    chatgpt: <Trans>On the web</Trans>,
    cursor: <Trans>One-click install</Trans>,
    vscode: <Trans>One-click install</Trans>,
    other: <Trans>Any client that speaks MCP over HTTP</Trans>,
  }
  return (
    <>
      <SettingsList label={t`Assistants`}>
        {ASSISTANTS.map((a) => {
          const Icon = a.icon
          const mine = grants ? grantsFor(a, grants, membership.member_id, new Set()) : []
          const first = mine[0]
          const since = first ? formatDate(first.created_at, i18n.locale) : ""
          return (
            <ListRow
              key={a.id}
              to={a.id}
              rowId={a.id}
              testId="assistant-row"
              variant="two-line"
              icon={<Icon aria-hidden className="size-4 text-muted-foreground" />}
              sender={nameOf(a)}
              meta={
                first && (
                  <Pill tone="success">
                    <Trans>Connected</Trans>
                  </Pill>
                )
              }
              title={first ? <Trans>Connected on {since}</Trans> : details[a.id]}
              action={
                <Button size="bar" variant="line" render={<Link to={a.id} />}>
                  {first ? <Trans>Manage</Trans> : <Trans>Connect</Trans>}
                </Button>
              }
            />
          )
        })}
      </SettingsList>
    </>
  )
}

export function ConnectedAppsPage() {
  const { canManage } = useSession()
  const { assistant } = useParams<{ assistant?: AssistantId }>()
  const [confirm, confirmDialog] = useConfirm()
  const list = useGrants()
  const revoke = useRevokeGrant()
  if (assistant) return <AssistantDetail id={assistant} />
  return (
    <>
      <DeveloperHeader
        current="connected-apps"
        description={
          <Trans>
            Assistants work in Yuva through MCP on this server. They act as the member who connected them, with only the
            access that member approved. Drafts wait for review in Assistants.
          </Trans>
        }
      />
      <Section title={<Trans>Server URL</Trans>}>
        <CodeLine value={mcpUrl()} testId="connected-apps-url" />
      </Section>
      <Section title={<Trans>Connections</Trans>}>
        {list.isPending ? (
          <SettingsList>
            <ListSkeleton rows={2} />
          </SettingsList>
        ) : (list.data ?? []).length === 0 ? (
          <EmptyView
            icon={<PlugIcon aria-hidden className="size-6 text-faint" />}
            title={<Trans>No connected apps</Trans>}
            text={<Trans>Pick an assistant below to connect one.</Trans>}
            testId="connected-apps-empty"
          />
        ) : (
          <SettingsGroup flush>
            <Rows>
              {(list.data ?? []).map((g) => (
                <GrantRow
                  key={g.id}
                  g={g}
                  showMember={canManage}
                  onRevoke={() => {
                    const clientName = g.client.name
                    confirm({
                      title: <Trans>Revoke {clientName}?</Trans>,
                      description: <Trans>Its access ends at once. To use it again, connect it again.</Trans>,
                      confirm: <Trans>Revoke</Trans>,
                      run: () => revoke.mutate(g.id),
                    })
                  }}
                />
              ))}
            </Rows>
          </SettingsGroup>
        )}
        <ErrorLine error={list.error ?? revoke.error} />
      </Section>
      <Section title={<Trans>Connect an assistant</Trans>}>
        <Assistants grants={list.data} />
      </Section>
      {confirmDialog}
    </>
  )
}
