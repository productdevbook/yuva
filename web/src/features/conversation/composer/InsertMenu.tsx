import { Trans, useLingui } from "@lingui/react/macro"
import { ChevronLeftIcon, LifeBuoyIcon } from "lucide-react"

import { keyLabel, SHORTCUTS } from "@/components/common/shortcuts"
import { Button } from "@/components/ui/button"
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command"
import { ArticlePicker, type HelpPick } from "@/features/conversation/composer/ArticlePicker"
import { useReplyChoices, type ReplyChoice } from "@/features/conversation/composer/choices"
import type { HelpCenter } from "@/lib/api"

export type InsertView = "list" | "article"

function Choice({ r, onPick }: { r: ReplyChoice; onPick: (r: ReplyChoice) => void }) {
  return (
    <CommandItem
      value={`${r.title} ${r.shortcut} ${r.kind}:${r.id}`}
      onSelect={() => onPick(r)}
      className="block rounded-lg px-2.5 py-2 data-selected:bg-muted"
    >
      <span className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate">{r.title}</span>
        {r.shortcut && <span className="shrink-0 text-caption text-faint">/{r.shortcut}</span>}
      </span>
      <small className="block truncate text-caption text-faint">{r.body ?? <Trans>Actions only</Trans>}</small>
    </CommandItem>
  )
}

export function InsertMenu({
  view,
  onView,
  center,
  articles,
  onArticle,
  onPick,
}: {
  view: InsertView
  onView: (view: InsertView) => void
  center?: HelpCenter
  articles: HelpPick[]
  onArticle: (a: HelpPick) => void
  onPick: (r: ReplyChoice) => void
}) {
  const { t } = useLingui()
  const choices = useReplyChoices()
  if (view === "article" && center)
    return (
      <>
        <Button
          variant="ghost"
          size="sm"
          className="m-1.5 mb-0 self-start text-small"
          onClick={() => onView("list")}
          data-testid="article-back"
        >
          <ChevronLeftIcon className="rtl:rotate-180" />
          <Trans>Back</Trans>
        </Button>
        <ArticlePicker center={center} chosen={articles} onPick={onArticle} />
      </>
    )
  const canned = choices.filter((r) => r.kind === "canned")
  const macros = choices.filter((r) => r.kind === "macro")
  return (
    <Command className="bg-transparent p-1.5" label={t`Canned reply, macro or help article`}>
      <CommandList className="max-h-80">
        <CommandEmpty className="px-3 py-6 text-faint">
          <Trans>No canned replies yet. Add them in settings.</Trans>
        </CommandEmpty>
        {canned.length > 0 && (
          <CommandGroup heading={t`Canned replies`}>
            {canned.map((r) => (
              <Choice key={r.id} r={r} onPick={onPick} />
            ))}
          </CommandGroup>
        )}
        {macros.length > 0 && (
          <CommandGroup heading={t`Macros`}>
            {macros.map((r) => (
              <Choice key={r.id} r={r} onPick={onPick} />
            ))}
          </CommandGroup>
        )}
        {center && (
          <>
            <CommandSeparator className="my-1" />
            <CommandItem
              value="help-article"
              onSelect={() => onView("article")}
              className="flex items-center gap-2 rounded-lg px-2.5 py-2 data-selected:bg-muted"
              data-testid="article-button"
            >
              <LifeBuoyIcon className="size-4 text-muted-foreground" />
              <span className="flex-1">{t`Help article`}…</span>
              <span className="text-caption text-faint">{keyLabel(SHORTCUTS.article).join("")}</span>
            </CommandItem>
          </>
        )}
      </CommandList>
    </Command>
  )
}
