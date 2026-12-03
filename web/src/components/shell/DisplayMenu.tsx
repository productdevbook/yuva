import { Trans, useLingui } from "@lingui/react/macro"
import { SlidersHorizontalIcon } from "lucide-react"
import { useCallback, useId, useState } from "react"

import { ShortcutTip } from "@/components/shell/PageHeader"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Switch } from "@/components/ui/switch"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useSession } from "@/lib/session"

export type Display = { grouping: string; ordering: string; shown: string[]; emptyGroups: boolean }

type DisplayOption = { value: string; label: string }

function displayKey(member: string, page: string) {
  return `display:${member}:${page}`
}

export function useDisplay(page: string, initial: Display) {
  const member = useSession().membership.member_id
  const key = displayKey(member, page)
  const [display, setDisplay] = useState<Display>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(key) ?? "null")
      return raw && typeof raw === "object" ? { ...initial, ...raw } : initial
    } catch {
      return initial
    }
  })
  const set = useCallback(
    (patch: Partial<Display>) =>
      setDisplay((cur) => {
        const next = { ...cur, ...patch }
        try {
          localStorage.setItem(key, JSON.stringify(next))
        } catch {
          // Storage can be blocked; the choice then lasts until the next load only.
        }
        return next
      }),
    [key]
  )
  return [display, set] as const
}

function Choice({
  label,
  value,
  options,
  onChange,
}: {
  label: React.ReactNode
  value: string
  options: DisplayOption[]
  onChange: (v: string) => void
}) {
  const id = useId()
  return (
    <div className="flex items-center justify-between gap-3">
      <Label htmlFor={id} className="text-small text-muted-foreground">
        {label}
      </Label>
      <NativeSelect id={id} size="sm" value={value} onChange={(e) => onChange(e.target.value)} className="w-36">
        {options.map((o) => (
          <NativeSelectOption key={o.value} value={o.value}>
            {o.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </div>
  )
}

export function DisplayMenu({
  display,
  onChange,
  groupings,
  orderings,
  properties,
  look = "default",
}: {
  look?: "default" | "icon"
  display: Display
  onChange: (patch: Partial<Display>) => void
  groupings?: DisplayOption[]
  orderings?: DisplayOption[]
  properties?: DisplayOption[]
}) {
  const { t } = useLingui()
  const empty = useId()
  const label = t`Display`
  return (
    <Popover>
      {look === "icon" ? (
        <ShortcutTip label={label}>
          <PopoverTrigger
            render={<Button variant="faint" size="icon-bar" />}
            aria-label={label}
            data-testid="display-menu"
          >
            <SlidersHorizontalIcon aria-hidden />
          </PopoverTrigger>
        </ShortcutTip>
      ) : (
        <PopoverTrigger
          render={<Button variant="ghost" size="bar" className="aria-expanded:text-foreground phone:w-7 phone:px-0" />}
          aria-label={label}
          title={label}
          data-testid="display-menu"
        >
          <SlidersHorizontalIcon aria-hidden />
          <span data-label>{label}</span>
        </PopoverTrigger>
      )}
      <PopoverContent align="end" className="w-80 gap-3 p-3" data-testid="display-menu-content">
        {groupings && groupings.length > 0 && (
          <Choice
            label={<Trans>Grouping</Trans>}
            value={display.grouping}
            options={groupings}
            onChange={(grouping) => onChange({ grouping })}
          />
        )}
        {orderings && orderings.length > 0 && (
          <Choice
            label={<Trans>Ordering</Trans>}
            value={display.ordering}
            options={orderings}
            onChange={(ordering) => onChange({ ordering })}
          />
        )}
        {groupings && groupings.length > 0 && (
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor={empty} className="text-small text-muted-foreground">
              <Trans>Show empty groups</Trans>
            </Label>
            <Switch
              id={empty}
              checked={display.emptyGroups}
              onCheckedChange={(emptyGroups) => onChange({ emptyGroups })}
            />
          </div>
        )}
        {properties && properties.length > 0 && (
          <div className="flex flex-col gap-2 border-t border-hairline pt-3">
            <span className="text-caption text-muted-foreground">
              <Trans>Properties</Trans>
            </span>
            <ToggleGroup
              multiple
              value={display.shown}
              onValueChange={(shown) => onChange({ shown: shown as string[] })}
              spacing={1}
              className="flex-wrap"
              aria-label={t`Properties`}
            >
              {properties.map((p) => (
                <ToggleGroupItem
                  key={p.value}
                  value={p.value}
                  className="h-6 min-w-0 rounded-md border border-hairline px-2 text-caption font-normal text-muted-foreground aria-pressed:bg-muted aria-pressed:text-foreground"
                >
                  {p.label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}
