import { useLingui } from "@lingui/react/macro"
import { ChevronDownIcon, ChevronUpIcon, XIcon } from "lucide-react"

import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group"
import type { Find } from "@/features/conversation/useFind"

export function FindBar({ find }: { find: Find }) {
  const { t } = useLingui()
  const { index } = find
  const at = index + 1
  const buttons = [
    { label: t`Older match`, icon: <ChevronUpIcon />, run: () => find.step(-1), off: find.count < 2 },
    { label: t`Newer match`, icon: <ChevronDownIcon />, run: () => find.step(1), off: find.count < 2 },
    { label: t`Close the search`, icon: <XIcon />, run: find.close },
  ]
  return (
    <div role="search" className="shrink-0 px-3 pt-3">
      <InputGroup>
        <InputGroupInput
          name="find"
          data-testid="find-input"
          autoFocus
          value={find.query}
          onChange={(e) => find.change(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") find.step(e.shiftKey ? 1 : -1)
            else if (e.key === "Escape") find.close()
            else return
            e.preventDefault()
          }}
          placeholder={t`Search in the loaded messages`}
          aria-label={t`Search in this conversation`}
        />
        <InputGroupAddon align="inline-end">
          <span aria-live="polite">
            {find.searching ? (find.count ? t`${at} of ${find.count}` : t`No matches`) : ""}
          </span>
          {buttons.map((b) => (
            <InputGroupButton
              key={b.label}
              size="icon-xs"
              aria-label={b.label}
              title={b.label}
              disabled={b.off}
              onClick={b.run}
            >
              {b.icon}
            </InputGroupButton>
          ))}
        </InputGroupAddon>
      </InputGroup>
    </div>
  )
}
