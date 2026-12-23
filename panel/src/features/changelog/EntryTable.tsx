import { Trans, useLingui } from "@lingui/react/macro"

import { ListTable, type ListColumn } from "@/components/List"
import { Pill } from "@/components/Pill"
import { ProductMark } from "@/components/ProductMark"
import { entryTitle, useLabelText } from "@/features/changelog/text"
import type { Rows } from "@/hooks/use-rows"
import type { Changelog, ChangelogEntrySummary, ChangelogLabel } from "@/lib/api"
import { formatShort } from "@/lib/format"
import { productOf, useProducts } from "@/lib/products"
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

export function EntryStatus({ e }: { e: ChangelogEntrySummary }) {
  const { i18n } = useLingui()
  if (e.schedule_failed)
    return (
      <Pill tone="bad">
        <Trans>Schedule failed</Trans>
      </Pill>
    )
  if (e.state === "scheduled" && e.publish_at) {
    const at = formatShort(e.publish_at, i18n.locale)
    return (
      <Pill tone="info">
        <Trans>Scheduled: {at}</Trans>
      </Pill>
    )
  }
  if (e.state === "published")
    return (
      <Pill tone="good">
        <Trans>Published</Trans>
      </Pill>
    )
  return (
    <Pill>
      <Trans>Draft</Trans>
    </Pill>
  )
}

export const whenOf = (e: ChangelogEntrySummary) => e.published_at ?? e.publish_at ?? e.created_at

export function EntryTable({
  list,
  changelogs,
  mailed,
  bulk,
  hidden,
  sort,
}: {
  list: Rows<ChangelogEntrySummary>
  changelogs: Changelog[]
  mailed: Map<string, number>
  bulk?: React.ReactNode
  hidden?: string[]
  sort?: ListColumn<ChangelogEntrySummary>["sort"]
}) {
  const { t, i18n } = useLingui()
  const products = useProducts()
  const members = useMemberMap()
  const labelText = useLabelText()
  const number = new Intl.NumberFormat(i18n.locale)
  const many = changelogs.length > 1
  const logOf = (e: ChangelogEntrySummary) => changelogs.find((c) => c.id === e.changelog_id)
  const titleOf = (e: ChangelogEntrySummary) =>
    entryTitle(e.translations, i18n.locale, logOf(e)?.default_locale ?? "") || t`Untitled`
  const columns: ListColumn<ChangelogEntrySummary>[] = [
    {
      key: "post",
      head: t`Post`,
      width: "minmax(240px,2fr)",
      main: true,
      sort,
      cell: (e) => {
        const author = e.created_by_member_id ? members.get(e.created_by_member_id) : undefined
        const log = logOf(e)
        const product = log ? productOf(products, log.inbox_id) : undefined
        const line = [
          product?.inbox.name ?? (many ? log?.name : undefined),
          ...e.labels.map((l) => labelText[l]),
          author ? memberName(author) : undefined,
        ].filter(Boolean)
        return (
          <span className="flex min-w-0 items-center gap-3">
            <ProductMark inbox={product?.inbox} />
            <span className="flex min-w-0 flex-col">
              <span dir="auto" className="truncate font-medium">
                {titleOf(e)}
              </span>
              {line.length > 0 && <span className="truncate text-[13px] text-ink-quiet">{line.join(" · ")}</span>}
            </span>
          </span>
        )
      },
    },
    { key: "state", head: t`Status`, width: "minmax(120px,0.8fr)", end: true, cell: (e) => <EntryStatus e={e} /> },
    {
      key: "date",
      head: t`Date`,
      width: "minmax(104px,0.7fr)",
      cell: (e) => <span className="text-ink-quiet">{formatShort(whenOf(e), i18n.locale)}</span>,
    },
    {
      key: "mail",
      head: t`E-mail`,
      width: "minmax(80px,0.5fr)",
      num: true,
      from: "md",
      phone: false,
      cell: (e) => {
        const sent = mailed.get(e.id)
        return sent === undefined ? "—" : number.format(sent)
      },
    },
  ]
  return (
    <ListTable
      label={list.title}
      columns={columns}
      rows={list.rows}
      rowKey={(e) => e.id}
      to={list.to}
      name={titleOf}
      selection={list.selection}
      cursorId={list.cursorId}
      bulk={bulk}
      hidden={hidden}
    />
  )
}
