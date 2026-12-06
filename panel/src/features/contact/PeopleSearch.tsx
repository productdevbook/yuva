import { useLingui } from "@lingui/react/macro"
import { SearchIcon, XIcon } from "lucide-react"

import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group"

export function PeopleSearch({
  value,
  onChange,
  onKey,
  input,
}: {
  value: string
  onChange: (value: string) => void
  onKey: (key: "ArrowDown" | "ArrowUp" | "Enter") => void
  input: React.Ref<HTMLInputElement>
}) {
  const { t } = useLingui()
  return (
    <InputGroup className="w-full sm:w-auto sm:min-w-64 sm:flex-1">
      <InputGroupAddon>
        <SearchIcon />
      </InputGroupAddon>
      <InputGroupInput
        ref={input}
        name="people-search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            onChange("")
            e.currentTarget.blur()
          }
          if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "Enter") return
          e.preventDefault()
          onKey(e.key)
        }}
        placeholder={t`Search by name, e-mail or id`}
        aria-label={t`Search people`}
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
