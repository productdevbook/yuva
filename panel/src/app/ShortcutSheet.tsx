import { Trans, useLingui } from "@lingui/react/macro"
import { SearchIcon, XIcon } from "lucide-react"
import { useState } from "react"

import { usePlaces, useWorkspacePages } from "@/app/places"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Kbd, KbdGroup } from "@/components/ui/kbd"
import { Switch } from "@/components/ui/switch"
import { Sheet, SheetClose, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { useOpener } from "@/hooks/use-opener"
import { foldText } from "@/lib/highlight"
import { currentActions } from "@/lib/pageActions"
import { setSingleKeys, useSingleKeys } from "@/lib/singleKeys"
import { alt, keyLabel, mod, SHORTCUTS } from "@/lib/shortcuts"

type Row = { keys: string[]; label: string; hint?: string; or?: boolean }
type Group = { title: string; text?: string; here?: boolean; rows: Row[] }

function useGroups(): Group[] {
  const { t } = useLingui()
  const places = usePlaces()
  const others = useWorkspacePages()
  const [open] = useState(currentActions)
  const k = keyLabel
  return [
    ...open.map((g) => ({
      title: g.title,
      here: true,
      rows: g.actions.flatMap((a) => (a.keys ? [{ keys: k(a.keys), label: a.label }] : [])),
    })),
    {
      title: t`Conversation list`,
      rows: [
        { keys: [k(SHORTCUTS.next)[0], k(SHORTCUTS.previous)[0]], label: t`Move through the list`, or: true },
        { keys: ["↵"], label: t`Open the conversation` },
        { keys: [SHORTCUTS.search], label: t`Search conversations`, hint: t`In the inbox` },
        { keys: k(SHORTCUTS.select), label: t`Select the conversation under the cursor` },
        { keys: ["Esc"], label: t`Clear the selection` },
        { keys: k(SHORTCUTS.linkSelected), label: t`Link the selected conversations to an incident` },
        { keys: k(SHORTCUTS.merge), label: t`Merge the selected conversations` },
        { keys: k(SHORTCUTS.saveView), label: t`Save as a view` },
        { keys: k(SHORTCUTS.newMail), label: t`New e-mail` },
      ],
    },
    {
      title: t`Answering`,
      rows: [
        { keys: ["↵"], label: t`Send or add the note`, hint: t`In a chat or app conversation; ⇧↵ for a new line` },
        { keys: [mod, "↵"], label: t`Send and close` },
        { keys: ["⇧", mod, "↵"], label: t`Send only` },
        { keys: [alt, "↵"], label: t`Send later`, hint: t`In an e-mail reply` },
        { keys: ["Tab"], label: t`Use the suggested reply` },
        { keys: ["/"], label: t`Canned replies and macros`, hint: t`In the reply box` },
        { keys: ["@"], label: t`Mention a teammate, in a note` },
        { keys: [mod, "B"], label: t`Bold`, hint: t`In the text of an e-mail` },
        { keys: [mod, "I"], label: t`Italic`, hint: t`In the text of an e-mail` },
        { keys: [alt, "K"], label: t`Link`, hint: t`In the text of an e-mail` },
        { keys: [mod, "⇧", "8"], label: t`Bulleted list`, hint: t`In the text of an e-mail` },
        { keys: [mod, "⇧", "9"], label: t`Quote`, hint: t`In the text of an e-mail` },
        { keys: k(SHORTCUTS.attach), label: t`Attach a file` },
        { keys: ["Esc"], label: t`Leave the reply box` },
        { keys: [SHORTCUTS.more], label: t`More actions` },
      ],
    },
    {
      title: t`Go to`,
      text: t`Two-letter keys are pressed one after the other: first G, then the letter.`,
      rows: [
        { keys: [mod, "K"], label: t`Search people, actions or settings` },
        { keys: [mod, "B"], label: t`Show or hide the sidebar` },
        { keys: [mod, ","], label: t`Settings` },
        ...[...places.flatMap((p) => p.pages), ...others].flatMap((p) =>
          p.keys ? [{ keys: k(p.keys), label: p.label }] : []
        ),
        { keys: k(SHORTCUTS.mail), label: t`Team mail` },
        { keys: k(SHORTCUTS.feedback), label: t`Feedback` },
        { keys: k(SHORTCUTS.mentions), label: t`Mentions` },
        { keys: k(SHORTCUTS.assistants), label: t`Suggested replies` },
        { keys: ["?"], label: t`Keyboard shortcuts` },
      ],
    },
  ]
}

function Keys({ row }: { row: Row }) {
  const { t } = useLingui()
  if (row.or)
    return (
      <span className="flex items-center gap-1 text-xs text-muted-foreground">
        {row.keys.map((key, n) => (
          <span key={key} className="flex items-center gap-1">
            {n > 0 && t`or`}
            <Kbd>{key}</Kbd>
          </span>
        ))}
      </span>
    )
  return (
    <KbdGroup>
      {row.keys.map((key) => (
        <Kbd key={key}>{key}</Kbd>
      ))}
    </KbdGroup>
  )
}

export function ShortcutSheet({ onClose }: { onClose: () => void }) {
  const { t } = useLingui()
  const opener = useOpener()
  const [text, setText] = useState("")
  const single = useSingleKeys()
  const words = foldText(text.trim()).split(/\s+/).filter(Boolean)
  const groups = useGroups()
    .map((g) => ({
      ...g,
      rows: g.rows.filter((r) => {
        const hay = foldText(`${r.label} ${r.hint ?? ""} ${g.title}`)
        return words.every((w) => hay.includes(w))
      }),
    }))
    .filter((g) => g.rows.length > 0)
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        {...opener}
        showCloseButton={false}
        className="w-full! gap-0 p-0 data-[side=right]:sm:max-w-[min(72rem,calc(100vw-4rem))]"
      >
        <SheetHeader className="flex-row items-center gap-3 border-b px-4 py-3 sm:px-7">
          <SheetTitle className="flex-1 text-xl font-medium">
            <Trans>Keyboard shortcuts</Trans>
          </SheetTitle>
          <label className="flex h-9 w-full max-w-72 items-center gap-2 rounded-md border px-2.5 max-sm:hidden">
            <SearchIcon aria-hidden className="size-4 text-muted-foreground" />
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t`Search shortcuts`}
              aria-label={t`Search shortcuts`}
              className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </label>
          <SheetClose render={<Button variant="ghost" size="icon" className="max-sm:size-10" aria-label={t`Close`} />}>
            <XIcon />
          </SheetClose>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {groups.length === 0 ? (
            <p className="p-7 text-muted-foreground">
              <Trans>No shortcut matches.</Trans>
            </p>
          ) : (
            <div className="gap-0 md:columns-2 md:[column-rule:1px_solid_var(--border)] xl:columns-3">
              {groups.map((g) => (
                <section key={g.title} className="flex break-inside-avoid flex-col px-4 py-5 sm:px-7">
                  <header className="flex items-center gap-2">
                    <h3 className="font-medium">{g.title}</h3>
                    {g.here && (
                      <Badge variant="outline" className="border-primary/30 text-primary">
                        <Trans>This page</Trans>
                      </Badge>
                    )}
                    <span className="ms-auto text-xs text-muted-foreground tabular-nums">{g.rows.length}</span>
                  </header>
                  {g.text && <p className="mt-1 text-xs text-muted-foreground">{g.text}</p>}
                  <ul className="mt-2 flex flex-col">
                    {g.rows.map((r) => (
                      <li key={r.label} className="flex items-center gap-3 border-b py-1.5 last:border-b-0">
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span>{r.label}</span>
                          {r.hint && <span className="text-xs text-muted-foreground">{r.hint}</span>}
                        </span>
                        <Keys row={r} />
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </div>
        <footer className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t px-4 py-3 text-xs text-muted-foreground sm:px-7">
          <label className="flex items-center gap-2 text-sm text-foreground">
            <Switch checked={single} onCheckedChange={setSingleKeys} />
            <Trans>Single-key shortcuts</Trans>
            <span className="text-xs text-muted-foreground">
              {single ? <Trans>On</Trans> : <Trans>Off; Esc, Enter and the arrow keys still work</Trans>}
            </span>
          </label>
          {mod === "Ctrl" ? (
            <Trans>On a Mac, use Command instead of Ctrl</Trans>
          ) : (
            <Trans>On Windows and Linux, use Ctrl instead of Command</Trans>
          )}
        </footer>
      </SheetContent>
    </Sheet>
  )
}
