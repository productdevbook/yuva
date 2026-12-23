import { Trans, useLingui } from "@lingui/react/macro"

import { PersonAvatar } from "@/components/PersonAvatar"
import { Pill } from "@/components/Pill"
import { ProductMark } from "@/components/ProductMark"
import { ListTable, type ListColumn } from "@/components/List"
import { planOf } from "@/features/contact/directory"
import { useListNames } from "@/features/contact/peopleQueries"
import { usePersonName } from "@/features/contact/name"
import { useCachedOnline } from "@/features/contact/queries"
import { TagChip } from "@/features/contact/TagChips"
import type { Selection } from "@/hooks/use-selection"
import type { Contact, ContactTag } from "@/lib/api"
import { formatRelative, useLanguageName } from "@/lib/format"
import { productOf, useProducts } from "@/lib/products"
import { useMinute } from "@/lib/sla"
import { useContactTags } from "@/lib/workspace"

function Products({ contact }: { contact: Contact }) {
  const products = useProducts()
  const own = [...new Set(contact.inboxes.map((i) => productOf(products, i.id)))].filter((p) => p !== undefined)
  if (own.length === 0) return null
  return (
    <span className="y-row">
      <ProductMark inbox={own[0].inbox} size="sm" />
      <span className="y-el">{own[0].inbox.name}</span>
      {own.length > 1 && <span className="y-q">+{own.length - 1}</span>}
    </span>
  )
}

function Person({ contact }: { contact: Contact }) {
  const name = usePersonName()(contact)
  const other = contact.emails[0] ?? contact.external_ids[0]?.external_id
  return (
    <div className="y-who">
      <PersonAvatar name={name} />
      <span className="y-col">
        <span className="y-row">
          <b className="y-b5 y-el" dir="auto">
            {name}
          </b>
          {contact.blocked ? (
            <Pill tone="bad">
              <Trans>Blocked</Trans>
            </Pill>
          ) : (
            contact.undeliverable.length > 0 && (
              <Pill tone="bad">
                <Trans>Undeliverable</Trans>
              </Pill>
            )
          )}
        </span>
        {other && other !== name && <small dir="auto">{other}</small>}
      </span>
    </div>
  )
}

function Lists({ ids, names }: { ids: string[]; names: Map<string, string> }) {
  const known = ids.map((id) => names.get(id)).filter((n) => n !== undefined)
  if (known.length === 0) return <span className="y-q">—</span>
  return (
    <span className="y-row">
      <span className="y-el">{known[0]}</span>
      {known.length > 1 && <span className="y-q">+{known.length - 1}</span>}
    </span>
  )
}

function Tags({ ids, tags }: { ids: string[]; tags: ContactTag[] }) {
  const own = tags.filter((x) => ids.includes(x.id))
  if (own.length === 0) return <span className="y-q">—</span>
  return (
    <span className="y-row">
      <TagChip tag={own[0]} />
      {own.length > 1 && (
        <span className="y-q" title={own.map((x) => x.name).join(", ")}>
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
      <span className="y-row y-tn-ok">
        <span aria-hidden className="y-dot" />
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
  const spoken = people.some((c) => c.locale)
  const language = useLanguageName()
  const many = (useProducts()?.length ?? 0) > 1
  const listed = people.some((c) => c.list_ids !== undefined)
  const names = useListNames(people.some((c) => (c.list_ids?.length ?? 0) > 0)).data
  const lists = listed && !!names
  const tags = useContactTags(people.some((c) => c.tag_ids.length > 0)).data ?? []
  const tagged = people.some((c) => tags.some((x) => c.tag_ids.includes(x.id)))
  const sorted = (key: PeopleSort) =>
    onSort ? { active: sort === key, desc: true, onSort: () => onSort(key) } : undefined
  const columns: ListColumn<Contact & { online?: boolean }>[] = [
    { key: "person", head: t`Person`, width: "minmax(240px,2.2fr)", main: true, cell: (c) => <Person contact={c} /> },
    ...(many
      ? [
          {
            key: "product",
            head: t`Product`,
            width: "minmax(120px,1.3fr)",
            cell: (c: Contact) => <Products contact={c} />,
          },
        ]
      : []),
    {
      key: "conversations",
      head: t`Conversations`,
      width: "120px",
      num: true,
      end: true,
      cell: (c) => {
        const { open_conversations: open = 0, conversations = 0 } = c.activity ?? {}
        const waiting = number.format(open)
        return (
          <span className="y-nw">
            {number.format(conversations)}
            {open > 0 && (
              <>
                {" · "}
                <Trans>{waiting} open</Trans>
              </>
            )}
          </span>
        )
      },
    },
    {
      key: "seen",
      head: t`Last seen`,
      width: "140px",
      sort: sorted("last_seen"),
      cell: (c) => (
        <span className="y-nw">
          <Seen contact={c} now={now} />
        </span>
      ),
    },
    ...(spoken
      ? [
          {
            key: "language",
            head: t`Language`,
            width: "100px",
            from: "lg" as const,
            phone: false as const,
            cell: (c: Contact) => (c.locale ? language(c.locale) : "—"),
          },
        ]
      : []),
    ...(plans
      ? [
          {
            key: "plan",
            head: t`Plan`,
            width: "120px",
            from: "lg" as const,
            phone: false as const,
            cell: (c: Contact) => planOf(c) ?? <span className="y-q">—</span>,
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
      key: "created",
      head: t`First seen`,
      width: "120px",
      from: "xl",
      phone: false,
      sort: sorted("created"),
      cell: (c) => <span className="y-nw">{formatRelative(c.created_at, i18n.locale, now)}</span>,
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
