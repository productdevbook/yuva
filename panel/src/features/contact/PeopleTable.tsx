import { Trans, useLingui } from "@lingui/react/macro"
import { ArrowDownIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { PersonAvatar } from "@/components/PersonAvatar"
import { ProductMark } from "@/components/ProductMark"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { TableBox } from "@/components/TableBox"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { planOf } from "@/features/contact/directory"
import { useListNames } from "@/features/contact/peopleQueries"
import { usePersonName } from "@/features/contact/name"
import { useCachedOnline } from "@/features/contact/queries"
import { TagChip } from "@/features/contact/TagChips"
import type { Selection } from "@/hooks/use-selection"
import type { Contact, ContactTag } from "@/lib/api"
import { formatRelative } from "@/lib/format"
import { productOf, useProducts } from "@/lib/products"
import { useMinute } from "@/lib/sla"
import { cn } from "@/lib/utils"
import { useContactTags } from "@/lib/workspace"

function Products({ contact }: { contact: Contact }) {
  const products = useProducts()
  const own = [...new Set(contact.inboxes.map((i) => productOf(products, i.id)))].filter((p) => p !== undefined)
  if (own.length === 0) return null
  return (
    <span className="flex items-center gap-2">
      <ProductMark inbox={own[0].inbox} size="sm" />
      <span className="max-w-32 truncate">{own[0].inbox.name}</span>
      {own.length > 1 && <span className="text-muted-foreground">+{own.length - 1}</span>}
    </span>
  )
}

function Person({ contact, to, below }: { contact: Contact; to: string; below?: React.ReactNode }) {
  const name = usePersonName()(contact)
  const other = contact.emails[0] ?? contact.external_ids[0]?.external_id
  return (
    <span className="flex items-center gap-3">
      <PersonAvatar name={name} />
      <span className="flex min-w-0 flex-col">
        <span className="flex items-center gap-2">
          <Link
            to={to}
            dir="auto"
            className="max-w-44 truncate font-medium outline-none after:absolute after:inset-0 focus-visible:underline sm:max-w-72"
          >
            {name}
          </Link>
          {contact.blocked ? (
            <Badge variant="destructive">
              <Trans>Blocked</Trans>
            </Badge>
          ) : (
            contact.undeliverable.length > 0 && (
              <Badge variant="destructive">
                <Trans>Undeliverable</Trans>
              </Badge>
            )
          )}
        </span>
        {other && other !== name && (
          <span className="max-w-44 truncate text-muted-foreground sm:max-w-72">{other}</span>
        )}
        {below && <span className="max-w-56 truncate text-xs text-muted-foreground sm:hidden">{below}</span>}
      </span>
    </span>
  )
}

function Lists({ ids, names }: { ids: string[]; names: Map<string, string> }) {
  const known = ids.map((id) => names.get(id)).filter((n) => n !== undefined)
  if (known.length === 0) return <span className="text-muted-foreground">—</span>
  return (
    <span className="flex items-center gap-2">
      <span className="max-w-40 truncate">{known[0]}</span>
      {known.length > 1 && (
        <span className="rounded-full bg-foreground/5 px-1.5 text-xs tabular-nums">+{known.length - 1}</span>
      )}
    </span>
  )
}

function Tags({ ids, tags }: { ids: string[]; tags: ContactTag[] }) {
  const own = tags.filter((x) => ids.includes(x.id))
  if (own.length === 0) return <span className="text-muted-foreground">—</span>
  return (
    <span className="flex max-w-48 items-center gap-2">
      <TagChip tag={own[0]} />
      {own.length > 1 && (
        <span
          className="rounded-full bg-foreground/5 px-1.5 text-xs tabular-nums"
          title={own.map((x) => x.name).join(", ")}
        >
          +{own.length - 1}
        </span>
      )}
    </span>
  )
}

function Seen({ contact, now }: { contact: Contact & { online?: boolean }; now: number }) {
  const { i18n } = useLingui()
  const online = useCachedOnline(contact.id, contact.online)
  const seen = contact.activity?.last_seen_at
  if (online)
    return (
      <span className="inline-flex items-center gap-1.5 text-good">
        <span aria-hidden className="size-2 rounded-full bg-good" />
        <Trans>Online now</Trans>
      </span>
    )
  return seen ? formatRelative(seen, i18n.locale, now) : null
}

export type PeopleSort = "created" | "last_seen"

function SortHead({
  children,
  active,
  onSort,
  className,
}: {
  children: React.ReactNode
  active?: boolean
  onSort?: () => void
  className: string
}) {
  const { t } = useLingui()
  return (
    <TableHead className={className} aria-sort={active ? "descending" : undefined}>
      {onSort ? (
        <Button
          variant="ghost"
          size="sm"
          className={cn("-mx-2.5", active ? "text-foreground" : "text-muted-foreground")}
          onClick={onSort}
          aria-description={t`Sort by this column`}
        >
          {children}
          {active && <ArrowDownIcon />}
        </Button>
      ) : (
        children
      )}
    </TableHead>
  )
}

export function PeopleTable({
  people,
  selection,
  cursorId,
  search,
  sort,
  onSort,
  head,
  foot,
}: {
  head?: React.ReactNode
  foot?: React.ReactNode
  people: (Contact & { online?: boolean })[]
  selection?: Selection
  cursorId: string | null
  search: string
  sort: PeopleSort
  onSort?: (sort: PeopleSort) => void
}) {
  const { t, i18n } = useLingui()
  const now = useMinute()
  const name = usePersonName()
  const number = new Intl.NumberFormat(i18n.locale)
  const plans = people.some(planOf)
  const many = (useProducts()?.length ?? 0) > 1
  const listed = people.some((c) => c.list_ids !== undefined)
  const names = useListNames(people.some((c) => (c.list_ids?.length ?? 0) > 0)).data
  const lists = listed && !!names
  const tags = useContactTags(people.some((c) => c.tag_ids.length > 0)).data ?? []
  const tagged = people.some((c) => tags.some((x) => c.tag_ids.includes(x.id)))
  return (
    <div className="overflow-hidden rounded-lg border">
      {head}
      <TableBox bare>
        <Table aria-label={t`People`}>
          <TableHeader>
            <TableRow>
              {selection && (
                <TableHead className="w-10">
                  <Checkbox
                    aria-label={t`Select everyone shown`}
                    checked={selection.all}
                    indeterminate={selection.count > 0 && !selection.all}
                    onCheckedChange={() => selection.toggleAll()}
                  />
                </TableHead>
              )}
              <TableHead>{t`Person`}</TableHead>
              {many && <TableHead className="hidden sm:table-cell">{t`Product`}</TableHead>}
              {plans && <TableHead className="hidden lg:table-cell">{t`Plan`}</TableHead>}
              {tagged && <TableHead className="hidden lg:table-cell">{t`People tags`}</TableHead>}
              {lists && <TableHead className="hidden xl:table-cell">{t`Lists`}</TableHead>}
              <TableHead className="hidden md:table-cell">{t`Conversations`}</TableHead>
              <SortHead
                className="hidden text-end sm:table-cell"
                active={!!onSort && sort === "last_seen"}
                onSort={onSort && (() => onSort("last_seen"))}
              >
                {t`Last seen`}
              </SortHead>
              <SortHead
                className="hidden text-end 2xl:table-cell"
                active={!!onSort && sort === "created"}
                onSort={onSort && (() => onSort("created"))}
              >
                {t`First seen`}
              </SortHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {people.map((c) => {
              const { open_conversations: open = 0, conversations = 0 } = c.activity ?? {}
              const person = name(c)
              const waiting = number.format(open)
              return (
                <TableRow
                  key={c.id}
                  data-row-id={c.id}
                  data-state={selection?.has(c.id) ? "selected" : undefined}
                  className={cn("relative", cursorId === c.id && "bg-muted")}
                >
                  {selection && (
                    <TableCell className="relative z-1">
                      <Checkbox
                        aria-label={t`Select ${person}`}
                        checked={selection.has(c.id)}
                        onCheckedChange={(_, { event }) =>
                          selection.toggle(c.id, event instanceof MouseEvent && event.shiftKey)
                        }
                      />
                    </TableCell>
                  )}
                  <TableCell>
                    <Person
                      contact={c}
                      to={`/contacts/${c.id}${search}`}
                      below={
                        <>
                          {open > 0 && `${t`${waiting} open`} · `}
                          <Seen contact={c} now={now} />
                        </>
                      }
                    />
                  </TableCell>
                  {many && (
                    <TableCell className="hidden sm:table-cell">
                      <Products contact={c} />
                    </TableCell>
                  )}
                  {plans && <TableCell className="hidden lg:table-cell">{planOf(c) ?? "—"}</TableCell>}
                  {tagged && (
                    <TableCell className="hidden lg:table-cell">
                      <Tags ids={c.tag_ids} tags={tags} />
                    </TableCell>
                  )}
                  {lists && (
                    <TableCell className="hidden xl:table-cell">
                      <Lists ids={c.list_ids ?? []} names={names} />
                    </TableCell>
                  )}
                  <TableCell className="hidden tabular-nums md:table-cell">
                    {open > 0 && (
                      <span className="text-warn">
                        <Trans>{waiting} open</Trans>
                        <span className="text-muted-foreground"> · </span>
                      </span>
                    )}
                    {number.format(conversations)}
                  </TableCell>
                  <TableCell className="hidden text-end text-muted-foreground sm:table-cell">
                    <Seen contact={c} now={now} />
                  </TableCell>
                  <TableCell className="hidden text-end text-muted-foreground 2xl:table-cell">
                    {formatRelative(c.created_at, i18n.locale, now)}
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </TableBox>
      {foot}
    </div>
  )
}
