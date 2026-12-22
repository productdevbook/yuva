import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { Badge } from "@/components/ui/badge"
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "@/components/ui/command"
import { useReplyChoices, type ReplyChoice } from "@/features/conversation/composer/choices"
import type { HelpPick } from "@/features/conversation/composer/fields"
import { useHelpCenter, useHelpOptions, type HelpOption } from "@/features/help/queries"
import { useDebounced } from "@/hooks/use-debounced"
import { foldText } from "@/lib/highlight"

export function InsertMenu({
  inboxId,
  articlesOnly,
  articles,
  onArticle,
  onRead,
  onPick,
}: {
  inboxId: string
  articlesOnly: boolean
  articles?: HelpPick[]
  onArticle: (a: HelpPick) => void
  onRead: (a: HelpOption) => void
  onPick: (r: ReplyChoice) => void
}) {
  const { t } = useLingui()
  const choices = useReplyChoices(inboxId)
  const center = useHelpCenter(inboxId)
  const [text, setText] = useState("")
  const query = useDebounced(text.trim(), 250)
  const help = useHelpOptions(articles ? center : undefined, query).data ?? []
  const q = foldText(text.trim())
  const matching = (kind: ReplyChoice["kind"]) =>
    articlesOnly
      ? []
      : choices.filter((r) => r.kind === kind && foldText(`${r.title} ${r.shortcut} ${r.body ?? ""}`).includes(q))
  const groups = [
    { title: t`Canned replies`, items: matching("canned") },
    { title: t`Macros`, items: matching("macro") },
  ]
  const full = (articles?.length ?? 0) >= 3
  const shown = articles ? help.filter((a) => a.internal || (!full && !articles.some((x) => x.id === a.id))) : []
  return (
    <Command shouldFilter={false} loop>
      <CommandInput
        value={text}
        onValueChange={setText}
        placeholder={articlesOnly ? t`Search help articles…` : t`Search`}
        aria-label={t`Canned reply, macro or help article`}
      />
      <CommandList>
        <CommandEmpty>
          {full ? (
            <Trans>A message takes at most 3 articles.</Trans>
          ) : text ? (
            <Trans>Nothing found</Trans>
          ) : (
            <Trans>No canned replies yet. Add them in settings.</Trans>
          )}
        </CommandEmpty>
        {groups.map(
          (g) =>
            g.items.length > 0 && (
              <CommandGroup key={g.title} heading={g.title}>
                {g.items.map((r) => (
                  <CommandItem key={r.id} value={`${r.kind}:${r.id}`} onSelect={() => onPick(r)}>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate">{r.title}</span>
                      <span className="truncate text-muted-foreground">{r.body ?? <Trans>Actions only</Trans>}</span>
                    </span>
                    {r.shortcut && <CommandShortcut>/{r.shortcut}</CommandShortcut>}
                  </CommandItem>
                ))}
              </CommandGroup>
            )
        )}
        {shown.length > 0 && (
          <CommandGroup heading={t`Help articles`}>
            {shown.map((a) => (
              <CommandItem
                key={a.id}
                value={`article:${a.id}`}
                onSelect={() => (a.internal ? onRead(a) : onArticle({ id: a.id, title: a.title }))}
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate">{a.title}</span>
                  {a.excerpt && <span className="truncate text-muted-foreground">{a.excerpt}</span>}
                </span>
                {a.internal && (
                  <Badge variant="secondary">
                    <Trans>Internal</Trans>
                  </Badge>
                )}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
      </CommandList>
    </Command>
  )
}
