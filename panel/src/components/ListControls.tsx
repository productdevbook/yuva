import { Trans, useLingui } from "@lingui/react/macro"
import { Columns3Icon, ListFilterIcon } from "lucide-react"
import { useState } from "react"

import { ListFoot } from "@/components/List"
import { PopoverButton } from "@/components/PopoverButton"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { useResetState } from "@/hooks/use-reset-state"

export type FilterOption = { value: string; label: React.ReactNode; count?: number }
export type FilterGroup = { key: string; label: string; options: FilterOption[] }
export type FilterValue = Record<string, string[]>

const popRow = "flex min-h-9 cursor-pointer items-center gap-2 rounded-lg px-2 py-1 hover:bg-muted"
const popHead = "px-2 pt-2 pb-1 text-xs font-medium text-ink-quiet"

function Badge({ n }: { n: number }) {
  return (
    <span className="rounded-full bg-brand-tint px-2 text-xs leading-[22px] font-medium text-brand-ink tabular-nums">
      {n}
    </span>
  )
}

export function ListFilterButton({
  groups,
  value,
  onChange,
}: {
  groups: FilterGroup[]
  value: FilterValue
  onChange: (value: FilterValue) => void
}) {
  const { i18n } = useLingui()
  const on = Object.values(value).reduce((n, v) => n + v.length, 0)
  const flip = (group: string, option: string) => {
    const now = value[group] ?? []
    onChange({ ...value, [group]: now.includes(option) ? now.filter((v) => v !== option) : [...now, option] })
  }
  if (groups.length === 0) return null
  return (
    <PopoverButton
      align="start"
      className="w-70 gap-0 p-1"
      button={
        <Button variant="outline" className="max-sm:h-11">
          <ListFilterIcon data-icon="inline-start" />
          <Trans>Filter</Trans>
          {on > 0 && <Badge n={on} />}
        </Button>
      }
    >
      {groups.map((g) => (
        <div key={g.key} role="group" aria-label={g.label}>
          <p className={popHead}>{g.label}</p>
          {g.options.map((o) => (
            <label key={o.value} className={popRow}>
              <Checkbox checked={(value[g.key] ?? []).includes(o.value)} onCheckedChange={() => flip(g.key, o.value)} />
              <span className="min-w-0 flex-1 truncate">{o.label}</span>
              {o.count !== undefined && (
                <span className="text-xs text-ink-quiet tabular-nums">{i18n.number(o.count)}</span>
              )}
            </label>
          ))}
        </div>
      ))}
    </PopoverButton>
  )
}

export type ShownColumn = { key: string; label: string }

export function ListColumnsButton({
  columns,
  hidden,
  onChange,
}: {
  columns: ShownColumn[]
  hidden: string[]
  onChange: (hidden: string[]) => void
}) {
  const { t } = useLingui()
  if (columns.length === 0) return null
  return (
    <PopoverButton
      align="start"
      className="w-60 gap-0 p-1"
      button={
        <Button variant="outline" className="max-sm:hidden">
          <Columns3Icon data-icon="inline-start" />
          {t({ message: "View", context: "shown columns" })}
        </Button>
      }
    >
      <div role="group" aria-label={t`Shown columns`}>
        <p className={popHead}>
          <Trans>Shown columns</Trans>
        </p>
        {columns.map((c) => (
          <label key={c.key} className={popRow}>
            <Checkbox
              checked={!hidden.includes(c.key)}
              onCheckedChange={() =>
                onChange(hidden.includes(c.key) ? hidden.filter((k) => k !== c.key) : [...hidden, c.key])
              }
            />
            <span className="min-w-0 flex-1 truncate">{c.label}</span>
          </label>
        ))}
      </div>
    </PopoverButton>
  )
}

function readHidden(id: string, initial: string[]) {
  try {
    const saved = localStorage.getItem(`columns:${id}`)
    return saved === null ? initial : (JSON.parse(saved) as string[])
  } catch {
    return initial
  }
}

export function useHiddenColumns(id: string, initial: string[] = []) {
  const [hidden, setHidden] = useState(() => readHidden(id, initial))
  const change = (next: string[]) => {
    setHidden(next)
    try {
      localStorage.setItem(`columns:${id}`, JSON.stringify(next))
    } catch {
      // Storage can be blocked; the choice then lasts for this page only.
    }
  }
  return [hidden, change] as const
}

export function ListChips({
  found,
  onClear,
  children,
}: {
  found?: React.ReactNode
  onClear: () => void
  children: React.ReactNode
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 border-b px-4 py-2 max-sm:px-3">
      {children}
      {found && <span className="text-[13px] text-ink-quiet">{found}</span>}
      <button
        type="button"
        className="text-[13px] font-medium text-link outline-none hover:underline focus-visible:underline"
        onClick={onClear}
      >
        <Trans>Clear the filters</Trans>
      </button>
    </div>
  )
}

export function usePager<R>(
  rows: R[],
  {
    size = 10,
    total,
    more = false,
    loadMore,
    scope = "",
  }: { size?: number; total?: number; more?: boolean; loadMore?: () => void; scope?: unknown } = {}
) {
  const [page, setPage] = useResetState(0, scope)
  const known = total ?? (more ? undefined : rows.length)
  const pages = known === undefined ? undefined : Math.max(1, Math.ceil(known / size))
  const last = pages === undefined ? Infinity : pages - 1
  const at = Math.min(page, Math.max(0, last))
  const shown = rows.slice(at * size, at * size + size)
  const next = () => {
    if ((at + 2) * size > rows.length && more) loadMore?.()
    setPage(at + 1)
  }
  return {
    rows: shown,
    page: at,
    pages,
    total: known,
    from: shown.length ? at * size + 1 : 0,
    to: at * size + shown.length,
    prev: at > 0 ? () => setPage(at - 1) : undefined,
    next: at < last && (rows.length > (at + 1) * size || more) ? next : undefined,
  }
}

export type Pager = ReturnType<typeof usePager>

export function ListPager({ pager, count }: { pager: Pager; count: (n: number) => React.ReactNode }) {
  const { i18n } = useLingui()
  const n = (v: number) => i18n.number(v)
  const range =
    pager.total === 0 ? (
      count(0)
    ) : pager.total === undefined ? (
      <>
        {n(pager.from)}–{n(pager.to)}
      </>
    ) : (
      <>
        {n(pager.from)}–{n(pager.to)} / {count(pager.total)}
      </>
    )
  const paged = pager.pages === undefined || pager.pages > 1
  return (
    <ListFoot
      range={range}
      page={paged && (pager.pages === undefined ? n(pager.page + 1) : `${n(pager.page + 1)} / ${n(pager.pages)}`)}
      onPrev={paged ? pager.prev : undefined}
      onNext={paged ? pager.next : undefined}
    />
  )
}
