import { Plural, Select, Trans, useLingui } from "@lingui/react/macro"
import { BotIcon, InfoIcon, PlugIcon, SparklesIcon } from "lucide-react"
import { useState } from "react"
import { Link, useSearchParams } from "react-router"

import { ErrorLine, useConfirm } from "@/components/common"
import { EmptyView } from "@/components/common/EmptyView"
import { GroupHeader } from "@/components/common/GroupHeader"
import { ListRow } from "@/components/common/ListRow"
import { Notice } from "@/components/common/Notice"
import { formatRelative } from "@/components/common/text"
import { PageHeader } from "@/components/shell/PageHeader"
import { ViewTabs } from "@/components/shell/ViewTabs"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { useInboxFilter } from "@/features/inbox/inboxFilter"
import { Ago } from "@/components/common/Ago"
import { ProductTag } from "@/components/common/ProductTag"
import { useDrafts } from "@/features/inbox/queries"
import { messageLink, MoreButton, useAuthorLabel } from "@/features/inbox/SidePanels"
import { ASSISTANTS, grantsFor, useAssistantName } from "@/features/settings/connected-apps/assistants"
import { useGrants, useRevokeGrant, useWorkspaceSettings } from "@/features/settings/connected-apps/queries"
import { LoadProblem } from "@/features/reports/parts"
import type { DraftAuthorKind, DraftItem, OAuthGrant } from "@/lib/api"
import { useSession } from "@/lib/session"

type AuthorChip = "all" | DraftAuthorKind
type Show = AuthorChip | "apps"

const SHOWN: readonly Show[] = ["all", "bot", "assistant", "member", "apps"]

const lede = "mx-4 mt-3 text-small phone:mx-3"

function KindTag({ kind }: { kind: DraftAuthorKind }) {
  return (
    <span className="shrink-0 rounded-sm border px-1.5 text-tiny leading-4 font-medium text-muted-foreground">
      {kind === "assistant" ? <Trans>Assistant</Trans> : kind === "bot" ? <Trans>Bot</Trans> : <Trans>Member</Trans>}
    </span>
  )
}

function DraftRow({ item }: { item: DraftItem }) {
  const label = useAuthorLabel()
  const d = item.draft
  const author = label(d.author)
  const contact = item.conversation.contact.name || item.conversation.contact.email || ""
  const subject = item.conversation.subject
  const body = d.kind === "forward" ? [d.forward?.to.join(", "), d.body].filter(Boolean).join(" · ") : d.body
  return (
    <ListRow
      variant="two-line"
      to={messageLink(item.conversation.id, d.id)}
      testId="draft-row"
      icon={<SparklesIcon aria-hidden className="size-3.5 text-muted-foreground" />}
      sender={
        <span className="inline-flex max-w-full min-w-0 items-center gap-1.5 align-top">
          <span className="min-w-0 truncate">
            {d.kind === "forward" ? <Trans>Forward draft by {author}</Trans> : <Trans>Draft by {author}</Trans>}
          </span>
          <KindTag kind={d.author.type === "bot" ? "bot" : d.author.via ? "assistant" : "member"} />
          <ProductTag id={item.conversation.inbox_id} />
        </span>
      }
      title={subject || contact}
      secondary={body}
      date={<Ago iso={d.created_at} />}
    />
  )
}

function useDraftsView(author: AuthorChip) {
  const { t } = useLingui()
  const [inboxId] = useInboxFilter()
  const filter = inboxId || undefined
  const all = useDrafts({ inbox_id: filter })
  const bots = useDrafts({ inbox_id: filter, author: "bot" })
  const assistants = useDrafts({ inbox_id: filter, author: "assistant" })
  const members = useDrafts({ inbox_id: filter, author: "member" })
  const byAuthor = { all, bot: bots, assistant: assistants, member: members }
  const drafts = byAuthor[author]
  const count = (k: AuthorChip) => Number(byAuthor[k].data?.pages[0]?.total ?? 0)
  const items = drafts.data?.pages.flatMap((p) => p.items) ?? []
  const chips: [AuthorChip, string, number][] = [
    ["all", t`Drafts waiting`, count("all")],
    ["bot", t`Bots`, count("bot")],
    ["assistant", t`Assistants`, count("assistant")],
    ["member", t`Members`, count("member")],
  ]
  return { author, drafts, items, total: count("all"), chips }
}

function Drafts({ view }: { view: ReturnType<typeof useDraftsView> }) {
  const { author, drafts, items, total } = view
  const workspace = useWorkspaceSettings()
  return (
    <>
      {workspace.data && (
        <Notice icon={InfoIcon} className={lede} data-testid="drafts-note">
          <p className="m-0">
            {workspace.data.bots_may_send ? (
              <Trans>
                Assistants and API keys may send replies themselves: <b>Bots may send</b> is on in this workspace.
              </Trans>
            ) : (
              <Trans>
                Assistants and API keys write drafts; a member reviews and sends them. <b>Bots may send</b> is off in
                this workspace.
              </Trans>
            )}{" "}
            <Link
              to="/settings/api-keys"
              className="text-foreground underline-offset-4 outline-none hover:underline focus-visible:underline"
              data-testid="drafts-note-link"
            >
              <Trans>Change in API & MCP</Trans>
            </Link>
            <span className="sr-only" data-testid="drafts-total">
              {total}
            </span>
          </p>
        </Notice>
      )}
      {drafts.isPending && (
        <div aria-busy="true" className="flex flex-col gap-3 px-4 pt-3 phone:px-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      )}
      {drafts.error && <LoadProblem error={drafts.error} onRetry={() => void drafts.refetch()} testId="drafts-error" />}
      {drafts.data && items.length === 0 && author === "all" && (
        <EmptyView
          className="flex-1"
          icon={<BotIcon aria-hidden className="size-6.5 text-faint" />}
          testId="drafts-empty"
          title={<Trans>No drafts are waiting</Trans>}
          text={
            <Trans>
              Replies an assistant, a bot or a teammate drafts show up here until someone sends or discards them.
            </Trans>
          }
        />
      )}
      {drafts.data && items.length === 0 && author !== "all" && (
        <EmptyView
          className="flex-1"
          icon={<BotIcon aria-hidden className="size-6.5 text-faint" />}
          testId="drafts-empty-filtered"
          title={
            <Select
              value={author}
              _bot="No drafts by bots"
              _assistant="No drafts by assistants"
              _member="No drafts by members"
              other="No drafts by this author"
            />
          }
          text={<Trans>Nothing from this kind of author is waiting for review.</Trans>}
          action={
            <Button variant="outline" size="bar" render={<Link to="/assistants" />}>
              <Trans>Show all authors</Trans>
            </Button>
          }
        />
      )}
      {items.length > 0 && (
        <ul className="m-0 flex list-none flex-col p-0" data-testid="draft-list">
          {items.map((x) => (
            <DraftRow key={x.draft.id} item={x} />
          ))}
        </ul>
      )}
      <MoreButton query={drafts} />
    </>
  )
}

function useRevoker() {
  const [confirm, dialog] = useConfirm()
  const revoke = useRevokeGrant()
  const ask = (g: OAuthGrant) => {
    const clientName = g.client.name
    confirm({
      title: <Trans>Revoke {clientName}?</Trans>,
      description: <Trans>Its access ends at once. To use it again, connect it again.</Trans>,
      confirm: <Trans>Revoke</Trans>,
      run: () => revoke.mutate(g.id),
    })
  }
  return { ask, dialog, error: revoke.error }
}

function AppRow({ g, onRevoke }: { g: OAuthGrant; onRevoke: () => void }) {
  const { i18n } = useLingui()
  const a = ASSISTANTS.find((x) => x.matches(g))
  const Icon = a?.icon ?? PlugIcon
  const used = g.last_used_at ? formatRelative(g.last_used_at, i18n.locale) : null
  return (
    <ListRow
      to={a ? `/settings/connected-apps/${a.id}` : "/settings/connected-apps"}
      testId="assistant-grant-row"
      icon={<Icon className="size-4 text-muted-foreground" />}
      title={g.client.name}
      secondary={
        <>
          {used ? <Trans>Last used {used}</Trans> : <Trans>Not used yet</Trans>}
          {" · "}
          <Plural value={g.requests_this_month} one="# request this month" other="# requests this month" />
        </>
      }
      meta={g.resource === "mcp" ? <Trans>MCP only</Trans> : <Trans>Full API</Trans>}
      action={
        <Button variant="plain-bad" size="bar" onClick={onRevoke}>
          <Trans>Revoke</Trans>
        </Button>
      }
    />
  )
}

function Apps() {
  const { t } = useLingui()
  const { membership } = useSession()
  const nameOf = useAssistantName()
  const grants = useGrants()
  const revoker = useRevoker()
  const [open, setOpen] = useState(true)
  const apps = grants.data ?? []
  const others = ASSISTANTS.filter((a) => grantsFor(a, apps, membership.member_id, new Set()).length === 0)
  return (
    <>
      <Notice icon={InfoIcon} className={lede}>
        <p className="m-0">
          <Trans>
            Assistants work in Yuva through MCP, acting as the member who connected them, with only the access that
            member approved.
          </Trans>
        </p>
      </Notice>
      {grants.isPending && (
        <div aria-busy="true" className="flex flex-col gap-3 px-4 pt-3 phone:px-3">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
        </div>
      )}
      {grants.error ? (
        <LoadProblem error={grants.error} onRetry={() => void grants.refetch()} testId="assistants-apps-error" />
      ) : (
        <ErrorLine error={revoker.error} className="px-4 pt-3 phone:px-3" />
      )}
      {apps.length > 0 && (
        <ul className="m-0 flex list-none flex-col p-0" data-testid="assistant-grants">
          {apps.map((g) => (
            <AppRow key={g.id} g={g} onRevoke={() => revoker.ask(g)} />
          ))}
        </ul>
      )}
      {grants.data && others.length > 0 && (
        <section className="flex flex-col">
          <GroupHeader
            name={apps.length > 0 ? t`Add another` : t`Connect an assistant`}
            count={others.length}
            open={open}
            onToggle={() => setOpen(!open)}
            testId="assistants-add"
          />
          {open && (
            <ul className="m-0 flex list-none flex-col p-0">
              {others.map((a) => {
                const Icon = a.icon
                return (
                  <ListRow
                    key={a.id}
                    to={`/settings/connected-apps/${a.id}`}
                    icon={<Icon className="size-4 text-muted-foreground" />}
                    title={nameOf(a)}
                    meta={<Trans>Set up</Trans>}
                  />
                )
              })}
            </ul>
          )}
        </section>
      )}
      {revoker.dialog}
    </>
  )
}

export function AssistantsPage() {
  const { t } = useLingui()
  const [params] = useSearchParams()
  const raw = params.get("show")
  const show = SHOWN.find((k) => k === raw) ?? "all"
  const view = useDraftsView(show === "apps" ? "all" : show)
  const grants = useGrants()
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background" data-testid="assistants-panel">
      <PageHeader
        title={t`Assistants`}
        primary={{ label: t`Connect an assistant`, to: "/settings/connected-apps", testId: "assistants-connect" }}
      />
      <ViewTabs
        current={show}
        label={t`Show`}
        tabs={[
          ...view.chips.map(([k, label, n]) => ({
            key: k,
            label,
            count: n,
            to: k === "all" ? "/assistants" : `/assistants?show=${k}`,
            testId: `draft-chip-${k}`,
          })),
          {
            key: "apps",
            label: t`Connected apps`,
            count: grants.data?.length,
            to: "/assistants?show=apps",
            testId: "assistants-tab-apps",
          },
        ]}
      />
      <div className="pb-page flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto">
        {show === "apps" ? <Apps /> : <Drafts view={view} />}
      </div>
    </div>
  )
}
