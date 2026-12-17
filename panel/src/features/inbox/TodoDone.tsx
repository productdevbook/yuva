import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { AlarmClockIcon, AtSignIcon, CheckIcon, CircleCheckIcon, HistoryIcon, SparklesIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { LinkButton } from "@/components/LinkButton"
import type { InboxAddress } from "@/features/inbox/address"
import { useAuthorLabel } from "@/features/inbox/authors"
import { useConversations, useCounts, useDrafts, useMentions } from "@/features/inbox/queries"
import { useHome } from "@/features/overview/queries"
import type { ConversationListItem } from "@/lib/api"
import { useMinute } from "@/lib/sla"
import { formatDuration, formatRelative, formatWhen } from "@/lib/format"

type Item = {
  key: string
  icon: React.ReactNode
  title: React.ReactNode
  text: React.ReactNode
  n: number
  to: string
  go: React.ReactNode
}

export function TodoDone({ address }: { address: InboxAddress }) {
  const { t, i18n } = useLingui()
  const label = useAuthorLabel()
  const counts = useCounts(undefined, null, address.product).data
  const drafts = useDrafts({}).data?.pages[0]
  const mentions = useMentions().data?.pages[0]
  const snoozedList = useConversations({ status: ["snoozed"] }, (counts?.snoozed ?? 0) > 0)
  const today = useHome(address.product).data?.activity.days.at(-1)
  const href = (view: string) => address.href({ view, assignee: undefined })
  const oldest = drafts?.items.reduce<string | undefined>(
    (a, x) => (!a || x.draft.created_at < a ? x.draft.created_at : a),
    undefined
  )
  const ago = oldest ? formatRelative(oldest, i18n.locale) : ""
  const mention = mentions?.items.find((m) => !m.seen)
  const who = mention ? label(mention.note.author) : ""
  const where = mention ? mention.conversation.subject || mention.conversation.contact.name || "" : ""
  const said = mention?.note.text ?? ""
  const now = useMinute()
  const next = (snoozedList.data?.pages[0]?.items ?? [])
    .filter((c) => c.snooze_until && Date.parse(c.snooze_until) > now)
    .reduce<ConversationListItem | undefined>(
      (a, c) => (!a || (c.snooze_until ?? "") < (a.snooze_until ?? "") ? c : a),
      undefined
    )
  const returns = next?.snooze_until ? formatWhen(next.snooze_until, i18n.locale) : ""
  const nextTitle = next ? next.subject.trim() || next.contact.name || next.contact.email || "" : ""
  const items: Item[] = [
    {
      key: "suggested",
      icon: <SparklesIcon />,
      title: <Trans>Suggested replies</Trans>,
      text: (
        <Plural
          value={Number(drafts?.total ?? 0)}
          one={`# reply waits for your review before it goes; it was written ${ago}.`}
          other={`# replies wait for your review before they go; the oldest was written ${ago}.`}
        />
      ),
      n: Number(drafts?.total ?? 0),
      to: href("suggested"),
      go: <Trans>Review</Trans>,
    },
    {
      key: "mentions",
      icon: <AtSignIcon />,
      title: <Trans>Mentions</Trans>,
      text: mention ? t`${who} mentioned you in “${where}”: “${said}”` : "",
      n: Number(mentions?.unseen ?? 0),
      to: mention ? address.href({ m: mention.note.id }, mention.conversation.id) : href("mentions"),
      go: <Trans>Open the note</Trans>,
    },
    {
      key: "snoozed",
      icon: <AlarmClockIcon />,
      title: <Trans>Snoozed</Trans>,
      text: next ? (
        t`The first returns ${returns}: “${nextTitle}”.`
      ) : (
        <Trans>They come back to the queue at the time chosen for each.</Trans>
      ),
      n: counts?.snoozed ?? 0,
      to: href("snoozed"),
      go: <Trans>Show</Trans>,
    },
    {
      key: "waiting",
      icon: <HistoryIcon />,
      title: <Trans>Waiting</Trans>,
      text: <Trans>These conversations wait for the customer’s reply.</Trans>,
      n: counts?.pending ?? 0,
      to: href("waiting"),
      go: <Trans>Show</Trans>,
    },
  ].filter((x) => x.n > 0)
  const closed = today?.closed ?? 0
  const mine = today?.closed_by_me ?? 0
  const median = today?.median_first_reply_seconds
  const reply = median ? formatDuration(median, i18n.locale) : ""
  return (
    <>
      <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
        <span className="mb-2 grid size-12 place-items-center rounded-full bg-good/10 text-good">
          <CircleCheckIcon className="size-6" />
        </span>
        <h2 className="text-lg font-medium">
          <Trans>All done</Trans>
        </h2>
        <p className="max-w-sm text-sm text-muted-foreground">
          <Trans>
            Nobody is waiting for your reply. A new conversation shows up on top and you get a notification.
          </Trans>
        </p>
      </div>
      {items.length > 0 && (
        <section aria-labelledby="waiting-elsewhere">
          <h3
            id="waiting-elsewhere"
            className="border-y bg-band px-4 py-2 text-[13px] font-medium text-muted-foreground"
          >
            <Trans>Not in the queue, but waiting for you</Trans>
          </h3>
          <ul>
            {items.map((x) => (
              <li key={x.key} className="flex items-center gap-3 border-t px-4 py-3 first:border-t-0">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground [&_svg]:size-4">
                  {x.icon}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-medium">{x.title}</span>
                  {x.text && <span className="truncate text-[13px] text-muted-foreground">{x.text}</span>}
                </span>
                <span className="rounded-full bg-foreground/5 px-2 text-xs leading-5 font-medium tabular-nums">
                  {new Intl.NumberFormat(i18n.locale).format(x.n)}
                </span>
                <LinkButton variant="outline" size="sm" to={x.to} className="max-md:h-10">
                  {x.go}
                </LinkButton>
              </li>
            ))}
          </ul>
        </section>
      )}
      {closed > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t bg-band px-4 py-2 text-[13px] text-muted-foreground">
          <CheckIcon aria-hidden className="size-3.5" />
          <span className="flex-1">
            <Plural
              value={closed}
              one="Today the team closed # conversation."
              other="Today the team closed # conversations."
            />
            {mine > 0 && ` ${t`${mine} of them by you.`}`}
            {reply && ` ${t`Median first reply ${reply}.`}`}
          </span>
          <Link to="/reports" className="font-medium text-primary hover:underline">
            <Trans>Open in Reports</Trans>
          </Link>
        </div>
      )}
    </>
  )
}
