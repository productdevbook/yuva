import { useLingui } from "@lingui/react/macro"
import { ChevronDownIcon, ChevronUpIcon, XIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { column } from "@/features/conversation/column"
import type { Find } from "@/features/conversation/useFind"
import { cn } from "@/lib/utils"

export function FindBar({ find }: { find: Find }) {
  const { t } = useLingui()
  const { index } = find
  return (
    <div className="shrink-0 border-b border-hairline pe-gutter" role="search" data-testid="find-bar">
      <div className={cn(column, "flex items-center gap-1 py-1")}>
        <input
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
          className="h-8 min-w-0 flex-1 bg-transparent text-body outline-none placeholder:text-muted-foreground"
        />
        <span
          className="shrink-0 px-1.5 text-caption text-muted-foreground tabular-nums"
          aria-live="polite"
          data-testid="find-count"
        >
          {find.searching ? (find.count ? t`${index + 1} of ${find.count}` : t`No matches`) : ""}
        </span>
        <Button
          variant="plain"
          size="icon-bar"
          onClick={() => find.step(-1)}
          disabled={find.count < 2}
          aria-label={t`Older match`}
          title={t`Older match (Enter)`}
        >
          <ChevronUpIcon />
        </Button>
        <Button
          variant="plain"
          size="icon-bar"
          onClick={() => find.step(1)}
          disabled={find.count < 2}
          aria-label={t`Newer match`}
          title={t`Newer match (⇧Enter)`}
        >
          <ChevronDownIcon />
        </Button>
        <Button
          variant="plain"
          size="icon-bar"
          onClick={find.close}
          aria-label={t`Close the search`}
          title={t`Close the search (Esc)`}
        >
          <XIcon />
        </Button>
      </div>
    </div>
  )
}
