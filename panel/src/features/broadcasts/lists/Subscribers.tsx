import { Trans, useLingui } from "@lingui/react/macro"
import { useRef, useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { ListEmpty, ListFoot, ListFrame, ListSearch, ListTable, ListTabs, ListTools } from "@/components/List"
import { Button } from "@/components/ui/button"
import { useSubscriptions } from "@/features/broadcasts/listQueries"
import { useComponentNames } from "@/features/broadcasts/lists/queries"
import { SubscriberBulk } from "@/features/broadcasts/lists/SubscriberBulk"
import { SubscriberSheet } from "@/features/broadcasts/lists/SubscriberSheet"
import { SubscriberTable } from "@/features/broadcasts/lists/SubscriberTable"
import { useListCursor } from "@/features/inbox/listCursor"
import { useNumber } from "@/features/broadcasts/numbers"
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
  const num = useNumber()
  const { params, set } = useAddress()
  const [show, setShow] = useState<Show>("all")
  const [query, setQuery] = useState("")
  const q = useDebounced(query.trim(), 300)
  const table = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const names = useComponentNames(list)
  const subs = useSubscriptions(list.id, show === "all" ? "" : show, q)
  const items = subs.data?.pages.flatMap((p) => p.items) ?? []
  const opened = params.get("subscriber")
  const open = (id: string) => set({ subscriber: id })
  const selectable = canManage && !list.archived_at
  const selection = useSelection(selectable ? items.map((s) => s.id) : [], `${list.id}|${show}|${q}`)
  const { cursorId, moveCursor, openCursor } = useListCursor(items, null, open, !opened, table, true, true)
  useHotkeys({ Escape: selection.count > 0 ? selection.stop : onBack })
  const filtered = show !== "all" || !!q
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
  const shown = num(items.length)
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
              label: s === "pending" ? t`Waiting` : text.subscription[s],
              count: list.counts[s],
              onPick: () => setShow(s),
            })),
          ]}
        />
        <ListTools>
          <ListSearch
            input={input}
            label={t`Search subscribers`}
            placeholder={t`Address or name`}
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
          <ListEmpty
            title={filtered ? <Trans>Nobody matches.</Trans> : <Trans>No subscribers yet</Trans>}
            text={!filtered && !names && <Trans>People subscribe on your site; broadcasts go to the list.</Trans>}
          />
        ) : (
          <SubscriberTable
            rows={items}
            names={names}
            cursorId={cursorId}
            selection={selectable ? selection : undefined}
            bulk={selectable && <SubscriberBulk listId={list.id} items={items} selection={selection} />}
            onOpen={open}
          />
        )}
        {items.length > 0 && subs.hasNextPage && (
          <ListFoot
            range={<Trans>First {shown} shown</Trans>}
            page={
              <Button
                variant="outline"
                size="sm"
                disabled={subs.isFetchingNextPage}
                onClick={() => void subs.fetchNextPage()}
              >
                <Trans>Show more</Trans>
              </Button>
            }
          />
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
