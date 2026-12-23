import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { KeyRoundIcon, SparklesIcon } from "lucide-react"
import { useEffect, useMemo, useRef } from "react"
import { Link, useRouter } from "@hamur/adapter-react"

import { EmptyPage } from "@/components/EmptyPage"
import { LinkButton } from "@/components/LinkButton"
import { ListError } from "@/components/ListError"
import { RowSkeletons } from "@/components/RowSkeletons"
import { useDraftActions } from "@/features/conversation/queries"
import { BandMenu } from "@/features/inbox/BandFilters"
import type { ListProps } from "@/features/inbox/ConversationList"
import { DraftCard } from "@/features/inbox/drafts/DraftCard"
import { ListHead } from "@/features/inbox/ListHead"
import { useListCursor } from "@/features/inbox/listCursor"
import { MoreButton } from "@/features/inbox/MoreButton"
import { useDrafts } from "@/features/inbox/queries"
import type { DraftAuthorKind, DraftItem } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { useErrorText } from "@/lib/errors"
import { formatWait } from "@/lib/format"
import { useMinute } from "@/lib/sla"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"

const AUTHORS = ["bot", "assistant", "member"] as const

function useTotal(inbox_id: string | undefined, author?: DraftAuthorKind) {
  return Number(useDrafts({ inbox_id, author }).data?.pages[0]?.total ?? 0)
}

export function SuggestedDrafts({ address, views, onRows }: ListProps) {
  const { t, i18n } = useLingui()
  const { navigate } = useRouter()
  const errorText = useErrorText()
  const now = useMinute()
  const [confirm, confirmDialog] = useConfirm()
  const { discard } = useDraftActions()
  const scroller = useRef<HTMLDivElement>(null)
  const { id, scope, href, params } = address
  const raw = params.get("author") ?? ""
  const author = (AUTHORS as readonly string[]).includes(raw) ? (raw as DraftAuthorKind) : undefined
  const oldest = params.get("order") === "oldest"
  const inbox_id = scope?.inboxes.length === 1 ? scope.id : undefined
  const list = useDrafts({ inbox_id, author })
  const totals = {
    all: useTotal(inbox_id),
    bot: useTotal(inbox_id, "bot"),
    assistant: useTotal(inbox_id, "assistant"),
    member: useTotal(inbox_id, "member"),
  }
  const items = useMemo(() => {
    const all = (list.data?.pages.flatMap((p) => p.items) ?? []).filter(
      (x) => !scope || scope.inboxes.some((i) => i.id === x.conversation.inbox_id)
    )
    return oldest ? all.toReversed() : all
  }, [list.data, scope, oldest])
  const linkOf = (x: DraftItem) => href({ m: x.draft.id }, x.conversation.id)
  const editOf = (x: DraftItem) => href({ draft: x.draft.id }, x.conversation.id)
  const rows = useMemo(() => items.map((x) => ({ id: x.draft.id })), [items])
  const currentDraft = params.get("draft") ?? params.get("m")
  const { cursorId } = useListCursor(
    rows,
    id ? currentDraft : null,
    (draftId) => {
      const x = items.find((i) => i.draft.id === draftId)
      if (x) void navigate(linkOf(x))
    },
    true,
    scroller,
    !id,
    !id
  )
  const ids = useMemo(() => [...new Set(items.map((x) => x.conversation.id))], [items])
  useEffect(() => onRows(ids), [onRows, ids])
  const first = items.reduce<DraftItem | undefined>(
    (a, x) => (!a || x.draft.created_at < a.draft.created_at ? x : a),
    undefined
  )
  const failed = items.filter((x) => x.draft.send_error)
  const n = totals.all
  const age = first ? formatWait(Math.max(60, (now - Date.parse(first.draft.created_at)) / 1000), i18n.locale) : ""
  const broken = failed[0]
  const notSent = failed.length
  const onDiscard = (x: DraftItem) =>
    confirm({
      title: <Trans>Delete this draft?</Trans>,
      description: <Trans>Nobody can send it afterwards.</Trans>,
      confirm: <Trans>Delete</Trans>,
      run: () =>
        discard.mutate(x.draft, {
          onSuccess: () => toast(t`Draft deleted`),
          onError: (e) => toast(errorText(e)),
        }),
    })
  const tabs: [string, string, number][] = [
    ["", t`Everyone`, totals.all],
    ["bot", t`Bots`, totals.bot],
    ["assistant", t`Assistants`, totals.assistant],
    ["member", t`Members`, totals.member],
  ]
  return (
    <>
      <ListHead
        address={address}
        views={views}
        search={false}
        action={
          <LinkButton variant="outline" to="/settings/connected-apps" className="max-md:hidden">
            <KeyRoundIcon data-icon="inline-start" />
            <Trans>Bots and connected apps</Trans>
          </LinkButton>
        }
        text={
          <>
            <p>
              <Trans>
                Replies assistants, bots and you prepared; each waits here until someone sends or deletes it. None goes
                out by itself.
              </Trans>
            </p>
            {n > 0 && (
              <p className="text-sm text-foreground">
                <Plural
                  value={n}
                  one={`# draft is waiting to be sent, for ${age}.`}
                  other={`# drafts are waiting to be sent, the oldest for ${age}.`}
                />{" "}
                {broken && (
                  <>
                    <span className="font-medium">{t`${notSent} not sent:`}</span> {broken.draft.send_error?.detail}{" "}
                    <Link to={editOf(broken)} className="font-medium text-primary hover:underline">
                      <Trans>Go to the draft</Trans>
                    </Link>
                  </>
                )}
              </p>
            )}
          </>
        }
      />
      <div className="flex min-h-0 flex-1 flex-col gap-3 pb-4 sm:overflow-y-auto">
        <ListError error={list.error} onRetry={() => void list.refetch()} />
        <section ref={scroller} aria-label={t`Drafts`} className="border-y">
          <div className="flex min-h-11 flex-wrap items-center gap-3 border-b bg-band px-4 py-1.5 text-sm">
            <span className="text-muted-foreground max-sm:hidden">
              <Trans>Written by</Trans>
            </span>
            <nav aria-label={t`Written by`} className="flex items-center gap-1 overflow-x-auto [scrollbar-width:none]">
              {tabs.map(([key, label, count]) => (
                <Link
                  key={key}
                  to={href({ author: key || undefined })}
                  aria-current={(author ?? "") === key ? "page" : undefined}
                  className={cn(
                    "flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2.5 whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:h-10",
                    (author ?? "") === key
                      ? "bg-background font-medium shadow-xs ring-1 ring-border"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {label}
                  {count > 0 && (
                    <span className="rounded-full bg-foreground/5 px-1.5 text-xs leading-5 tabular-nums">{count}</span>
                  )}
                </Link>
              ))}
            </nav>
            <span className="ms-auto">
              <BandMenu
                name={t`Ordering`}
                value={oldest ? "oldest" : "newest"}
                options={[
                  ["newest", t`Newest first`],
                  ["oldest", t`Oldest first`],
                ]}
                onPick={(v) => void navigate(href({ order: v === "oldest" ? v : undefined }))}
                strong
              />
            </span>
          </div>
          {list.isPending && <RowSkeletons />}
          {list.data && items.length === 0 && !list.hasNextPage && (
            <EmptyPage
              icon={<SparklesIcon />}
              title={<Trans>No drafts are waiting</Trans>}
              text={
                <Trans>
                  Replies an assistant, a bot or a teammate drafts show up here until someone sends or discards them.
                </Trans>
              }
            />
          )}
          {items.map((x) => (
            <DraftCard
              key={x.draft.id}
              x={x}
              to={linkOf(x)}
              edit={editOf(x)}
              current={x.draft.id === cursorId || (!!id && x.draft.id === currentDraft)}
              onDiscard={onDiscard}
            />
          ))}
        </section>
        <MoreButton query={list} />
        <p className="px-4 text-center text-[13px] text-muted-foreground max-md:hidden">
          <Trans>
            Everyone who sees the conversation sees a bot’s drafts; drafts you write in the panel or with a connected
            app only you see.
          </Trans>
        </p>
      </div>
      {confirmDialog}
    </>
  )
}
