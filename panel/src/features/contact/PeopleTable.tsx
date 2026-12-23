import { Trans, useLingui } from "@lingui/react/macro"

import { PersonAvatar } from "@/components/PersonAvatar"
import { ProductMark } from "@/components/ProductMark"
import { Badge } from "@/components/ui/badge"
import { ListTable, type ListColumn } from "@/components/List"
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

function Person({ contact }: { contact: Contact }) {
  const name = usePersonName()(contact)
  const other = contact.emails[0] ?? contact.external_ids[0]?.external_id
  return (
    <span className="flex items-center gap-3">
      <PersonAvatar name={name} />
      <span className="flex min-w-0 flex-col">
        <span className="flex min-w-0 items-center gap-2">
          <span dir="auto" className="truncate font-medium">
            {name}
          </span>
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
        {other && other !== name && <span className="truncate text-[13px] text-ink-quiet">{other}</span>}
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

export function PeopleTable({
  people,
  selection,
  cursorId,
  search,
  sort,
  onSort,
  foot,
  bulk,
  hidden,
}: {
  hidden?: string[]
  foot?: React.ReactNode
  bulk?: React.ReactNode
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
  const sorted = (key: PeopleSort) =>
    onSort ? { active: sort === key, desc: true, onSort: () => onSort(key) } : undefined
  const columns: ListColumn<Contact & { online?: boolean }>[] = [
    { key: "person", head: t`Person`, width: "minmax(240px,1.6fr)", main: true, cell: (c) => <Person contact={c} /> },
    ...(many
      ? [
          {
            key: "product",
            head: t`Product`,
            width: "minmax(120px,1fr)",
            phone: false as const,
            cell: (c: Contact) => <Products contact={c} />,
          },
        ]
      : []),
    ...(plans
      ? [
          {
            key: "plan",
            head: t`Plan`,
            width: "minmax(80px,0.6fr)",
            from: "lg" as const,
            phone: false as const,
            cell: (c: Contact) => planOf(c) ?? "—",
          },
        ]
      : []),
    ...(tagged
      ? [
          {
            key: "tags",
            head: t`People tags`,
            width: "minmax(120px,1fr)",
            from: "lg" as const,
            phone: false as const,
            cell: (c: Contact) => <Tags ids={c.tag_ids} tags={tags} />,
          },
        ]
      : []),
    ...(lists && names
      ? [
          {
            key: "lists",
            head: t`Lists`,
            width: "minmax(120px,1fr)",
            from: "xl" as const,
            phone: false as const,
            cell: (c: Contact) => <Lists ids={c.list_ids ?? []} names={names} />,
          },
        ]
      : []),
    {
      key: "conversations",
      head: t`Conversations`,
      width: "minmax(96px,0.7fr)",
      from: "md",
      cell: (c) => {
        const { open_conversations: open = 0, conversations = 0 } = c.activity ?? {}
        const waiting = number.format(open)
        return (
          <span className="tabular-nums">
            {open > 0 && (
              <span className="text-warn">
                <Trans>{waiting} open</Trans>
                <span className="text-ink-quiet"> · </span>
              </span>
            )}
            {number.format(conversations)}
          </span>
        )
      },
    },
    {
      key: "seen",
      head: t`Last seen`,
      width: "minmax(104px,0.8fr)",
      num: true,
      end: true,
      sort: sorted("last_seen"),
      cell: (c) => (
        <span className="text-ink-quiet">
          <Seen contact={c} now={now} />
        </span>
      ),
    },
    {
      key: "created",
      head: t`First seen`,
      width: "minmax(104px,0.8fr)",
      num: true,
      from: "xl",
      phone: false,
      sort: sorted("created"),
      cell: (c) => <span className="text-ink-quiet">{formatRelative(c.created_at, i18n.locale, now)}</span>,
    },
  ]
  return (
    <>
      <ListTable
        label={t`People`}
        columns={columns}
        rows={people}
        rowKey={(c) => c.id}
        to={(c) => `/contacts/${c.id}${search}`}
        name={name}
        selection={selection}
        cursorId={cursorId}
        bulk={bulk}
        hidden={hidden}
      />
      {foot}
    </>
  )
}
