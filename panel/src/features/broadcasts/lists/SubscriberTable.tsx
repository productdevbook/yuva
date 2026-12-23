import { useLingui } from "@lingui/react/macro"

import { ListTable, type ListColumn } from "@/components/List"
import { PersonAvatar } from "@/components/PersonAvatar"
import { SubscriptionState } from "@/features/broadcasts/lists/SubscriptionState"
import type { Selection } from "@/hooks/use-selection"
import type { Subscription } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { formatDate } from "@/lib/format"

export function useComponentsText(names: Map<string, string> | undefined) {
  const { t } = useLingui()
  return (s: Subscription) =>
    names && (s.components?.length ? s.components.map((c) => names.get(c) ?? "…").join(", ") : t`All components`)
}

export function SubscriberTable({
  rows,
  names,
  cursorId,
  selection,
  bulk,
  sort,
  onOpen,
}: {
  sort?: (key: string) => ListColumn<Subscription>["sort"]
  rows: Subscription[]
  names?: Map<string, string>
  cursorId: string | null
  selection?: Selection
  bulk?: React.ReactNode
  onOpen: (id: string) => void
}) {
  const { t, i18n } = useLingui()
  const text = useEnumText()
  const components = useComponentsText(names)
  const columns: ListColumn<Subscription>[] = [
    {
      key: "person",
      head: t`Subscriber`,
      width: "minmax(240px,2fr)",
      main: true,
      sort: sort?.("person"),
      cell: (s) => {
        const second = s.contact.name ? s.email : (components(s) ?? t`Name unknown`)
        return (
          <span className="flex min-w-0 items-center gap-3">
            <PersonAvatar name={s.contact.name || s.email} />
            <span className="flex min-w-0 flex-col">
              <button
                type="button"
                dir="auto"
                className="truncate text-start font-medium outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
                onClick={() => onOpen(s.id)}
              >
                {s.contact.name || s.email}
              </button>
              {second && (
                <span className="truncate text-[13px] text-ink-quiet" dir="auto">
                  {second}
                </span>
              )}
            </span>
          </span>
        )
      },
    },
    {
      key: "state",
      head: t`Status`,
      width: "130px",
      end: true,
      cell: (s) => <SubscriptionState state={s.state} />,
    },
    {
      key: "source",
      head: t`From where`,
      width: "minmax(120px,1fr)",
      from: "md",
      cell: (s) => <span className="block truncate">{text.subscriptionSource[s.source]}</span>,
    },
    {
      key: "added",
      head: t`Date`,
      width: "130px",
      phone: false,
      cell: (s) => <span className="whitespace-nowrap">{formatDate(s.created_at, i18n.locale)}</span>,
    },
  ]
  return (
    <ListTable
      label={t`Subscribers`}
      columns={columns}
      rows={rows}
      rowKey={(s) => s.id}
      name={(s) => s.email}
      selection={selection}
      cursorId={cursorId}
      bulk={bulk}
    />
  )
}
