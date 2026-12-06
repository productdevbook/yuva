import { useLingui } from "@lingui/react/macro"
import { XIcon } from "lucide-react"
import { useId, useState } from "react"

import { IconButton } from "@/components/IconButton"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { COLOR_RE, ratio } from "@/features/designs/colors"
import { cn } from "@/lib/utils"

export function Contrast({ fg, bg }: { fg: string; bg: string }) {
  const { t } = useLingui()
  const r = ratio(fg, bg)
  const value = r.toFixed(1)
  const good = r >= 4.5
  const text = good ? t`Easy to read: ${value}:1` : t`Hard to read: ${value}:1, aim for 4.5:1`
  return (
    <span className={cn("text-xs tabular-nums", good ? "text-muted-foreground" : "text-warn")} title={text}>
      <span aria-hidden>{good ? value : `⚠ ${value}`}</span>
      <span className="sr-only">{text}</span>
    </span>
  )
}

export function ColorField({
  label,
  value,
  onChange,
  fallback,
  clearable,
  on,
}: {
  label: React.ReactNode
  value: string | undefined
  onChange: (v: string | undefined) => void
  fallback?: string
  clearable?: boolean
  on?: string
}) {
  const { t } = useLingui()
  const id = useId()
  const [typed, setTyped] = useState<string | null>(null)
  const shown = typed ?? value ?? ""
  const used = value ?? fallback
  const wrong = shown !== "" && !COLOR_RE.test(shown)
  return (
    <Field orientation="horizontal" data-invalid={wrong || undefined}>
      <input
        type="color"
        className="size-7 shrink-0 cursor-pointer rounded-md border"
        aria-label={t`Pick a colour`}
        value={(used ?? "#ffffff").toLowerCase()}
        onChange={(e) => {
          setTyped(null)
          onChange(e.target.value)
        }}
      />
      <FieldLabel htmlFor={id} className="min-w-0 flex-1">
        {label}
      </FieldLabel>
      {on && used && <Contrast fg={used} bg={on} />}
      {clearable && value && (
        <IconButton size="icon-xs" label={t`Use the default`} onClick={() => onChange(undefined)}>
          <XIcon />
        </IconButton>
      )}
      <Input
        id={id}
        dir="ltr"
        className="w-24 shrink-0"
        value={shown}
        placeholder={fallback}
        maxLength={7}
        spellCheck={false}
        aria-invalid={wrong || undefined}
        onChange={(e) => {
          const raw = e.target.value.trim()
          const next = raw && !raw.startsWith("#") ? `#${raw}` : raw
          setTyped(next)
          if (COLOR_RE.test(next)) onChange(next.toLowerCase())
          else if (next === "" && clearable) onChange(undefined)
        }}
        onBlur={() => setTyped(null)}
      />
    </Field>
  )
}
