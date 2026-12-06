import { useLingui } from "@lingui/react/macro"
import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox"
import { XIcon } from "lucide-react"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxItem,
  ComboboxList,
  useComboboxAnchor,
} from "@/components/ui/combobox"
import { FieldError } from "@/components/ui/field"
import { useContactSearch } from "@/features/contact/queries"
import { useDebounced } from "@/hooks/use-debounced"
import { parseAddresses } from "@/lib/senders"

export function AddressInput({
  id,
  label,
  value,
  onChange,
  max = 20,
  invalid,
  autoFocus,
}: {
  id?: string
  label: string
  value: string[]
  onChange: (next: string[]) => void
  max?: number
  invalid?: boolean
  autoFocus?: boolean
}) {
  const { t } = useLingui()
  const anchor = useComboboxAnchor()
  const [text, setText] = useState("")
  const [error, setError] = useState("")
  const [open, setOpen] = useState(false)
  const query = useDebounced(text.trim(), 200)
  const found = useContactSearch(query, query.length >= 2).data ?? []
  const options =
    text.trim().length < 2
      ? []
      : found
          .flatMap((c) => c.emails.map((email) => ({ email: email.toLowerCase(), name: c.name })))
          .filter((o) => !value.includes(o.email))
          .slice(0, 6)

  const add = (raw: string) => {
    const { valid, invalid: bad } = parseAddresses(raw)
    const merged = [...new Set([...value, ...valid])]
    const next = merged.slice(0, max)
    if (next.length !== value.length) onChange(next)
    setText(bad.join(" "))
    setError(
      bad.length > 0 ? t`${bad[0]} is not an e-mail address` : merged.length > max ? t`At most ${max} addresses` : ""
    )
    return bad.length === 0
  }

  return (
    <div className="min-w-0 flex-1">
      <Combobox
        multiple
        filter={null}
        value={value}
        onValueChange={(next: string[]) => {
          onChange(next.slice(0, max))
          setText("")
          setError("")
        }}
        inputValue={text}
        onInputValueChange={(next, details) => {
          if (details.reason !== "input-change") return
          if (/[,;\s]$/.test(next) && next.trim()) add(next)
          else {
            setText(next)
            setError("")
          }
        }}
        open={open && options.length > 0}
        onOpenChange={setOpen}
      >
        <ComboboxChips ref={anchor}>
          {value.map((email) => (
            <ComboboxChip key={email} showRemove={false}>
              <span className="max-w-56 truncate">{email}</span>
              <ComboboxPrimitive.ChipRemove
                render={<Button variant="ghost" size="icon-xs" className="size-4.5" />}
                aria-label={t`Remove ${email}`}
              >
                <XIcon />
              </ComboboxPrimitive.ChipRemove>
            </ComboboxChip>
          ))}
          <ComboboxChipsInput
            id={id}
            aria-label={label}
            aria-invalid={invalid || !!error || undefined}
            inputMode="email"
            autoCapitalize="off"
            autoComplete="off"
            spellCheck={false}
            autoFocus={autoFocus}
            placeholder={value.length === 0 ? t`Add an address` : undefined}
            onBlur={() => {
              if (text.trim()) add(text)
            }}
            onPaste={(e) => {
              const pasted = e.clipboardData.getData("text")
              if (!/[,;\s]/.test(pasted.trim())) return
              e.preventDefault()
              add(`${text} ${pasted}`)
            }}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.metaKey || e.ctrlKey) return
              if (e.currentTarget.getAttribute("aria-activedescendant")) return
              e.preventDefault()
              if (text.trim()) add(text)
            }}
          />
        </ComboboxChips>
        <ComboboxContent anchor={anchor}>
          <ComboboxList>
            {options.map((o) => (
              <ComboboxItem key={o.email} value={o.email}>
                <span className="truncate">{o.name || o.email}</span>
                {o.name && <span className="truncate text-muted-foreground">{o.email}</span>}
              </ComboboxItem>
            ))}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      {error && <FieldError>{error}</FieldError>}
    </div>
  )
}
