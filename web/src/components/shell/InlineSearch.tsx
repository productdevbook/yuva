import { useLingui } from "@lingui/react/macro"
import { SearchIcon, XIcon } from "lucide-react"
import { useRef, useState } from "react"

import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group"
import { cn } from "@/lib/utils"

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
  const [focused, setFocused] = useState(false)
  const open = focused || value !== ""
  const label = placeholder ?? t`Search`
  return (
    <InputGroup
      className={cn(
        "h-7 w-7 rounded-md border-transparent bg-transparent shadow-none dark:bg-transparent transition-all duration-120 phone:h-8 phone:w-8",
        open && "w-48 border-input bg-background phone:w-40"
      )}
      onClick={() => input.current?.focus()}
      data-testid="inline-search"
    >
      <InputGroupAddon className="ps-1.5">
        <SearchIcon aria-hidden className="size-4 text-muted-foreground" />
      </InputGroupAddon>
      <InputGroupInput
        ref={input}
        type="search"
        {...inputProps}
        value={value}
        onChange={(e) => onChange(e.target.value, e)}
        onFocus={(e) => {
          setFocused(true)
          inputProps?.onFocus?.(e)
        }}
        onBlur={(e) => {
          setFocused(false)
          inputProps?.onBlur?.(e)
        }}
        onKeyDown={(e) => {
          onKeyDown?.(e)
          if (e.defaultPrevented) return
          if (e.key === "Escape") {
            onChange("")
            input.current?.blur()
          }
        }}
        placeholder={open ? label : undefined}
        name={name}
        aria-label={ariaLabel ?? label}
        className={cn("h-full text-small", !open && "w-0 px-0")}
        data-testid={testId}
      />
      {(value !== "" || (open && end)) && (
        <InputGroupAddon align="inline-end" className="pe-0.5" onMouseDown={(e) => e.preventDefault()}>
          {open && end}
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
