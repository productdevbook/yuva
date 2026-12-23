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
  return (
    <section
      className={cn(
        "min-w-0 overflow-hidden rounded-xl border bg-card max-sm:-mx-4 max-sm:rounded-none max-sm:border-x-0",
        className
      )}
    >
      {children}
    </section>
  )
}

export type ListTab = { key: string; label: React.ReactNode; count?: number; to?: string; onPick?: () => void }

export function ListTabs({ label, tabs, current }: { label: string; tabs: ListTab[]; current: string }) {
  const { i18n } = useLingui()
  return (
    <nav aria-label={label} className="flex gap-1 overflow-x-auto border-b px-2 [scrollbar-width:none]">
      {tabs.map((tab) => {
        const here = tab.key === current
        const face = (
          <>
            {tab.label}
            {tab.count !== undefined && (
              <span className="rounded-full bg-muted px-1.5 text-xs leading-[18px] font-semibold text-ink-quiet tabular-nums">
                {i18n.number(tab.count)}
              </span>
            )}
          </>
        )
        const look = cn(
          "relative inline-flex h-11 shrink-0 items-center gap-2 px-2 font-medium whitespace-nowrap text-ink-quiet outline-none hover:text-ink focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
          here &&
            "font-semibold text-ink after:absolute after:inset-x-1 after:-bottom-px after:h-0.5 after:rounded-full after:bg-brand"
        )
        return tab.to ? (
          <Link key={tab.key} to={tab.to} aria-current={here ? "page" : undefined} className={look}>
            {face}
          </Link>
        ) : (
          <button key={tab.key} type="button" aria-pressed={here} className={look} onClick={tab.onPick}>
            {face}
          </button>
        )
      })}
    </nav>
  )
}

export function ListTools({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-center gap-2 border-b px-4 py-2 max-sm:px-3", className)}>{children}</div>
  )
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
    <label className="flex h-9 min-w-60 items-center gap-2 rounded-lg border bg-card ps-3 pe-1 text-ink-quiet focus-within:border-brand max-sm:h-11 max-sm:min-w-0 max-sm:flex-1">
      <SearchIcon aria-hidden className="size-4 shrink-0" />
      <input
        ref={input}
        value={value}
        placeholder={placeholder}
        aria-label={label}
        autoComplete="off"
        className="h-full min-w-0 flex-1 bg-transparent text-ink outline-none placeholder:text-ink-quiet"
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
        <button
          type="button"
          aria-label={t`Clear`}
          onClick={() => onChange("")}
          className="grid size-7 place-items-center rounded-lg hover:bg-hover"
        >
          <XIcon aria-hidden className="size-4" />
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
    <span className="inline-flex h-8 items-center gap-1 rounded-full bg-brand-tint ps-3 pe-1 text-[13px] font-medium text-brand-ink">
      {children}
      <button
        type="button"
        aria-label={label}
        onClick={onRemove}
        className="grid size-6 place-items-center rounded-full hover:bg-black/10"
      >
        <XIcon aria-hidden className="size-3.5" />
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

function cellLook(c: ListColumn<unknown>, phone: boolean, selectable: boolean) {
  if (!phone) return cn("min-w-0", c.num && "text-end tabular-nums")
  const first = selectable ? "col-start-2" : "col-start-1"
  if (c.main) return cn(first, "row-start-1 min-w-0")
  if (c.end) return cn(selectable ? "col-start-3" : "col-start-2", "row-start-1 min-w-0 justify-self-end text-end")
  return cn(first, "min-w-0", c.quiet !== false && "text-[13px] leading-[18px] text-ink-quiet")
}

function Head<R>({ columns, selection }: { columns: ListColumn<R>[]; selection?: Selection }) {
  const { t } = useLingui()
  return (
    <div
      role="row"
      className="grid min-h-9 items-center gap-4 px-4 text-xs leading-4 font-medium text-ink-quiet"
      style={{ gridTemplateColumns: template(columns, !!selection) }}
    >
      {selection && (
        <div role="columnheader" className="flex items-center">
          <Checkbox
            aria-label={t`Select all shown`}
            checked={selection.all}
            indeterminate={selection.count > 0 && !selection.all}
            onCheckedChange={() => selection.toggleAll()}
          />
        </div>
      )}
      {columns.map((c) => (
        <div
          key={c.key}
          role="columnheader"
          aria-sort={c.sort?.active ? (c.sort.desc ? "descending" : "ascending") : undefined}
          className={cn("min-w-0 truncate", c.num && "text-end")}
        >
          {c.sort ? (
            <button
              type="button"
              onClick={c.sort.onSort}
              aria-description={c.sort.label ?? t`Sort by this column`}
              className={cn(
                "inline-flex items-center gap-1 rounded outline-none hover:text-ink focus-visible:ring-2 focus-visible:ring-ring",
                c.sort.active && "font-semibold text-ink"
              )}
            >
              {c.head}
              {c.sort.active &&
                (c.sort.desc ? <ArrowDownIcon className="size-3.5" /> : <ArrowUpIcon className="size-3.5" />)}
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
  return [...(selectable ? ["20px"] : []), ...columns.map((c) => c.width)].join(" ")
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
    <div
      role="row"
      className="flex min-h-9 flex-wrap items-center gap-2 bg-brand-tint px-4 py-1 font-medium text-brand-ink"
    >
      <Checkbox
        aria-label={t`Select all shown`}
        checked={selection.all}
        indeterminate={selection.count > 0 && !selection.all}
        onCheckedChange={() => selection.toggleAll()}
      />
      <span className="ms-2">
        <Trans>{n} selected</Trans>
      </span>
      {onAll && all && selection.all && total !== selection.count && (
        <button type="button" className="font-medium text-link hover:underline" onClick={onAll}>
          <Trans>Select all {all}</Trans>
        </button>
      )}
      <span className="flex-1" />
      <div className="flex flex-wrap items-center gap-2 text-ink">{children}</div>
      <Button variant="ghost" size="sm" className="text-brand-ink" onClick={selection.stop}>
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
    <div ref={box} role="table" aria-label={label} aria-busy={loading}>
      {selecting && bulk ? bulk : !phone && <Head columns={columns} selection={selection} />}
      {loading
        ? Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="flex min-h-12 items-center border-t px-4">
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
                  "relative grid min-h-12 items-center gap-4 border-t px-4 hover:bg-muted/60",
                  phone && "min-h-16 gap-x-3 gap-y-1 py-2",
                  picked && "bg-brand-tint hover:bg-brand-tint",
                  cursorId === id && !picked && "bg-muted"
                )}
                style={{
                  gridTemplateColumns: phone ? (selection ? "20px minmax(0,1fr) auto" : "minmax(0,1fr) auto") : cols,
                }}
              >
                {selection && (
                  <div
                    role="cell"
                    className={cn(
                      "relative z-1 flex items-center",
                      phone && "col-start-1 row-span-3 row-start-1 self-start pt-0.5"
                    )}
                  >
                    {(!selectable || selectable(row)) && (
                      <Checkbox
                        aria-label={t`Select ${title}`}
                        checked={picked}
                        onCheckedChange={(_, { event }) =>
                          selection.toggle(id, event instanceof MouseEvent && event.shiftKey)
                        }
                      />
                    )}
                  </div>
                )}
                {columns.map((c) => {
                  const value = c.cell(row)
                  const labelled = phone && !c.main && !c.end && !!c.head && value != null && value !== false
                  return (
                    <div key={c.key} role="cell" className={cellLook(c as ListColumn<unknown>, phone, !!selection)}>
                      {c.main && to ? (
                        <RowLink to={to(row)}>{value}</RowLink>
                      ) : labelled ? (
                        <span className="flex min-w-0 items-baseline gap-1.5">
                          <span className="shrink-0">{c.head}</span>
                          <span className="min-w-0 truncate text-ink">{value}</span>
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
    <Link
      to={to}
      className="block min-w-0 outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
    >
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
    <div className="flex flex-col items-center gap-2 border-t px-4 py-12 text-center">
      <h3 className="text-base font-semibold">{title}</h3>
      {text && <p className="max-w-[420px] text-ink-quiet">{text}</p>}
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
    <div className="flex min-h-12 items-center gap-2 border-t px-4 text-ink-quiet">
      <span className="min-w-0 truncate">{range}</span>
      {(paged || page) && (
        <span className="ms-auto flex items-center gap-2">
          {paged && (
            <Button
              variant="outline"
              size="icon-sm"
              className="max-sm:size-11"
              aria-label={t`Previous page`}
              disabled={!onPrev}
              onClick={onPrev}
            >
              <ChevronLeftIcon className="rtl:rotate-180" />
            </Button>
          )}
          {page && <span className="text-[13px] tabular-nums">{page}</span>}
          {paged && (
            <Button
              variant="outline"
              size="icon-sm"
              className="max-sm:size-11"
              aria-label={t`Next page`}
              disabled={!onNext}
              onClick={onNext}
            >
              <ChevronRightIcon className="rtl:rotate-180" />
            </Button>
          )}
        </span>
      )}
    </div>
  )
}
