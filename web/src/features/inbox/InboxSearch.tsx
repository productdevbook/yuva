import { useLingui } from "@lingui/react/macro"
import { SearchIcon, XIcon } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { useLocation, useNavigate } from "react-router"

import { Kbd } from "@/components/common/Kbd"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group"
import type { InboxAddress } from "@/features/inbox/address"
import { OperatorHelp, OperatorList, useOperatorSuggest } from "@/features/mail/SearchOperators"
import { useDebounced } from "@/hooks/use-debounced"
import { useLatest } from "@/hooks/use-latest"

export function InboxSearch({ address }: { address: InboxAddress }) {
  const { t } = useLingui()
  const navigate = useNavigate()
  const { state } = useLocation()
  const focus = !!(state as { search?: boolean } | null)?.search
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
    navigate(href(value && !q ? { q: value, view: undefined } : { q: value || undefined }, id), {
      replace: true,
      state,
    })
  })
  useEffect(() => apply.current(typed), [typed, apply])
  useEffect(() => {
    if (focus) input.current?.focus()
  }, [focus])
  const suggest = useOperatorSuggest(text, setText, input)
  return (
    <div className="relative">
      <InputGroup className="h-8 rounded-lg shadow-none">
        <InputGroupAddon className="ps-2.5">
          <SearchIcon aria-hidden className="size-4 text-faint" />
        </InputGroupAddon>
        <InputGroupInput
          ref={input}
          type="search"
          name="inbox-search"
          {...suggest.inputProps}
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            suggest.typed(e)
          }}
          onKeyDown={(e) => {
            if (suggest.onKeyDown(e)) return
            if (e.key === "Escape") {
              setText("")
              input.current?.blur()
            } else if (e.key === "Enter") input.current?.blur()
          }}
          placeholder={t`Search`}
          aria-label={t`Search conversations`}
          className="text-small"
          data-testid="inbox-search"
        />
        <InputGroupAddon align="inline-end" className="pe-1">
          {text ? (
            <>
              <OperatorHelp />
              <InputGroupButton size="icon-xs" onClick={() => setText("")} aria-label={t`Clear`}>
                <XIcon aria-hidden />
              </InputGroupButton>
            </>
          ) : (
            <Kbd className="phone:hidden">/</Kbd>
          )}
        </InputGroupAddon>
      </InputGroup>
      <OperatorList s={suggest} />
    </div>
  )
}
