import { Trans, useLingui } from "@lingui/react/macro"
import { ArrowRightIcon, ThumbsDownIcon, ThumbsUpIcon } from "lucide-react"
import { useState } from "react"
import { Link } from "@hamur/adapter-react"

import { Choices } from "@/components/Choices"
import { LinkButton } from "@/components/LinkButton"
import { PersonAvatar } from "@/components/PersonAvatar"
import { RowSkeletons } from "@/components/RowSkeletons"
import { SearchField } from "@/components/SearchField"
import { Button } from "@/components/ui/button"
import { Card } from "@/features/reports/Card"
import { addDays, ratedSince, useRecentConversations } from "@/features/reports/data"
import type { ReportPeriod } from "@/features/reports/period"
import type { ConversationListItem } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { formatShort } from "@/lib/format"
import { memberName, useInboxes, useMemberMap } from "@/lib/workspace"

const SHOWN = 7

function Comment({ c }: { c: ConversationListItem }) {
  const { t, i18n } = useLingui()
  const text = useEnumText()
  const members = useMemberMap()
  const inboxes = useInboxes().data ?? []
  const by = c.assignee_id ? members.get(c.assignee_id) : undefined
  const who = c.contact.name || c.contact.email || t`Visitor`
  const product = inboxes.find((i) => i.id === c.inbox_id)?.name
  if (!c.rating) return null
  return (
    <li className="border-t">
      <Link
        to={`/inbox/${c.id}`}
        className="grid grid-cols-[1rem_minmax(0,1fr)_auto] items-start gap-x-3 px-4 py-2.5 outline-none hover:bg-muted/50 focus-visible:bg-muted sm:px-[18px] md:grid-cols-[1rem_minmax(0,1fr)_10rem_6rem]"
      >
        {c.rating.rating === "good" ? (
          <ThumbsUpIcon className="mt-0.5 size-4 text-good" aria-label={t`Good`} />
        ) : (
          <ThumbsDownIcon className="mt-0.5 size-4 text-late" aria-label={t`Bad`} />
        )}
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="break-words" dir="auto">
            {c.rating.comment}
          </span>
          <span className="truncate text-[13px] text-muted-foreground">
            {[who, product, c.channel_kind && text.channel[c.channel_kind]].filter(Boolean).join(" · ")}
          </span>
        </span>
        <span className="flex items-center gap-2 text-[13px] max-md:hidden">
          {by && (
            <>
              <PersonAvatar name={memberName(by)} size="sm" />
              <span className="flex min-w-0 flex-col">
                <span className="truncate">{memberName(by)}</span>
                <span className="text-muted-foreground">
                  <Trans>replied</Trans>
                </span>
              </span>
            </>
          )}
        </span>
        <span className="text-end text-[13px] text-muted-foreground">
          {formatShort(c.rating.rated_at, i18n.locale)}
        </span>
      </Link>
    </li>
  )
}

export function Comments({ period }: { period: ReportPeriod }) {
  const { t, i18n } = useLingui()
  const [only, setOnly] = useState<"all" | "bad" | "good">("all")
  const [q, setQ] = useState("")
  const [all, setAll] = useState(false)
  const { range, product } = period
  const since = new Date(`${range.from}T00:00:00`).toISOString()
  const until = new Date(`${addDays(range.to, 1)}T00:00:00`).toISOString()
  const recent = useRecentConversations(since, product)
  const written = ratedSince(recent.data?.items ?? [], since).filter(
    (c) => c.rating?.comment && c.rating.rated_at < until
  )
  const needle = q.trim().toLocaleLowerCase(i18n.locale)
  const shown = written
    .filter((c) => only === "all" || c.rating?.rating === only)
    .filter(
      (c) =>
        !needle ||
        [c.rating?.comment, c.contact.name, c.contact.email].some((s) =>
          s?.toLocaleLowerCase(i18n.locale).includes(needle)
        )
    )
  const visible = all ? shown : shown.slice(0, SHOWN)
  const number = new Intl.NumberFormat(i18n.locale)
  return (
    <Card
      title={<Trans>What people wrote</Trans>}
      note={!recent.isPending && number.format(written.length)}
      actions={
        <LinkButton variant="link" size="sm" className="text-primary" to="/inbox?view=done">
          <Trans>Open in the inbox</Trans>
          <ArrowRightIcon data-icon="inline-end" />
        </LinkButton>
      }
      footer={
        shown.length > SHOWN && (
          <>
            <span className="flex-1">
              {all ? (
                <Trans>The newest on top.</Trans>
              ) : (
                <Trans>
                  {number.format(SHOWN)} of {number.format(shown.length)} comments; the newest on top.
                </Trans>
              )}
            </span>
            <Button variant="outline" size="sm" className="bg-background" onClick={() => setAll(!all)}>
              {all ? <Trans>Show fewer</Trans> : <Trans>Show all</Trans>}
            </Button>
          </>
        )
      }
    >
      {written.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 px-4 pb-3 sm:px-[18px]">
          <Choices
            size="sm"
            label={t`Show`}
            value={only}
            onChange={setOnly}
            options={[
              ["all", t`All`],
              ["bad", t`Bad only`],
              ["good", t`Good only`],
            ]}
          />
          <SearchField label={t`Search comments and people`} value={q} onChange={setQ} />
        </div>
      )}
      {recent.isPending ? (
        <div className="px-4 pb-4">
          <RowSkeletons count={3} />
        </div>
      ) : visible.length > 0 ? (
        <ul aria-label={t`What people wrote`}>
          {visible.map((c) => (
            <Comment key={c.id} c={c} />
          ))}
        </ul>
      ) : (
        <p className="border-t px-4 py-8 text-center text-sm text-muted-foreground">
          <Trans>Nobody left a comment with a rating in this period.</Trans>
        </p>
      )}
    </Card>
  )
}
