import { useLingui } from "@lingui/react/macro"
import { CircleHelpIcon } from "lucide-react"
import { lazy, Suspense, useId, useState } from "react"

import { InputGroupButton } from "@/components/ui/input-group"
import { FOLDERS, useFolderLabels } from "@/features/mail/folders"
import { cn } from "@/lib/utils"

const OperatorSheet = lazy(() => import("@/features/mail/OperatorSheet").then((m) => ({ default: m.OperatorSheet })))

type Suggestion = { id: string; label: string; detail: string; insert: string; pick: boolean }

const KEYS = ["from", "to", "cc", "subject", "has", "is", "in", "before", "after"] as const
type Key = (typeof KEYS)[number]

export function useDetails(): Record<Key, string> {
  const { t } = useLingui()
  return {
    from: t`sender address or name`,
    to: t`recipient address`,
    cc: t`copied address`,
    subject: t`words in the subject`,
    has: t`what a message has`,
    is: t`state of the conversation`,
    in: t`a mail folder`,
    before: t`sent before a day`,
    after: t`sent on or after a day`,
  }
}

export function useOperatorSuggest(
  query: string,
  setQuery: (q: string) => void,
  input: React.RefObject<HTMLInputElement | null>
) {
  const { t } = useLingui()
  const details = useDetails()
  const folderLabels = useFolderLabels()
  const listId = useId()
  const [caret, setCaret] = useState(0)
  const [focused, setFocused] = useState(false)
  const [dismissed, setDismissed] = useState(false)
  const [index, setIndex] = useState(0)

  const before = query.slice(0, caret)
  const start = Math.max(before.lastIndexOf(" "), before.lastIndexOf("\t")) + 1
  const quoted = (before.match(/"/g)?.length ?? 0) % 2 === 1
  const raw = before.slice(start)
  const neg = raw.startsWith("-") ? "-" : ""
  const token = raw.slice(neg.length)
  const colon = token.indexOf(":")

  let items: Suggestion[] = []
  if (!quoted && token) {
    if (colon < 0) {
      const word = token.toLowerCase()
      items = KEYS.filter((k) => k.startsWith(word)).map((k) => ({
        id: k,
        label: `${k}:`,
        detail: details[k],
        insert: `${neg}${k}:`,
        pick: true,
      }))
    } else {
      const key = token.slice(0, colon).toLowerCase()
      const value = token.slice(colon + 1).toLowerCase()
      const fixed: [string, string][] | null =
        key === "has"
          ? [["attachment", t`has an attachment`]]
          : key === "is"
            ? [["starred", t`starred by you`]]
            : key === "in"
              ? FOLDERS.map((f): [string, string] => [f, folderLabels[f]])
              : null
      if (fixed) {
        items = fixed
          .filter(([v]) => v.startsWith(value))
          .map(([v, d]) => ({
            id: `${key}:${v}`,
            label: `${key}:${v}`,
            detail: d,
            insert: `${neg}${key}:${v} `,
            pick: true,
          }))
      } else if ((key === "before" || key === "after") && value.length < 10) {
        items = [
          {
            id: `${key}:date`,
            label: `${key}:YYYY-MM-DD`,
            detail: t`a day as YYYY-MM-DD, in your time zone`,
            insert: "",
            pick: false,
          },
        ]
      }
    }
  }
  const open = focused && !dismissed && items.length > 0
  const active = Math.min(index, Math.max(items.length - 1, 0))

  const complete = (s: Suggestion) => {
    if (!s.pick) return
    const next = query.slice(0, start) + s.insert + query.slice(caret)
    const at = start + s.insert.length
    setQuery(next)
    setCaret(at)
    setIndex(0)
    requestAnimationFrame(() => input.current?.setSelectionRange(at, at))
  }

  return {
    open,
    items,
    active,
    listId,
    optionId: (i: number) => `${listId}-${i}`,
    complete,
    setActive: setIndex,
    inputProps: {
      role: "combobox" as const,
      "aria-autocomplete": "list" as const,
      "aria-expanded": open,
      "aria-controls": open ? listId : undefined,
      "aria-activedescendant": open ? `${listId}-${active}` : undefined,
      autoComplete: "off",
      spellCheck: false,
      onFocus: () => setFocused(true),
      onBlur: () => setFocused(false),
      onSelect: (e: React.SyntheticEvent<HTMLInputElement>) => setCaret(e.currentTarget.selectionStart ?? 0),
    },
    typed: (e: React.ChangeEvent<HTMLInputElement>) => {
      setCaret(e.target.selectionStart ?? e.target.value.length)
      setDismissed(false)
      setIndex(0)
    },
    onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (!open) return false
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault()
        const n = items.length
        setIndex((active + (e.key === "ArrowDown" ? 1 : n - 1)) % n)
        return true
      }
      if ((e.key === "Tab" && !e.shiftKey) || e.key === "Enter") {
        const s = items[active]
        if (!s?.pick) return false
        e.preventDefault()
        complete(s)
        return true
      }
      if (e.key === "Escape") {
        e.preventDefault()
        e.stopPropagation()
        setDismissed(true)
        return true
      }
      return false
    },
  }
}

export function OperatorList({ s }: { s: ReturnType<typeof useOperatorSuggest> }) {
  if (!s.open) return null
  return (
    <ul
      id={s.listId}
      role="listbox"
      className="absolute inset-x-3 top-full z-30 mt-0.5 overflow-hidden rounded-xl border bg-popover p-1.5 text-popover-foreground shadow-menu"
      data-testid="operator-suggestions"
    >
      {s.items.map((it, i) => (
        <li
          key={it.id}
          id={s.optionId(i)}
          role="option"
          aria-selected={i === s.active}
          aria-disabled={!it.pick || undefined}
          onMouseDown={(e) => e.preventDefault()}
          onMouseEnter={() => s.setActive(i)}
          onClick={() => s.complete(it)}
          className={cn(
            "flex min-w-0 items-baseline gap-2 rounded-lg px-2.5 py-1.5 text-body",
            it.pick && "cursor-pointer",
            i === s.active && "bg-muted"
          )}
        >
          <span className="shrink-0 font-mono text-caption font-medium">{it.label}</span>
          <span className="min-w-0 truncate text-small text-muted-foreground">{it.detail}</span>
        </li>
      ))}
    </ul>
  )
}

export function OperatorHelp() {
  const { t } = useLingui()
  const [open, setOpen] = useState(false)
  return (
    <>
      <InputGroupButton
        size="icon-xs"
        onClick={() => setOpen(true)}
        aria-label={t`Search operators`}
        title={t`Search operators`}
        data-testid="operator-help"
      >
        <CircleHelpIcon />
      </InputGroupButton>
      {open && (
        <Suspense fallback={null}>
          <OperatorSheet onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  )
}
