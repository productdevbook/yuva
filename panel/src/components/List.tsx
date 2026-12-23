import { Trans, useLingui } from "@lingui/react/macro"
import { ArrowDownIcon, ArrowUpIcon, ChevronLeftIcon, ChevronRightIcon, SearchIcon, XIcon } from "lucide-react"
import { useLayoutEffect, useRef, useState } from "react"
import { Link } from "@hamur/adapter-react"

import { useIsPhone } from "@/app/frame"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Skeleton } from "@/components/ui/skeleton"
import { useMediaQuery } from "@/hooks/use-media-query"
import type { Selection } from "@/hooks/use-selection"
import { cn } from "@/lib/utils"

export function ListFrame({ children, className }: { children: React.ReactNode; className?: string }) {
  return <section className={cn("y-cd", className)}>{children}</section>
}

export type ListTab = { key: string; label: React.ReactNode; count?: number; to?: string; onPick?: () => void }

export function ListTabs({ label, tabs, current }: { label: string; tabs: ListTab[]; current: string }) {
  const { i18n } = useLingui()
  return (
    <div role="tablist" aria-label={label} className="y-tbs">
      {tabs.map((tab) => {
        const here = tab.key === current
        const face = (
          <>
            {tab.label}
            {tab.count !== undefined && <span className="y-k">{i18n.number(tab.count)}</span>}
          </>
        )
        return tab.to ? (
          <Link key={tab.key} to={tab.to} role="tab" aria-selected={here} aria-current={here ? "page" : undefined}>
            {face}
          </Link>
        ) : (
          <button key={tab.key} type="button" role="tab" aria-selected={here} onClick={tab.onPick}>
            {face}
          </button>
        )
      })}
    </div>
  )
}

export function ListTools({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("y-tl", className)}>{children}</div>
}

export function ListSearch({
  label,
  value,
  onChange,
  onKey,
  input,
  placeholder = label,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  onKey?: (key: "ArrowDown" | "ArrowUp" | "Enter") => void
  input?: React.Ref<HTMLInputElement>
  placeholder?: string
}) {
  const { t } = useLingui()
  return (
    <label className="y-sf">
      <SearchIcon aria-hidden className="y-i" size={16} />
      <span className="y-vh">{label}</span>
      <input
        ref={input}
        value={value}
        placeholder={placeholder}
        autoComplete="off"
        className="max-sm:text-base"
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            onChange("")
            e.currentTarget.blur()
          }
          if (!onKey || (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "Enter")) return
          e.preventDefault()
          onKey(e.key)
        }}
      />
      {value && (
        <button type="button" aria-label={t`Clear`} onClick={() => onChange("")} className="y-bt y-gh y-sm y-ic">
          <XIcon aria-hidden className="y-i" size={16} />
        </button>
      )}
    </label>
  )
}

export function ListChip({
  children,
  onRemove,
  label,
}: {
  children: React.ReactNode
  onRemove: () => void
  label: string
}) {
  return (
    <span className="y-chip">
      {children}
      <button type="button" aria-label={label} onClick={onRemove}>
        <XIcon aria-hidden className="y-i" size={14} />
      </button>
    </span>
  )
}

export type ListColumn<R> = {
  key: string
  head: React.ReactNode
  width: string
  cell: (row: R) => React.ReactNode
  num?: boolean
  main?: boolean
  end?: boolean
  quiet?: boolean
  phone?: false
  from?: "md" | "lg" | "xl"
  sort?: { active: boolean; desc?: boolean; onSort: () => void; label?: string }
}

const FROM = { md: "(min-width: 768px)", lg: "(min-width: 1024px)", xl: "(min-width: 1280px)" }

const RANK = { md: 1, lg: 2, xl: 3 }
const GAP = 16
const PADDING = 32
const CHECK = 20

function least(width: string) {
  return Number(/^(?:minmax\()?(\d+)px/.exec(width)?.[1] ?? 0)
}

export function fitColumns<R>(columns: ListColumn<R>[], room: number, selectable: boolean) {
  const shown = [...columns]
  const need = () =>
    shown.reduce((sum, c) => sum + least(c.width) + GAP, PADDING - GAP + (selectable ? CHECK + GAP : 0))
  while (need() > room) {
    const rank = (c: ListColumn<R>) => (c.from ? RANK[c.from] : 0)
    const top = Math.max(...shown.map(rank))
    if (top === 0) break
    const at = shown.findLastIndex((c) => rank(c) === top)
    shown.splice(at, 1)
  }
  return shown
}

function useShown<R>(columns: ListColumn<R>[], selectable: boolean) {
  const phone = useIsPhone()
  const md = useMediaQuery(FROM.md)
  const lg = useMediaQuery(FROM.lg)
  const xl = useMediaQuery(FROM.xl)
  const fits = { md, lg, xl }
  const box = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState(Infinity)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const watch = new ResizeObserver(() => setRoom(el.clientWidth))
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  return {
    box,
    phone,
    columns: phone
      ? columns.filter((c) => c.phone !== false)
      : fitColumns(
          columns.filter((c) => !c.from || fits[c.from]),
          room,
          selectable
        ),
  }
}

function cellLook(c: ListColumn<unknown>, phone: boolean) {
  return cn(
    "y-c",
    c.num && "y-num",
    c.main && "y-k1",
    c.end && "y-end",
    phone && !c.main && !c.end && c.quiet !== false && "y-sm"
  )
}

function Head<R>({ columns, selection }: { columns: ListColumn<R>[]; selection?: Selection }) {
  const { t } = useLingui()
  return (
    <div role="row" className="y-tr y-hd" style={{ "--cols": template(columns, !!selection) } as React.CSSProperties}>
      {selection && (
        <div role="columnheader" className="y-c y-ck">
          <label className="y-cbw">
            <Checkbox
              aria-label={t`Select all shown`}
              checked={selection.all}
              indeterminate={selection.count > 0 && !selection.all}
              onCheckedChange={() => selection.toggleAll()}
            />
          </label>
        </div>
      )}
      {columns.map((c) => (
        <div
          key={c.key}
          role="columnheader"
          aria-sort={c.sort?.active ? (c.sort.desc ? "descending" : "ascending") : undefined}
          className={cn("y-c y-el", c.num && "y-num")}
        >
          {c.sort ? (
            <button
              type="button"
              onClick={c.sort.onSort}
              aria-description={c.sort.label ?? t`Sort by this column`}
              className={cn("y-sortb", c.sort.active && "y-on")}
            >
              {c.head}
              {c.sort.active &&
                (c.sort.desc ? (
                  <ArrowDownIcon aria-hidden className="y-i" size={14} />
                ) : (
                  <ArrowUpIcon aria-hidden className="y-i" size={14} />
                ))}
            </button>
          ) : (
            c.head
          )}
        </div>
      ))}
    </div>
  )
}

function template<R>(columns: ListColumn<R>[], selectable: boolean) {
  return [...(selectable ? ["44px"] : []), ...columns.map((c) => c.width)].join(" ")
}

export function ListBulk({
  selection,
  total,
  onAll,
  children,
}: {
  selection: Selection
  total?: number
  onAll?: () => void
  children?: React.ReactNode
}) {
  const { t, i18n } = useLingui()
  const n = i18n.number(selection.count)
  const all = total !== undefined ? i18n.number(total) : undefined
  return (
    <div role="row" className="y-bulk">
      <label className="y-cbw">
        <Checkbox
          aria-label={t`Select all shown`}
          checked={selection.all}
          indeterminate={selection.count > 0 && !selection.all}
          onCheckedChange={() => selection.toggleAll()}
        />
      </label>
      <span className="ms-2">
        <Trans>{n} selected</Trans>
      </span>
      {onAll && all && selection.all && total !== selection.count && (
        <button type="button" className="y-lk" onClick={onAll}>
          <Trans>Select all {all}</Trans>
        </button>
      )}
      <span className="flex-1" />
      <div className="y-row y-wrap text-(--m)">{children}</div>
      <Button variant="ghost" size="sm" className="text-(--act)" onClick={selection.stop}>
        <Trans>Clear the selection</Trans>
      </Button>
    </div>
  )
}

export function ListTable<R>({
  label,
  columns: all,
  rows,
  rowKey,
  to,
  name,
  selection,
  selectable,
  cursorId,
  loading,
  bulk,
  hidden,
}: {
  label: string
  columns: ListColumn<R>[]
  rows: R[]
  rowKey: (row: R) => string
  to?: (row: R) => string
  name?: (row: R) => string
  selection?: Selection
  selectable?: (row: R) => boolean
  cursorId?: string | null
  loading?: boolean
  bulk?: React.ReactNode
  hidden?: string[]
}) {
  const { t } = useLingui()
  const { box, phone, columns } = useShown(hidden ? all.filter((c) => !hidden.includes(c.key)) : all, !!selection)
  const cols = template(columns, !!selection)
  const selecting = !!selection && selection.count > 0
  return (
    <div ref={box} role="table" aria-label={label} aria-busy={loading} className="y-tb">
      {selecting && bulk ? bulk : !phone && <Head columns={columns} selection={selection} />}
      {loading
        ? Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="y-tr" style={{ "--cols": "1fr" } as React.CSSProperties}>
              <Skeleton className="h-5 w-full" />
            </div>
          ))
        : rows.map((row) => {
            const id = rowKey(row)
            const picked = !!selection?.has(id)
            const title = name?.(row) ?? id
            return (
              <div
                key={id}
                role="row"
                data-row-id={id}
                data-state={picked ? "selected" : undefined}
                className={cn(
                  "y-tr relative",
                  !!selection && "y-sl",
                  !!to && "y-cl",
                  picked && "y-sel",
                  cursorId === id && !picked && "bg-(--noz)"
                )}
                style={{ "--cols": cols } as React.CSSProperties}
              >
                {selection && (
                  <div role="cell" className="y-c y-ck relative z-1">
                    {(!selectable || selectable(row)) && (
                      <label className="y-cbw">
                        <Checkbox
                          aria-label={t`Select ${title}`}
                          checked={picked}
                          onCheckedChange={(_, { event }) =>
                            selection.toggle(id, event instanceof MouseEvent && event.shiftKey)
                          }
                        />
                      </label>
                    )}
                  </div>
                )}
                {columns.map((c) => {
                  const value = c.cell(row)
                  const labelled = phone && !!c.num && !c.main && !c.end && !!c.head && value != null && value !== false
                  return (
                    <div key={c.key} role="cell" className={cellLook(c as ListColumn<unknown>, phone)}>
                      {c.main && to ? (
                        <RowLink to={to(row)}>{value}</RowLink>
                      ) : labelled ? (
                        <span className="flex min-w-0 items-baseline gap-1.5">
                          <span className="shrink-0">{c.head}</span>
                          <span className="y-el text-(--m)">{value}</span>
                        </span>
                      ) : (
                        value
                      )}
                    </div>
                  )
                })}
              </div>
            )
          })}
    </div>
  )
}

function RowLink({ to, children }: { to: string; children: React.ReactNode }) {
  return (
    <Link to={to} className="block min-w-0 after:absolute after:inset-0">
      {children}
    </Link>
  )
}

export function ListEmpty({
  title,
  text,
  action,
}: {
  title: React.ReactNode
  text?: React.ReactNode
  action?: React.ReactNode
}) {
  return (
    <div className="y-empty">
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}

export function ListFoot({
  range,
  page,
  onPrev,
  onNext,
}: {
  range: React.ReactNode
  page?: React.ReactNode
  onPrev?: () => void
  onNext?: () => void
}) {
  const { t } = useLingui()
  const paged = !!onPrev || !!onNext
  return (
    <div className="y-cf y-q">
      <span className="y-el">{range}</span>
      {(paged || page) && (
        <span className="y-pager">
          {paged && (
            <Button variant="outline" size="icon-sm" aria-label={t`Previous page`} disabled={!onPrev} onClick={onPrev}>
              <ChevronLeftIcon className="rtl:rotate-180" />
            </Button>
          )}
          {page && <span className="y-s13">{page}</span>}
          {paged && (
            <Button variant="outline" size="icon-sm" aria-label={t`Next page`} disabled={!onNext} onClick={onNext}>
              <ChevronRightIcon className="rtl:rotate-180" />
            </Button>
          )}
        </span>
      )}
    </div>
  )
}
