import { ChevronRightIcon } from "lucide-react"
import { useEffect, useId, useRef, useState } from "react"
import { Link } from "react-router"

import { Button } from "@/components/ui/button"
import { RowProvider, useEditing } from "@/components/editing"
import { Switch } from "@/components/ui/switch"
import { cn } from "@/lib/utils"

const FLASH_MS = 1200

export type RowAction = { label: React.ReactNode; onClick: () => void; disabled?: boolean }

function useFlash(token: unknown) {
  const last = useRef(token)
  const [on, setOn] = useState(false)
  useEffect(() => {
    if (Object.is(last.current, token)) return
    last.current = token
    setOn(true)
    const timer = setTimeout(() => setOn(false), FLASH_MS)
    return () => clearTimeout(timer)
  }, [token])
  return on
}

export function SettingRow({
  name,
  description,
  value,
  empty,
  action,
  danger,
  to,
  toggle,
  flash,
  edit,
  rowId,
}: {
  name: React.ReactNode
  description: React.ReactNode
  value?: React.ReactNode
  empty?: React.ReactNode
  action?: RowAction
  danger?: boolean
  to?: string
  toggle?: { checked: boolean; onChange: (on: boolean) => void; disabled?: boolean }
  flash?: unknown
  edit?: { label: React.ReactNode; render: () => React.ReactNode }
  rowId?: string
}) {
  const own = useId()
  const id = rowId ?? own
  const nameId = `${own}-name`
  const editing = useEditing()
  const open = !!edit && editing.openId === id
  const flashing = useFlash(flash)
  const blank = value === undefined || value === null || value === ""
  const shown = blank ? (
    empty && <span className="text-sm text-muted-foreground">{empty}</span>
  ) : (
    <span className="min-w-0 truncate text-sm" dir="auto">
      {value}
    </span>
  )
  const row = cn(
    "flex items-center gap-4 rounded-lg py-3 transition-colors duration-700 max-sm:flex-col max-sm:items-stretch max-sm:gap-3",
    flashing && "bg-primary/10 duration-75"
  )
  const label = (
    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
      <span id={nameId} className="text-sm font-medium">
        {name}
      </span>
      <span className="text-sm text-muted-foreground">{description}</span>
    </div>
  )
  if (edit && open)
    return (
      <div id={id} className={cn(row, "flex-col items-stretch")}>
        {label}
        <RowProvider value={{ id, close: () => editing.close(id) }}>{edit.render()}</RowProvider>
      </div>
    )
  if (to)
    return (
      <Link to={to} className={row}>
        {label}
        <span className="flex min-w-0 shrink-0 items-center gap-4 max-sm:hidden">
          {shown}
          <span className="flex w-32 justify-end">
            <ChevronRightIcon className="size-4 text-muted-foreground rtl:rotate-180" />
          </span>
        </span>
        <span className="flex items-center justify-between gap-2 sm:hidden">
          {shown}
          <ChevronRightIcon className="size-4 text-muted-foreground rtl:rotate-180" />
        </span>
      </Link>
    )
  const opener: RowAction | undefined = edit && { label: edit.label, onClick: () => void editing.request(id) }
  const act = action ?? opener
  return (
    <div id={id} className={row}>
      {label}
      <div className="flex min-w-0 shrink-0 items-center gap-4 max-sm:flex-col max-sm:items-stretch max-sm:gap-3 sm:max-w-[60%]">
        {shown}
        {toggle && (
          <Switch
            aria-labelledby={nameId}
            checked={toggle.checked}
            disabled={toggle.disabled}
            onCheckedChange={toggle.onChange}
          />
        )}
        {!act && <span aria-hidden className="w-32 shrink-0 max-sm:hidden" />}
        {act && (
          <Button
            variant={danger ? "destructive" : "secondary"}
            className="w-32 shrink-0 max-sm:w-full"
            aria-describedby={nameId}
            disabled={act.disabled}
            onClick={act.onClick}
          >
            {act.label}
          </Button>
        )}
      </div>
    </div>
  )
}
