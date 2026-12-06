import { useLingui } from "@lingui/react/macro"
import { SearchIcon, XIcon } from "lucide-react"

import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group"

export function SearchField({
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
    <InputGroup className="w-full sm:w-auto sm:min-w-64 sm:flex-1">
      <InputGroupAddon>
        <SearchIcon />
      </InputGroupAddon>
      <InputGroupInput
        ref={input}
        value={value}
        placeholder={placeholder}
        aria-label={label}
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
        <InputGroupAddon align="inline-end">
          <InputGroupButton size="icon-xs" onClick={() => onChange("")} aria-label={t`Clear`}>
            <XIcon />
          </InputGroupButton>
        </InputGroupAddon>
      )}
    </InputGroup>
  )
}
