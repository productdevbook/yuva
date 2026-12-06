import { Trans, useLingui } from "@lingui/react/macro"
import { useRef, useState } from "react"

import { Choices } from "@/components/Choices"
import { EmptyPage } from "@/components/EmptyPage"
import { ErrorAlert } from "@/components/ErrorAlert"
import { RowSkeletons } from "@/components/RowSkeletons"
import { SearchField } from "@/components/SearchField"
import { useSubscriptions } from "@/features/broadcasts/listQueries"
import { useComponentNames } from "@/features/broadcasts/lists/queries"
import { SubscriberBulk } from "@/features/broadcasts/lists/SubscriberBulk"
import { SubscriberSheet } from "@/features/broadcasts/lists/SubscriberSheet"
import { SubscriberTable } from "@/features/broadcasts/lists/SubscriberTable"
import { useNumber } from "@/features/broadcasts/numbers"
import { useListCursor } from "@/features/inbox/listCursor"
import { MoreButton } from "@/features/inbox/MoreButton"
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
  const num = useNumber()
  const { canManage } = useSession()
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
  return (
    <div ref={table} className="flex flex-col gap-5">
      {selection.count > 0 ? (
        <SubscriberBulk listId={list.id} items={items} selection={selection} />
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <SearchField
            input={input}
            label={t`Search subscribers`}
            placeholder={t`Address or name`}
            value={query}
            onChange={setQuery}
            onKey={(key) => (key === "Enter" ? openCursor() : moveCursor(key === "ArrowDown" ? 1 : -1))}
          />
          <Choices<Show>
            label={t`Show`}
            value={show}
            options={[
              ["all", t`All`],
              ...SUBSCRIPTION_STATES.map(
                (s) =>
                  [
                    s,
                    <span key={s} className="flex gap-1.5" title={text.subscription[s]}>
                      {s === "pending" ? t`Waiting` : text.subscription[s]}
                      <span className="text-muted-foreground tabular-nums">{num(list.counts[s])}</span>
                    </span>,
                  ] as const
              ),
            ]}
            onChange={setShow}
          />
        </div>
      )}
      {subs.error && !subs.data ? (
        <ErrorAlert error={subs.error} onRetry={() => void subs.refetch()} />
      ) : subs.isPending ? (
        <RowSkeletons count={4} />
      ) : items.length === 0 ? (
        <EmptyPage
          title={filtered ? <Trans>Nobody matches.</Trans> : <Trans>No subscribers yet</Trans>}
          text={!filtered && !names && <Trans>People subscribe on your site; broadcasts go to the list.</Trans>}
        />
      ) : (
        <SubscriberTable
          rows={items}
          names={names}
          cursorId={cursorId}
          selection={selectable ? selection : undefined}
          onOpen={open}
        />
      )}
      <MoreButton query={subs} />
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
