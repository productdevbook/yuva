import { useLingui } from "@lingui/react/macro"
import { ChevronDownIcon } from "lucide-react"
import { useLayoutEffect, useRef, useState } from "react"

import { MenuButton } from "@/components/MenuButton"
import { Button } from "@/components/ui/button"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { lazy } from "@/lib/lazy"
import { cn } from "@/lib/utils"

const MoreTabs = lazy(() => import("@/components/MoreTabs").then((m) => ({ default: m.MoreTabs })))

const GAP = 8
const MORE = 112

function fitting(widths: number[], room: number, active: number) {
  const total = widths.reduce((a, w) => a + w + GAP, 0)
  if (total <= room) return widths.map((_, i) => i)
  const shown: number[] = []
  let used = MORE + (active >= 0 ? widths[active] + GAP : 0)
  for (let i = 0; i < widths.length; i++) {
    if (i === active) continue
    if (used + widths[i] + GAP > room) break
    used += widths[i] + GAP
    shown.push(i)
  }
  if (active >= 0) shown.push(active)
  return shown.toSorted((a, b) => a - b)
}

export function LineTabs<T extends string>({
  label,
  value,
  tabs,
  onChange,
  className,
}: {
  label: string
  value: T | null
  tabs: (readonly [value: T, label: React.ReactNode])[]
  onChange: (value: T) => void
  className?: string
}) {
  const { t } = useLingui()
  const box = useRef<HTMLDivElement>(null)
  const ruler = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState(Infinity)
  const [widths, setWidths] = useState<number[]>([])
  const keys = tabs.map(([v]) => v).join("|")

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

  const active = tabs.findIndex(([v]) => v === value)
  const shown = widths.length === tabs.length ? fitting(widths, room, active) : tabs.map((_, i) => i)
  const hidden = tabs.filter((_, i) => !shown.includes(i))

  return (
    <div ref={box} className={cn("relative flex items-end shadow-[inset_0_-1px_0_var(--border)]", className)}>
      <div ref={ruler} aria-hidden className="invisible absolute inset-x-0 flex h-0 gap-2 overflow-hidden">
        {tabs.map(([v, name]) => (
          <span key={v} className="px-2 text-sm font-medium whitespace-nowrap">
            {name}
          </span>
        ))}
      </div>
      <Tabs value={value} onValueChange={(v) => v && onChange(v as T)} className="min-w-0 gap-0">
        <TabsList variant="line" aria-label={label} className="gap-2 pb-[4.5px] group-data-horizontal/tabs:h-10">
          {shown.map((i) => (
            <TabsTrigger key={tabs[i][0]} value={tabs[i][0]} className="flex-none px-2">
              {tabs[i][1]}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      {hidden.length > 0 && (
        <MenuButton
          align="end"
          button={
            <Button variant="ghost" size="sm" className="mb-1.5 ms-1 text-muted-foreground">
              {t`More`}
              <ChevronDownIcon data-icon="inline-end" />
            </Button>
          }
        >
          <MoreTabs tabs={hidden} value={value} onChange={(v) => onChange(v as T)} />
        </MenuButton>
      )}
    </div>
  )
}
