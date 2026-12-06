import { useId, useState } from "react"

export type TriggerItem = { id: string; label: string; hint?: string; keywords?: string }
export type Trigger = { char: string; items: TriggerItem[] }

function typedAt(value: string, caret: number, triggers: Trigger[]) {
  const found = /(?:^|\s)(\S)(\S*)$/.exec(value.slice(0, caret))
  const trigger = triggers.find((x) => x.char === found?.[1])
  return found && trigger ? { trigger, query: found[2], start: caret - found[2].length - 1 } : undefined
}

export function useTriggerMenu({
  value,
  triggers,
  fold,
  onPick,
}: {
  value: string
  triggers: Trigger[]
  fold: (text: string) => string
  onPick: (item: TriggerItem, start: number, end: number) => void
}) {
  const id = useId()
  const [caret, setCaret] = useState(-1)
  const [dismissed, setDismissed] = useState(-1)
  const [marked, setMarked] = useState("")
  const typed = caret < 0 ? undefined : typedAt(value, caret, triggers)
  const items =
    typed && typed.start !== dismissed
      ? typed.trigger.items.filter((x) => fold(`${x.label} ${x.keywords ?? ""}`).includes(fold(typed.query)))
      : []
  const active = items.find((x) => x.id === marked) ?? items[0]
  const open = items.length > 0
  const optionId = (item: TriggerItem) => `${id}-${item.id}`
  const pick = (item: TriggerItem) => {
    if (!typed) return
    setCaret(-1)
    onPick(item, typed.start, caret)
  }
  return {
    id,
    open,
    items,
    active,
    optionId,
    pick,
    mark: setMarked,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (!open || !active || e.nativeEvent.isComposing || e.metaKey || e.ctrlKey || e.altKey) return false
      const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0
      if (step) {
        const next = items[(items.indexOf(active) + step + items.length) % items.length]
        setMarked(next.id)
        document.getElementById(optionId(next))?.scrollIntoView({ block: "nearest" })
      } else if (e.key === "Escape") setDismissed(typed?.start ?? -1)
      else if ((e.key === "Enter" && !e.shiftKey) || e.key === "Tab") pick(active)
      else return false
      e.preventDefault()
      return true
    },
    input: {
      "aria-autocomplete": "list" as const,
      "aria-controls": open ? id : undefined,
      "aria-activedescendant": open && active ? optionId(active) : undefined,
      onSelect: (e: React.SyntheticEvent<HTMLTextAreaElement>) => {
        const { selectionStart, selectionEnd } = e.currentTarget
        setCaret(selectionStart === selectionEnd ? selectionStart : -1)
        if (selectionStart <= dismissed) setDismissed(-1)
      },
    },
    close: () => setCaret(-1),
  }
}

export type TriggerMenuState = ReturnType<typeof useTriggerMenu>
