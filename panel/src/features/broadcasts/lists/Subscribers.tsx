import { plural } from "@lingui/core/macro"
import { Trans, useLingui } from "@lingui/react/macro"
import { useRef, useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { ListEmpty, ListFrame, ListSearch, ListTable, ListTabs, ListTools } from "@/components/List"
import { ListPager, usePager } from "@/components/ListControls"
import { Button } from "@/components/ui/button"
import { useSubscriptions } from "@/features/broadcasts/listQueries"
import { useComponentNames } from "@/features/broadcasts/lists/queries"
import { SubscriberBulk } from "@/features/broadcasts/lists/SubscriberBulk"
import { SubscriberSheet } from "@/features/broadcasts/lists/SubscriberSheet"
import { SubscriberTable } from "@/features/broadcasts/lists/SubscriberTable"
import { useListCursor } from "@/features/inbox/listCursor"
import { useSort } from "@/features/broadcasts/useSort"
import { useAddress } from "@/hooks/use-address"
import { useDebounced } from "@/hooks/use-debounced"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useSelection } from "@/hooks/use-selection"
import type { MailingList, SubscriptionState } from "@/lib/api"
import { SUBSCRIPTION_STATES, useEnumText } from "@/lib/enums"
import { usePageActions } from "@/lib/pageActions"
import { useSession } from "@/lib/session"
import { SHORTCUTS } from "@/lib/shortcuts"

type Show = SubscriptionState | "all"

export function Subscribers({ list, onBack }: { list: MailingList; onBack: () => void }) {
  const { t } = useLingui()
  const text = useEnumText()
  const { canManage } = useSession()
  const { params, set } = useAddress()
  const [show, setShow] = useState<Show>("all")
  const [query, setQuery] = useState("")
  const q = useDebounced(query.trim(), 300)
  const table = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const names = useComponentNames(list)
  const subs = useSubscriptions(list.id, show === "all" ? "" : show, q)
  const loaded = subs.data?.pages.flatMap((p) => p.items) ?? []
  const sort = useSort(loaded, { person: { by: (s) => s.email } })
  const items = sort.rows
  const known =
    show === "all" ? list.counts.subscribed + list.counts.pending + list.counts.unsubscribed : list.counts[show]
  const pager = usePager(items, {
    size: 25,
    total: q ? undefined : known,
    more: !!subs.hasNextPage,
    loadMore: () => void subs.fetchNextPage(),
    scope: `${list.id}|${show}|${q}|${sort.key}`,
  })
  const opened = params.get("subscriber")
  const open = (id: string) => set({ subscriber: id })
  const selectable = canManage && !list.archived_at
  const selection = useSelection(selectable ? items.map((s) => s.id) : [], `${list.id}|${show}|${q}`)
  const { cursorId, moveCursor, openCursor } = useListCursor(pager.rows, null, open, !opened, table, true, true)
  useHotkeys({ Escape: selection.count > 0 ? selection.stop : onBack })
  usePageActions(
    {
      title: t`Subscribers`,
      actions: [
        {
          id: "subscribers-search",
          label: t`Search subscribers`,

          run: () => input.current?.focus(),
        },
        ...(selectable
          ? [
              {
                id: "subscribers-select",
                label: t`Select the row under the cursor`,
                keys: SHORTCUTS.select,
                run: () => cursorId && selection.toggle(cursorId),
              },
            ]
          : []),
      ],
    },
    !opened
  )
  return (
    <div ref={table} className="flex flex-col gap-4">
      <ListFrame>
        <ListTabs
          label={t`Show`}
          current={show}
          tabs={[
            {
              key: "all",
              label: t`All`,
              count: list.counts.subscribed + list.counts.pending + list.counts.unsubscribed,
              onPick: () => setShow("all"),
            },
            ...SUBSCRIPTION_STATES.map((s) => ({
              key: s,
              label: text.subscription[s],
              count: list.counts[s],
              onPick: () => setShow(s),
            })),
          ]}
        />
        <ListTools>
          <ListSearch
            input={input}
            label={t`Search subscribers`}
            placeholder={t`E-mail or name`}
            value={query}
            onChange={setQuery}
            onKey={(key) => (key === "Enter" ? openCursor() : moveCursor(key === "ArrowDown" ? 1 : -1))}
          />
        </ListTools>
        {subs.error && !subs.data ? (
          <div className="border-t p-4">
            <ErrorAlert error={subs.error} onRetry={() => void subs.refetch()} />
          </div>
        ) : subs.isPending ? (
          <ListTable label={t`Subscribers`} columns={[]} rows={[]} rowKey={String} loading />
        ) : items.length === 0 ? (
          q ? (
            <ListEmpty
              title={<Trans>No subscriber matches this search</Trans>}
              text={<Trans>Try typing the whole address.</Trans>}
              action={
                <Button
                  variant="outline"
                  onClick={() => {
                    setQuery("")
                    setShow("all")
                  }}
                >
                  <Trans>Clear the filters</Trans>
                </Button>
              }
            />
          ) : (
            <ListEmpty
              title={<Trans>Nobody in this tab</Trans>}
              text={!names && <Trans>New subscribers show here once the subscription form is on your site.</Trans>}
            />
          )
        ) : (
          <SubscriberTable
            rows={pager.rows}
            names={names}
            sort={sort.column}
            cursorId={cursorId}
            selection={selectable ? selection : undefined}
            bulk={selectable && <SubscriberBulk listId={list.id} items={items} selection={selection} />}
            onOpen={open}
          />
        )}
        {!subs.isPending && !(subs.error && !subs.data) && (
          <ListPager pager={pager} count={(n) => plural(n, { one: "# subscriber", other: "# subscribers" })} />
        )}
      </ListFrame>
      {opened && (
        <SubscriberSheet
          key={opened}
          listId={list.id}
          id={opened}
          row={items.find((s) => s.id === opened)}
          names={names}
          onClose={() => set({ subscriber: "" })}
        />
      )}
    </div>
  )
}
