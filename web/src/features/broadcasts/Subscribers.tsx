import { Trans, useLingui } from "@lingui/react/macro"
import { PlusIcon, SearchIcon, XIcon } from "lucide-react"
import { useState } from "react"

import { ErrorLine, Segmented } from "@/components/common"
import { formatDate, formatDateTime, SUBSCRIPTION_STATES, useEnumText } from "@/components/common/text"
import { EmptyView } from "@/components/common/EmptyView"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { SelectAllRow } from "@/components/common/SelectAllRow"
import { ListRow, type RowCheck } from "@/components/common/ListRow"
import { Button } from "@/components/ui/button"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group"
import { STATUS_KEYS } from "@/components/common/ShortcutSheet"
import { AddStatusSubscriberDialog } from "@/features/status/AddSubscriberDialog"
import { SubscriberBulkBar } from "@/features/broadcasts/SubscriberBulk"
import { AddSubscriberDialog } from "@/features/broadcasts/AddSubscriberDialog"
import { useSubscriptions } from "@/features/broadcasts/queries"
import { StateTag, SubscriberSheet } from "@/features/broadcasts/SubscriberSheet"
import { Section } from "@/components/common/FormParts"
import { useStatusComponents } from "@/features/status/queries"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useDebounced } from "@/hooks/use-debounced"
import { useSelection } from "@/hooks/use-selection"
import type { MailingList, Subscription, SubscriptionState } from "@/lib/api"
import { useSession } from "@/lib/session"

function SubscriberRow({
  s,
  names,
  onOpen,
  check,
}: {
  s: Subscription
  names?: Map<string, string>
  onOpen: () => void
  check?: RowCheck
}) {
  const { i18n } = useLingui()
  const text = useEnumText()
  const comps = names
    ? s.components?.length
      ? s.components.map((c) => names.get(c) ?? "…").join(", ")
      : undefined
    : undefined
  return (
    <ListRow
      onClick={onOpen}
      check={check}
      testId="subscriber-row"
      title={<span dir="ltr">{s.email}</span>}
      secondary={
        names ? (
          <span data-testid="subscriber-components">{comps ?? <Trans>All components</Trans>}</span>
        ) : (
          s.contact.name
        )
      }
      labels={<span className="text-caption text-muted-foreground">{text.subscriptionSource[s.source]}</span>}
      meta={<StateTag state={s.state} />}
      date={
        <time dateTime={s.created_at} title={formatDateTime(s.created_at, i18n.locale)}>
          {formatDate(s.created_at, i18n.locale)}
        </time>
      }
    />
  )
}

export function Subscribers({ list }: { list: MailingList }) {
  const { t } = useLingui()
  const text = useEnumText()
  const { canManage } = useSession()
  const [state, setState] = useState<SubscriptionState | "">("")
  const [query, setQuery] = useState("")
  const q = useDebounced(query.trim(), 300)
  const [open, setOpen] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const status = list.kind === "status"
  const comps = useStatusComponents(list.status_page_id ?? "")
  const names = status ? new Map((comps.data ?? []).map((c) => [c.id, c.name])) : undefined
  const subs = useSubscriptions(list.id, state, q)
  const items = subs.data?.pages.flatMap((p) => p.items) ?? []
  const filtered = !!state || !!q
  const selection = useSelection(
    items.map((s) => s.id),
    `${list.id}|${state}|${q}`
  )
  const selectable = canManage && !list.archived_at
  useHotkeys({ [STATUS_KEYS.addSubscriber]: () => setAdding(true) }, canManage && !list.archived_at && !adding && !open)
  return (
    <Section
      title={<Trans>Subscribers</Trans>}
      action={
        canManage &&
        !list.archived_at && (
          <Button variant="ink" size="bar" onClick={() => setAdding(true)} data-testid="add-subscriber">
            <PlusIcon />
            <Trans>Add subscriber</Trans>
          </Button>
        )
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <div className="max-w-full overflow-x-auto">
          <Segmented
            label={t`Show`}
            value={state || "all"}
            onChange={(v) => setState(v === "all" ? "" : (v as SubscriptionState))}
            items={[
              { value: "all", label: t`All`, testId: "subscribers-all" },
              ...SUBSCRIPTION_STATES.map((s) => ({
                value: s,
                label: s === "pending" ? t`Waiting` : text.subscription[s],
                title: text.subscription[s],
                testId: `subscribers-${s}`,
              })),
            ]}
          />
        </div>
        <InputGroup className="h-9 min-w-48 flex-1 rounded-panel bg-card">
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                if (query) setQuery("")
                else e.currentTarget.blur()
              }
            }}
            placeholder={t`Address or name`}
            aria-label={t`Search subscribers`}
            data-testid="subscribers-search"
          />
          {query && (
            <InputGroupAddon align="inline-end">
              <InputGroupButton size="icon-xs" onClick={() => setQuery("")} aria-label={t`Clear the search`}>
                <XIcon />
              </InputGroupButton>
            </InputGroupAddon>
          )}
        </InputGroup>
      </div>
      <div className="flex flex-col overflow-hidden rounded-lg border border-hairline">
        {selectable && items.length > 0 && (
          <SelectAllRow selection={selection} total={items.length} label={t`Select all`}>
            <Trans>Select all</Trans>
          </SelectAllRow>
        )}
        {subs.isPending ? (
          <ListSkeleton rows={4} />
        ) : items.length === 0 ? (
          <EmptyView
            title={filtered ? <Trans>Nobody matches.</Trans> : <Trans>No subscribers yet</Trans>}
            text={!filtered && !status && <Trans>People subscribe on your site; broadcasts go to the list.</Trans>}
          />
        ) : (
          <ul className="m-0 flex list-none flex-col p-0" data-testid="subscribers">
            {items.map((s) => (
              <SubscriberRow
                key={s.id}
                s={s}
                names={names}
                onOpen={() => setOpen(s.id)}
                check={
                  selectable
                    ? {
                        checked: selection.has(s.id),
                        selecting: selection.selecting || selection.count > 0,
                        name: s.email,
                        onToggle: (range) => selection.toggle(s.id, range),
                      }
                    : undefined
                }
              />
            ))}
          </ul>
        )}
        {subs.hasNextPage && (
          <div className="px-4 py-3">
            <Button
              variant="line"
              size="bar"
              onClick={() => void subs.fetchNextPage()}
              disabled={subs.isFetchingNextPage}
            >
              <Trans>Load more</Trans>
            </Button>
          </div>
        )}
        <ErrorLine error={subs.error} className="px-4 pb-3" />
        {selectable && <SubscriberBulkBar listId={list.id} items={items} selection={selection} />}
      </div>
      <SubscriberSheet
        listId={list.id}
        subscriptionId={open}
        row={items.find((s) => s.id === open)}
        names={names}
        onClose={() => setOpen(null)}
      />
      {adding && status && (
        <AddStatusSubscriberDialog
          list={list}
          onClose={() => setAdding(false)}
          onAdded={(s) => {
            setAdding(false)
            setOpen(s.id)
          }}
        />
      )}
      {adding && !status && (
        <AddSubscriberDialog
          list={list}
          onClose={() => setAdding(false)}
          onAdded={(s) => {
            setAdding(false)
            setOpen(s.id)
          }}
        />
      )}
    </Section>
  )
}
