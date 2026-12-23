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
  bulk,
  sort,
}: {
  list: Rows<ChangelogEntrySummary>
  changelogs: Changelog[]
  bulk?: React.ReactNode
  sort?: ListColumn<ChangelogEntrySummary>["sort"]
}) {
  const { t, i18n } = useLingui()
  const products = useProducts()
  const labelText = useLabelText()
  const many = changelogs.length > 1
  const logOf = (e: ChangelogEntrySummary) => changelogs.find((c) => c.id === e.changelog_id)
  const titleOf = (e: ChangelogEntrySummary) =>
    entryTitle(e.translations, i18n.locale, logOf(e)?.default_locale ?? "") || t`Untitled`
  const columns: ListColumn<ChangelogEntrySummary>[] = [
    {
      key: "post",
      head: t`Post`,
      width: "minmax(240px,2.4fr)",
      main: true,
      sort,
      cell: (e) => {
        const log = logOf(e)
        const product = log ? productOf(products, log.inbox_id) : undefined
        const line = [
          product?.inbox.name ?? (many ? log?.name : undefined),
          ...e.labels.map((l) => labelText[l]),
        ].filter(Boolean)
        return (
          <span className="y-who">
            <ProductMark inbox={product?.inbox} />
            <span className="y-col">
              <b dir="auto" className="y-b5 y-el">
                {titleOf(e)}
              </b>
              {line.length > 0 && <small>{line.join(" · ")}</small>}
            </span>
          </span>
        )
      },
    },
    { key: "state", head: t`Status`, width: "120px", end: true, cell: (e) => <EntryStatus e={e} /> },
    {
      key: "date",
      head: t`Date`,
      width: "150px",
      cell: (e) => formatShort(whenOf(e), i18n.locale),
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
    />
  )
}
