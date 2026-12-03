import { Trans, useLingui } from "@lingui/react/macro"
import { AtSignIcon, CheckCheckIcon, CheckIcon } from "lucide-react"
import { useState } from "react"
import { Link, useNavigate, useSearchParams } from "react-router"

import { dayOf, ErrorLine, groupRuns, useDayLabel } from "@/components/common"
import { EmptyView } from "@/components/common/EmptyView"
import { BulkBar } from "@/components/common/BulkBar"
import { GroupHeader } from "@/components/common/GroupHeader"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { SelectAllRow } from "@/components/common/SelectAllRow"
import { ListRow } from "@/components/common/ListRow"
import { PageHeader } from "@/components/shell/PageHeader"
import { ViewTabs } from "@/components/shell/ViewTabs"
import { Button } from "@/components/ui/button"
import { useInboxFilter } from "@/features/inbox/inboxFilter"
import { Ago } from "@/components/common/Ago"
import { useProductTag } from "@/components/common/ProductTag"
import { useMarkAllMentionsSeen, useMarkMentionSeen, useMentions } from "@/features/inbox/queries"
import { useSelection } from "@/hooks/use-selection"
import type { Member, Mention, MessageAuthor } from "@/lib/api"
import { useMemberMap } from "@/lib/workspace"

export function messageLink(conversationId: string, messageId: string) {
  return `/conversations/${conversationId}?m=${messageId}`
}

export function useAuthorLabel() {
  const { t } = useLingui()
  const members = useMemberMap()
  return (a: MessageAuthor) => {
    const member: Member | undefined = a.member_id ? members.get(a.member_id) : undefined
    const name =
      a.type === "bot"
        ? a.name || t`Bot`
        : a.type === "member"
          ? member
            ? member.name || member.email
            : t`Deleted member`
          : a.name || t`Contact`
    const via = a.via
    return via ? t`${name} via ${via}` : name
  }
}

export function MoreButton({
  query,
}: {
  query: { hasNextPage: boolean; isFetchingNextPage: boolean; fetchNextPage: () => unknown }
}) {
  if (!query.hasNextPage) return null
  return (
    <div className="flex justify-center pt-2">
      <Button variant="ghost" size="sm" onClick={() => void query.fetchNextPage()} disabled={query.isFetchingNextPage}>
        <Trans>Show more</Trans>
      </Button>
    </div>
  )
}

type MentionTab = "unread" | "all"

function Highlighted({ text }: { text: string }) {
  return text.split(/(@[^\s@,.?!]+)/).map((part, i) =>
    part.startsWith("@") ? (
      <span key={i} className="font-medium text-brand">
        {part}
      </span>
    ) : (
      part
    )
  )
}

function MentionRow({
  item,
  check,
}: {
  item: Mention
  check: { checked: boolean; selecting: boolean; onToggle: (range: boolean) => void }
}) {
  const { t } = useLingui()
  const navigate = useNavigate()
  const seen = useMarkMentionSeen()
  const label = useAuthorLabel()
  const productOf = useProductTag()
  const who = label(item.note.author)
  const contact = item.conversation.contact.name || item.conversation.contact.email || ""
  const subject = item.conversation.subject
  const to = messageLink(item.conversation.id, item.note.id)
  const product = productOf(item.conversation.inbox_id)
  const aria = subject
    ? t`${who} mentioned you in ${contact}, ${subject}. Open the conversation`
    : t`${who} mentioned you in ${contact}. Open the conversation`
  const open = () => {
    if (!item.seen) seen.mutate(item.note.id)
    navigate(to)
  }
  return (
    <ListRow
      variant="two-line"
      onClick={open}
      label={aria}
      unread={!item.seen}
      check={{ ...check, name: who }}
      testId="mention-row"
      icon={
        item.seen ? (
          <AtSignIcon aria-hidden className="size-3.5 text-muted-foreground" />
        ) : (
          <span
            className="size-2 rounded-full bg-brand"
            role="img"
            aria-label={t`Unread`}
            data-testid="mention-unseen"
          />
        )
      }
      sender={who}
      title={subject || contact}
      secondary={
        <>
          {product && `${product.name} · `}
          <Highlighted text={item.note.text} />
        </>
      }
      date={<Ago iso={item.note.created_at} />}
      action={
        !item.seen && (
          <Button
            variant="ghost"
            size="icon-bar"
            onClick={() => seen.mutate(item.note.id)}
            disabled={seen.isPending}
            aria-label={t`Mark as read`}
            title={t`Mark as read`}
            data-testid="mention-read"
          >
            <CheckIcon aria-hidden />
          </Button>
        )
      }
    />
  )
}

export function MentionsPage() {
  const { t } = useLingui()
  const mentions = useMentions()
  const markAll = useMarkAllMentionsSeen()
  const dayLabel = useDayLabel()
  const [params] = useSearchParams()
  const [inboxId] = useInboxFilter()
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set())
  const seenOne = useMarkMentionSeen()
  const all = mentions.data?.pages.flatMap((p) => p.items) ?? []
  const inScope = all.filter((m) => !inboxId || m.conversation.inbox_id === inboxId)
  const unseen = inboxId ? inScope.filter((m) => !m.seen).length : Number(mentions.data?.pages[0]?.unseen ?? 0)
  const shown = params.get("show")
  const tab: MentionTab = shown === "all" || shown === "unread" ? shown : unseen > 0 ? "unread" : "all"
  const items = tab === "unread" ? inScope.filter((m) => !m.seen) : inScope
  const sel = useSelection(
    items.filter((m) => !closed.has(dayOf(m.note.created_at))).map((m) => m.note.id),
    tab
  )
  const chosenUnseen = items.filter((m) => sel.has(m.note.id) && !m.seen)
  const readChosen = async () => {
    for (const m of chosenUnseen) await seenOne.mutateAsync(m.note.id)
    sel.stop()
  }
  const toggle = (key: string) =>
    setClosed((cur) => {
      const next = new Set(cur)
      if (!next.delete(key)) next.add(key)
      return next
    })
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background" data-testid="mentions-panel">
      <PageHeader
        title={t`Mentions`}
        actions={
          unseen > 0 && (
            <Button
              variant="ghost"
              size="bar"
              disabled={markAll.isPending}
              onClick={() => markAll.mutate()}
              aria-label={t`Mark all as read`}
              data-testid="mentions-mark-all"
            >
              <CheckCheckIcon aria-hidden />
              <span data-label>
                <Trans>Mark all as read</Trans>
              </span>
            </Button>
          )
        }
      />
      <ViewTabs
        current={tab}
        label={t`Mentions`}
        tabs={[
          {
            key: "unread",
            label: t`Unread`,
            count: unseen,
            to: "/mentions?show=unread",
            testId: "mentions-tab-unread",
          },
          {
            key: "all",
            label: t`All mentions`,
            count: inScope.length,
            to: "/mentions?show=all",
            testId: "mentions-tab-all",
          },
        ]}
      />
      <SelectAllRow selection={sel} total={items.length} label={t`Select all`}>
        <Trans>Select all</Trans>
      </SelectAllRow>
      <div className="flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto" data-testid="mention-list">
        <ErrorLine error={mentions.error} className="px-4 pt-3 phone:px-3" />
        <ErrorLine error={markAll.error} className="px-4 pt-3 phone:px-3" />
        {mentions.isPending && <ListSkeleton />}
        {mentions.data && inScope.length === 0 && (
          <EmptyView
            look="hero"
            className="flex-1"
            icon={<AtSignIcon aria-hidden className="size-6.5 text-faint" />}
            title={<Trans>Nobody has mentioned you yet</Trans>}
            text={<Trans>When a teammate writes @ and your name in a note, the note shows up here.</Trans>}
          />
        )}
        {mentions.data && inScope.length > 0 && items.length === 0 && (
          <EmptyView
            look="hero"
            className="flex-1"
            icon={<CheckCheckIcon aria-hidden className="size-6.5 text-ok" />}
            testId="mentions-read"
            title={<Trans>You have read every mention.</Trans>}
            action={
              <Button
                variant="line"
                size="bar-tall"
                render={<Link to="/mentions?show=all" />}
                data-testid="mentions-see-all"
              >
                <Trans>See all mentions</Trans>
              </Button>
            }
          />
        )}
        {items.length > 0 && (
          <ul className="m-0 flex list-none flex-col p-0" aria-label={t`Mentions`}>
            {groupRuns(items, (m) => dayOf(m.note.created_at)).map((g) => (
              <li key={g.key} className="flex flex-col">
                <GroupHeader
                  name={dayLabel(g.items[0].note.created_at)}
                  count={g.items.length}
                  open={!closed.has(g.key)}
                  onToggle={() => toggle(g.key)}
                />
                {!closed.has(g.key) && (
                  <ul className="m-0 flex list-none flex-col p-0">
                    {g.items.map((m) => (
                      <MentionRow
                        key={m.note.id}
                        item={m}
                        check={{
                          checked: sel.has(m.note.id),
                          selecting: sel.selecting,
                          onToggle: (range) => sel.toggle(m.note.id, range),
                        }}
                      />
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        )}
        <MoreButton query={mentions} />
      </div>
      <BulkBar
        selection={sel}
        busy={seenOne.isPending}
        placement="dock"
        actions={[
          {
            key: "read",
            label: <Trans>Mark as read</Trans>,
            disabled: chosenUnseen.length === 0 || seenOne.isPending,
            onClick: () => void readChosen(),
            testId: "mentions-read-selected",
          },
        ]}
      />
    </div>
  )
}
