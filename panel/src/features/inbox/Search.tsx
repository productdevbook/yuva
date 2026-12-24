import { useLingui } from "@lingui/react/macro"
import { SearchIcon, XIcon } from "lucide-react"
import { useEffect, useId, useRef, useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { STATUS_VIEWS, type InboxAddress } from "@/features/inbox/address"
import { searchedNumber, useNumberLookup } from "@/features/inbox/number"
import { useConversations } from "@/features/inbox/queries"
import { useDebounced } from "@/hooks/use-debounced"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useLatest } from "@/hooks/use-latest"
import { useEnumText } from "@/lib/enums"
import { SHORTCUTS } from "@/lib/shortcuts"

function ViewTokens({ address, id }: { address: InboxAddress; id: string }) {
  const { t } = useLingui()
  const text = useEnumText()
  const { params } = address
  const { status, sort } = address.filters
  const sorts = { waiting: t`longest waiting`, sla_due: t`due first`, priority: t`highest priority first` }
  const tokens = [
    status?.length && params.has("status")
      ? { key: t`status`, value: status.map((s) => text.status[s]).join(", ") }
      : null,
    sort && sort !== "last_activity" && params.has("sort") ? { key: t`sort`, value: sorts[sort] } : null,
  ].filter((x) => x !== null)
  if (tokens.length === 0) return null
  return (
    <span id={id} className="flex shrink-0 gap-1 max-sm:hidden">
      {tokens.map(({ key, value }) => (
        <span key={key} className="y-chip y-s12 h-5 px-1.5 whitespace-nowrap">
          <span className="y-q">{key}:</span>
          <span>{value}</span>
        </span>
      ))}
    </span>
  )
}

function OpenNumber({ address, onDone }: { address: InboxAddress; onDone: () => void }) {
  const { navigate } = useRouter()
  const { filters, href, q, view } = address
  const here = useConversations(filters)
  const { lookup, id } = useNumberLookup(q)
  const to = here.data?.pages[0]?.items[0]?.id ?? id
  const settled = !here.isFetching && !lookup.isFetching
  const finish = useLatest(() => {
    onDone()
    if (to) void navigate(href({}, to))
    else if (view === "drafts" || view === "mentions") void navigate(href({ view: "all" }))
  })
  useEffect(() => {
    if (settled) finish.current()
  }, [settled, finish])
  return null
}

export function Search({
  address,
  filter,
  autoFocus,
}: {
  address: InboxAddress
  filter: React.ReactNode
  autoFocus?: boolean
}) {
  const { t } = useLingui()
  const { replace } = useRouter()
  const { q, href, id, view } = address
  const tokens = useId()
  const input = useRef<HTMLInputElement>(null)
  const [text, setText] = useState(q)
  const [seen, setSeen] = useState(q)
  if (seen !== q) {
    setSeen(q)
    if (text.trim() !== q) setText(q)
  }
  const [asked, setAsked] = useState("")
  const typed = useDebounced(text.trim(), 250)
  const apply = useLatest((value: string) => {
    if (value === q || value !== text.trim()) return
    const leave = value && !q && (STATUS_VIEWS as readonly string[]).includes(view)
    void replace(href({ q: value || undefined, ...(leave ? { view: undefined } : {}) }, id), { block: false })
  })
  useEffect(() => apply.current(typed), [typed, apply])
  useHotkeys({ [SHORTCUTS.search]: () => input.current?.focus() })
  return (
    <label className="y-sf y-mt8 min-w-0">
      {asked && asked === q && <OpenNumber address={address} onDone={() => setAsked("")} />}
      <SearchIcon aria-hidden className="y-i" size={16} />
      <ViewTokens address={address} id={tokens} />
      <input
        ref={input}
        aria-describedby={tokens}
        autoFocus={autoFocus}
        name="inbox-search"
        autoComplete="off"
        className="max-sm:text-base"
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          setAsked("")
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && searchedNumber(text)) {
            setAsked(text.trim())
            apply.current(text.trim())
          }
          if (e.key === "Escape") setText("")
          if (e.key === "Escape" || e.key === "Enter") input.current?.blur()
        }}
        placeholder={t`Person, subject or text`}
        aria-label={t`Search conversations`}
      />
      {text && (
        <button type="button" className="y-bt y-gh y-sm y-ic" onClick={() => setText("")} aria-label={t`Clear`}>
          <XIcon aria-hidden className="y-i" size={16} />
        </button>
      )}
      {filter}
    </label>
  )
}
