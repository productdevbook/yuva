import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { FileTextIcon, FilePenLineIcon, FolderIcon } from "lucide-react"
import { Fragment } from "react"
import { Link } from "@hamur/adapter-react"

import { Badge } from "@/components/ui/badge"
import { Checkbox } from "@/components/ui/checkbox"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { articleTitle, collectionName } from "@/features/help/text"
import { Helpful } from "@/features/public/Helpful"
import { TextState, useTextState } from "@/features/public/writing/states"
import type { Rows } from "@/hooks/use-rows"
import type { HelpArticleSummary, HelpCenter, HelpCollection, HelpReport } from "@/lib/api"
import { formatRelative, useLanguageName } from "@/lib/format"
import { cn } from "@/lib/utils"

type Stat = HelpReport["top_articles"][number]

function Languages({ a, locales }: { a: HelpArticleSummary; locales: string[] }) {
  const language = useLanguageName()
  const state = useTextState()
  return (
    <span className="flex gap-1">
      {locales.map((l) => {
        const text = a.translations.find((x) => x.locale === l)
        const label = `${language(l)}: ${state(text)}`
        return (
          <Badge
            key={l}
            variant="outline"
            title={label}
            aria-label={label}
            className={cn(
              "rounded px-1 text-[11px] uppercase",
              !text && "border-dashed text-muted-foreground",
              text?.outdated && "border-warn/40 bg-warn/10 text-warn"
            )}
          >
            {l.split("-")[0]}
          </Badge>
        )
      })}
    </span>
  )
}

export function ArticleTable({
  center,
  collections,
  list,
  stats,
  grouped,
}: {
  center: HelpCenter
  collections: HelpCollection[]
  list: Rows<HelpArticleSummary>
  stats: { get: (id: string) => Stat | undefined; complete: boolean }
  grouped: boolean
}) {
  const { t, i18n } = useLingui()
  const prefer = [i18n.locale, center.default_locale]
  const number = new Intl.NumberFormat(i18n.locale)
  const many = center.locales.length > 1
  const { selection, cursorId } = list
  const span = 8 + (many ? 1 : 0)
  const groupOf = (a: HelpArticleSummary) => a.collection_id ?? ""
  const hide = "max-md:hidden"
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
            <Trans>Article</Trans>
          </TableHead>
          <TableHead className="max-sm:hidden">
            <Trans>Status</Trans>
          </TableHead>
          {many && (
            <TableHead className="max-lg:hidden">
              <Trans>Languages</Trans>
            </TableHead>
          )}
          <TableHead className={cn("text-end", hide)}>
            <Trans>Reads</Trans>
          </TableHead>
          <TableHead className={cn("text-end", hide)}>
            <Trans>Helpful</Trans>
          </TableHead>
          <TableHead className={cn("text-end", hide)}>
            <Trans>Conversations</Trans>
          </TableHead>
          <TableHead
            className={cn("text-end", hide)}
            title={t`Reads minus conversations. Reads are approximate: one per address, article and hour.`}
          >
            <Trans>Read, no conversation</Trans>
          </TableHead>
          <TableHead className="text-end max-sm:hidden">
            <Trans>Updated</Trans>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {list.rows.map((a, i) => {
          const title = articleTitle(a, ...prefer)
          const own = a.translations.find((x) => x.locale === center.default_locale)
          const s = stats.get(a.id)
          const blank = !s && !stats.complete
          const published = own?.state !== "draft"
          const group = grouped && (i === 0 || groupOf(list.rows[i - 1]) !== groupOf(a))
          const c = collections.find((x) => x.id === a.collection_id)
          const inGroup = list.rows.filter((r) => groupOf(r) === groupOf(a)).length
          const Icon = published ? FileTextIcon : FilePenLineIcon
          return (
            <Fragment key={a.id}>
              {group && (
                <TableRow className="bg-band hover:bg-band">
                  <TableCell colSpan={span} className="py-1.5 text-xs text-muted-foreground">
                    <span className="flex items-center gap-2">
                      <FolderIcon aria-hidden className="size-3.5" />
                      <span className="font-medium text-foreground" dir="auto">
                        {c ? collectionName(c, ...prefer) : <Trans>No collection</Trans>}
                      </span>
                      <Plural value={inGroup} one="# article" other="# articles" />
                    </span>
                  </TableCell>
                </TableRow>
              )}
              <TableRow
                data-row-id={a.id}
                data-state={selection.has(a.id) ? "selected" : undefined}
                className={cn(
                  "relative",
                  cursorId === a.id && "bg-muted",
                  (s?.conversations ?? 0) >= 10 && "bg-warn/5"
                )}
              >
                <TableCell className="relative z-1">
                  <Checkbox
                    aria-label={t`Select ${title}`}
                    checked={selection.has(a.id)}
                    onCheckedChange={(_, { event }) =>
                      selection.toggle(a.id, event instanceof MouseEvent && event.shiftKey)
                    }
                  />
                </TableCell>
                <TableCell className="w-full max-w-0">
                  <span className="flex items-start gap-2">
                    <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    <span className="flex min-w-0 flex-col">
                      <span className="flex min-w-0 items-center gap-2">
                        <Link
                          to={list.to(a)}
                          dir="auto"
                          className="truncate font-medium outline-none after:absolute after:inset-0 focus-visible:underline"
                        >
                          {title || <Trans>Untitled</Trans>}
                        </Link>
                        {a.visibility === "internal" && (
                          <Badge variant="secondary">
                            <Trans>Internal</Trans>
                          </Badge>
                        )}
                      </span>
                      <span className="text-xs text-muted-foreground sm:hidden">
                        {own && <TextState state={own.state} />}
                      </span>
                    </span>
                  </span>
                </TableCell>
                <TableCell className="max-sm:hidden">{own && <TextState state={own.state} />}</TableCell>
                {many && (
                  <TableCell className="max-lg:hidden">
                    <Languages a={a} locales={center.locales} />
                  </TableCell>
                )}
                <TableCell className={cn("text-end tabular-nums", hide)}>
                  {!published || blank ? "—" : number.format(s?.views ?? 0)}
                </TableCell>
                <TableCell className={cn("text-end tabular-nums", hide)}>
                  {!published || blank ? "—" : <Helpful up={s?.helpful_up ?? 0} down={s?.helpful_down ?? 0} />}
                </TableCell>
                <TableCell
                  className={cn(
                    "text-end tabular-nums",
                    hide,
                    (s?.conversations ?? 0) >= 10 && "font-medium text-late"
                  )}
                >
                  {!published || blank ? "—" : number.format(s?.conversations ?? 0)}
                </TableCell>
                <TableCell className={cn("text-end tabular-nums text-muted-foreground", hide)}>
                  {!published || blank
                    ? "—"
                    : `~${number.format(Math.max((s?.views ?? 0) - (s?.conversations ?? 0), 0))}`}
                </TableCell>
                <TableCell className="text-end whitespace-nowrap text-muted-foreground max-sm:hidden">
                  {formatRelative(a.updated_at, i18n.locale)}
                </TableCell>
              </TableRow>
            </Fragment>
          )
        })}
      </TableBody>
    </Table>
  )
}
