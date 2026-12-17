import { Trans, useLingui } from "@lingui/react/macro"
import { CalendarClockIcon, FilePenLineIcon, FileTextIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { Checkbox } from "@/components/ui/checkbox"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { entryTitle, useLabelText } from "@/features/changelog/text"
import { StateBadge } from "@/features/public/PublishState"
import type { Rows } from "@/hooks/use-rows"
import type { Changelog, ChangelogEntrySummary, ChangelogLabel } from "@/lib/api"
import { formatShort } from "@/lib/format"
import { cn } from "@/lib/utils"
import { memberName, useMemberMap } from "@/lib/workspace"

const TONE: Record<ChangelogLabel, string> = {
  new: "bg-good",
  improved: "bg-chart-2",
  fixed: "bg-warn",
}

export function LabelChip({ label }: { label: ChangelogLabel }) {
  const text = useLabelText()
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border px-2 text-xs leading-5">
      <span aria-hidden className={cn("size-1.5 rounded-full", TONE[label])} />
      {text[label]}
    </span>
  )
}

function EntryStatus({ e }: { e: ChangelogEntrySummary }) {
  const { i18n } = useLingui()
  if (e.schedule_failed)
    return (
      <StateBadge tone="late">
        <Trans>Schedule failed</Trans>
      </StateBadge>
    )
  if (e.state === "scheduled" && e.publish_at) {
    const at = formatShort(e.publish_at, i18n.locale)
    return (
      <StateBadge tone="info">
        <Trans>Scheduled: {at}</Trans>
      </StateBadge>
    )
  }
  if (e.state === "published")
    return (
      <StateBadge tone="good">
        <Trans>Published</Trans>
      </StateBadge>
    )
  return (
    <StateBadge tone="muted">
      <Trans>Draft</Trans>
    </StateBadge>
  )
}

export const whenOf = (e: ChangelogEntrySummary) => e.published_at ?? e.publish_at ?? e.created_at

export function EntryTable({
  list,
  changelogs,
  mailed,
}: {
  list: Rows<ChangelogEntrySummary>
  changelogs: Changelog[]
  mailed: Map<string, number>
}) {
  const { t, i18n } = useLingui()
  const members = useMemberMap()
  const number = new Intl.NumberFormat(i18n.locale)
  const { selection, cursorId } = list
  const many = changelogs.some((c) => c.locales.length > 1)
  return (
    <Table
      aria-label={list.title}
      className="[&_td:first-child]:ps-4 [&_td:last-child]:pe-4 [&_th]:h-9 [&_th]:text-xs [&_th]:font-medium [&_th]:text-muted-foreground [&_th:first-child]:ps-4 [&_th:last-child]:pe-4"
    >
      <TableHeader>
        <TableRow>
          <TableHead className="w-10">
            <Checkbox
              aria-label={t`Select all shown`}
              checked={selection.all}
              indeterminate={selection.count > 0 && !selection.all}
              onCheckedChange={selection.toggleAll}
            />
          </TableHead>
          <TableHead>
            <Trans>Post</Trans>
          </TableHead>
          <TableHead className="max-lg:hidden">
            <Trans>Labels</Trans>
          </TableHead>
          <TableHead className="max-sm:hidden">
            <Trans>Status</Trans>
          </TableHead>
          <TableHead className="text-end max-md:hidden">
            <Trans>E-mail</Trans>
          </TableHead>
          <TableHead className="text-end max-sm:hidden">
            <Trans>Date</Trans>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {list.rows.map((e) => {
          const log = changelogs.find((c) => c.id === e.changelog_id)
          const title = entryTitle(e.translations, i18n.locale, log?.default_locale ?? "")
          const Icon =
            e.state === "published" ? FileTextIcon : e.state === "scheduled" ? CalendarClockIcon : FilePenLineIcon
          const author = e.created_by_member_id ? members.get(e.created_by_member_id) : undefined
          const sent = mailed.get(e.id)
          return (
            <TableRow
              key={e.id}
              data-row-id={e.id}
              data-state={selection.has(e.id) ? "selected" : undefined}
              className={cn("relative", cursorId === e.id && "bg-muted", e.schedule_failed && "bg-late/5")}
            >
              <TableCell className="relative z-1">
                <Checkbox
                  aria-label={t`Select ${title}`}
                  checked={selection.has(e.id)}
                  onCheckedChange={(_, { event }) =>
                    selection.toggle(e.id, event instanceof MouseEvent && event.shiftKey)
                  }
                />
              </TableCell>
              <TableCell className="w-full max-w-0">
                <span className="flex items-start gap-2">
                  <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <Link
                      to={list.to(e)}
                      dir="auto"
                      className="truncate font-medium outline-none after:absolute after:inset-0 focus-visible:underline"
                    >
                      {title || <Trans>Untitled</Trans>}
                    </Link>
                    <span className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      {author && <span className="truncate">{memberName(author)}</span>}
                      {many &&
                        e.translations.map((x) => (
                          <span key={x.locale} className="rounded border px-1 text-[11px] uppercase">
                            {x.locale.split("-")[0]}
                          </span>
                        ))}
                      <span className="sm:hidden">
                        <EntryStatus e={e} />
                      </span>
                    </span>
                  </span>
                </span>
              </TableCell>
              <TableCell className="max-lg:hidden">
                <span className="flex flex-wrap gap-1">
                  {e.labels.map((l) => (
                    <LabelChip key={l} label={l} />
                  ))}
                </span>
              </TableCell>
              <TableCell className="whitespace-nowrap max-sm:hidden">
                <EntryStatus e={e} />
              </TableCell>
              <TableCell className="text-end tabular-nums max-md:hidden">
                {sent === undefined ? "—" : number.format(sent)}
              </TableCell>
              <TableCell className="text-end whitespace-nowrap text-muted-foreground max-sm:hidden">
                {formatShort(whenOf(e), i18n.locale)}
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
