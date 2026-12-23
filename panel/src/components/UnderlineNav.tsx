import { useLingui } from "@lingui/react/macro"
import { ChevronDownIcon, type LucideIcon } from "lucide-react"
import { useLayoutEffect, useRef, useState } from "react"
import { Link, useRouter } from "@hamur/adapter-react"

import { MenuButton } from "@/components/MenuButton"
import { Button } from "@/components/ui/button"
import { lazy } from "@/lib/lazy"
import { cn } from "@/lib/utils"

const MoreTabs = lazy(() => import("@/components/MoreTabs").then((m) => ({ default: m.MoreTabs })))

export type NavItem = { key: string; to: string; label: string; icon?: LucideIcon; count?: React.ReactNode }

const GAP = 4
const MORE = 120

function fitting(widths: number[], room: number, kept: number[]) {
  if (widths.reduce((a, w) => a + w + GAP, 0) <= room) return widths.map((_, i) => i)
  const shown = [...kept]
  let used = kept.reduce((a, i) => a + widths[i] + GAP, MORE)
  for (let i = 0; i < widths.length; i++) {
    if (kept.includes(i)) continue
    if (used + widths[i] + GAP > room) break
    used += widths[i] + GAP
    shown.push(i)
  }
  return shown.toSorted((a, b) => a - b)
}

function Entry({ item, current }: { item: NavItem; current: boolean }) {
  const Icon = item.icon
  return (
    <>
      {Icon && <Icon className="size-4 text-ink-quiet max-md:hidden" />}
      {item.label}
      {item.count !== undefined && (
        <span
          className={cn(
            "rounded-full bg-muted px-1.5 text-xs leading-[18px] font-semibold text-ink-quiet tabular-nums",
            current && "text-ink"
          )}
        >
          {item.count}
        </span>
      )}
    </>
  )
}

export function UnderlineNav({
  label,
  items,
  current,
  keep = [],
  className,
}: {
  label: string
  items: NavItem[]
  current: string | null
  keep?: string[]
  className?: string
}) {
  const { t } = useLingui()
  const { navigate } = useRouter()
  const box = useRef<HTMLElement>(null)
  const ruler = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState(Infinity)
  const [widths, setWidths] = useState<number[]>([])
  const keys = items.map((i) => `${i.key}:${String(i.count ?? "")}`).join("|")

  useLayoutEffect(() => {
    const el = ruler.current
    if (el) setWidths([...el.children].map((c) => (c as HTMLElement).offsetWidth))
  }, [keys])
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const watch = new ResizeObserver(() => setRoom(el.clientWidth))
    watch.observe(el)
    return () => watch.disconnect()
  }, [])

  const kept = items.flatMap((i, n) => (i.key === current || keep.includes(i.key) ? [n] : []))
  const shown = widths.length === items.length ? fitting(widths, room, kept) : items.map((_, i) => i)
  const hidden = items.filter((_, i) => !shown.includes(i))
  const item = "flex h-10 items-center gap-2 px-2 font-medium whitespace-nowrap max-sm:h-11"

  return (
    <nav ref={box} aria-label={label} className={cn("relative flex min-w-0 items-center border-b", className)}>
      <div ref={ruler} aria-hidden className="invisible absolute inset-x-0 flex h-0 gap-1 overflow-hidden">
        {items.map((i) => (
          <span key={i.key} className={cn(item, "font-semibold")}>
            <Entry item={i} current={false} />
          </span>
        ))}
      </div>
      <ul className="flex min-w-0 items-center gap-1">
        {shown.map((n) => {
          const i = items[n]
          const here = i.key === current
          return (
            <li key={i.key} className="relative flex items-center">
              <Link
                to={i.to}
                aria-current={here ? "page" : undefined}
                className={cn(
                  item,
                  "text-ink-quiet outline-none hover:text-ink focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                  here && "font-semibold text-ink"
                )}
              >
                <Entry item={i} current={here} />
              </Link>
              {here && <span aria-hidden className="absolute inset-x-1 -bottom-px h-0.5 rounded-full bg-brand" />}
            </li>
          )
        })}
      </ul>
      {hidden.length > 0 && (
        <MenuButton
          align="start"
          button={
            <Button variant="ghost" size="sm" className="ms-1 text-muted-foreground">
              {t`More`}
              <ChevronDownIcon data-icon="inline-end" />
            </Button>
          }
        >
          <MoreTabs
            tabs={hidden.map((i) => [i.key, i.label] as const)}
            value={current}
            onChange={(k) => {
              const to = items.find((i) => i.key === k)?.to
              if (to) void navigate(to)
            }}
          />
        </MenuButton>
      )}
    </nav>
  )
}
