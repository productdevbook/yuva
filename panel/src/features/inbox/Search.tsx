import { useLingui } from "@lingui/react/macro"
import { SearchIcon, XIcon } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { useNavigate } from "react-router"

import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group"
import type { InboxAddress } from "@/features/inbox/address"
import { useDebounced } from "@/hooks/use-debounced"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useLatest } from "@/hooks/use-latest"
import { SHORTCUTS } from "@/lib/shortcuts"

export function Search({
  address,
  filter,
  autoFocus,
}: {
  address: InboxAddress
  filter: React.ReactNode
  autoFocus?: boolean
}) {
  const { t } = useLingui()
  const navigate = useNavigate()
  const { q, href, id } = address
  const input = useRef<HTMLInputElement>(null)
  const [text, setText] = useState(q)
  const [seen, setSeen] = useState(q)
  if (seen !== q) {
    setSeen(q)
    if (text.trim() !== q) setText(q)
  }
  const typed = useDebounced(text.trim(), 250)
  const apply = useLatest((value: string) => {
    if (value === q || value !== text.trim()) return
    void navigate(href({ q: value || undefined }, id), { replace: true })
  })
  useEffect(() => apply.current(typed), [typed, apply])
  useHotkeys({ [SHORTCUTS.search]: () => input.current?.focus() })
  return (
    <InputGroup>
      <InputGroupAddon>
        <SearchIcon />
      </InputGroupAddon>
      <InputGroupInput
        ref={input}
        autoFocus={autoFocus}
        name="inbox-search"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setText("")
          if (e.key === "Escape" || e.key === "Enter") input.current?.blur()
        }}
        placeholder={t`Search people or subjects`}
        aria-label={t`Search conversations`}
      />
      <InputGroupAddon align="inline-end" className="gap-0.5">
        {text && (
          <InputGroupButton size="icon-xs" onClick={() => setText("")} aria-label={t`Clear`}>
            <XIcon />
          </InputGroupButton>
        )}
        {filter}
      </InputGroupAddon>
    </InputGroup>
  )
}
