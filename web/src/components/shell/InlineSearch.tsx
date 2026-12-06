import { useLingui } from "@lingui/react/macro"
import { SearchIcon, XIcon } from "lucide-react"
import { useRef } from "react"

import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group"

export function InlineSearch({
  value,
  onChange,
  placeholder,
  label: ariaLabel,
  name,
  inputRef,
  onKeyDown,
  inputProps,
  end,
  testId,
  children,
}: {
  value: string
  onChange: (value: string, e?: React.ChangeEvent<HTMLInputElement>) => void
  placeholder?: string
  label?: string
  name?: string
  inputRef?: React.RefObject<HTMLInputElement | null>
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void
  inputProps?: Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "onKeyDown" | "size">
  end?: React.ReactNode
  testId?: string
  children?: React.ReactNode
}) {
  const { t } = useLingui()
  const own = useRef<HTMLInputElement>(null)
  const input = inputRef ?? own
  const label = placeholder ?? t`Search`
  return (
    <InputGroup
      className="h-7 w-64 min-w-0 rounded-md shadow-none phone:h-8 phone:w-auto phone:flex-1"
      data-testid="inline-search"
    >
      <InputGroupAddon className="ps-2">
        <SearchIcon aria-hidden className="size-4 text-faint" />
      </InputGroupAddon>
      <InputGroupInput
        ref={input}
        type="search"
        {...inputProps}
        value={value}
        onChange={(e) => onChange(e.target.value, e)}
        onKeyDown={(e) => {
          onKeyDown?.(e)
          if (e.defaultPrevented) return
          if (e.key === "Escape") {
            onChange("")
            input.current?.blur()
          }
        }}
        placeholder={label}
        name={name}
        aria-label={ariaLabel ?? label}
        className="h-full text-small"
        data-testid={testId}
      />
      {(value !== "" || end) && (
        <InputGroupAddon align="inline-end" className="pe-0.5" onMouseDown={(e) => e.preventDefault()}>
          {end}
          {value !== "" && (
            <InputGroupButton size="icon-xs" onClick={() => onChange("")} aria-label={t`Clear`}>
              <XIcon aria-hidden />
            </InputGroupButton>
          )}
        </InputGroupAddon>
      )}
      {children}
    </InputGroup>
  )
}
