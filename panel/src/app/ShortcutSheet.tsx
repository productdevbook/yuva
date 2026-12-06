import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { usePlaces, useWorkspacePages } from "@/app/places"
import { SheetPage } from "@/components/SheetPage"
import { Item, ItemActions, ItemContent, ItemGroup } from "@/components/ui/item"
import { Kbd, KbdGroup } from "@/components/ui/kbd"
import { currentActions } from "@/lib/pageActions"
import { alt, keyLabel, mod, SHORTCUTS } from "@/lib/shortcuts"

type Row = { keys: string[]; label: string }

export function ShortcutSheet({ onClose }: { onClose: () => void }) {
  const { t } = useLingui()
  const places = usePlaces()
  const others = useWorkspacePages()
  const [open] = useState(currentActions)
  const k = keyLabel
  const groups: { title: string; rows: Row[] }[] = [
    ...open.map((g) => ({
      title: g.title,
      rows: g.actions.flatMap((a) => (a.keys ? [{ keys: k(a.keys), label: a.label }] : [])),
    })),
    {
      title: t`Answering`,
      rows: [
        { keys: ["↵"], label: t`Send or add the note, in a chat or app conversation (⇧↵ for a new line)` },
        { keys: [mod, "↵"], label: t`Send and close` },
        { keys: ["⇧", mod, "↵"], label: t`Send only` },
        { keys: [alt, "↵"], label: t`Send later, in an e-mail reply` },
        { keys: ["Tab"], label: t`Use the suggested reply` },
        { keys: ["/"], label: t`Canned replies and macros, in the reply box` },
        { keys: ["@"], label: t`Mention a teammate, in a note` },
        { keys: ["Esc"], label: t`Leave the reply box` },
        { keys: [SHORTCUTS.more], label: t`More actions` },
      ],
    },
    {
      title: t`Conversation list`,
      rows: [
        { keys: [k(SHORTCUTS.next)[0], k(SHORTCUTS.previous)[0]], label: t`Move through the list` },
        { keys: ["↵"], label: t`Open the conversation` },
        { keys: [SHORTCUTS.search], label: t`Search conversations, in the inbox` },
        { keys: k(SHORTCUTS.select), label: t`Select the conversation under the cursor` },
        { keys: ["Esc"], label: t`Clear the selection` },
        { keys: k(SHORTCUTS.linkSelected), label: t`Link the selected conversations to an incident` },
      ],
    },
    {
      title: t`Go to`,
      rows: [
        { keys: [mod, "K"], label: t`Search people, actions or settings` },
        { keys: ["/"], label: t`Search people, actions or settings, outside the inbox` },
        { keys: [mod, "B"], label: t`Show or hide the sidebar` },
        { keys: [mod, ","], label: t`Settings` },
        ...[...places.flatMap((p) => p.pages), ...others].flatMap((p) =>
          p.keys ? [{ keys: k(p.keys), label: p.label }] : []
        ),
        { keys: k(SHORTCUTS.mail), label: t`Team mail` },
        { keys: k(SHORTCUTS.feedback), label: t`Feedback` },
        { keys: k(SHORTCUTS.mentions), label: t`Mentions` },
        { keys: k(SHORTCUTS.assistants), label: t`Suggested replies` },
      ],
    },
  ]
  return (
    <SheetPage title={<Trans>Keyboard shortcuts</Trans>} onClose={onClose}>
      {groups.map(
        (g) =>
          g.rows.length > 0 && (
            <section key={g.title} className="flex flex-col gap-1">
              <h3 className="font-medium">{g.title}</h3>
              <ItemGroup className="gap-0!">
                {g.rows.map((r) => (
                  <Item key={r.label} size="xs" role="listitem" className="px-0">
                    <ItemContent>{r.label}</ItemContent>
                    <ItemActions>
                      <KbdGroup>
                        {r.keys.map((key) => (
                          <Kbd key={key}>{key}</Kbd>
                        ))}
                      </KbdGroup>
                    </ItemActions>
                  </Item>
                ))}
              </ItemGroup>
            </section>
          )
      )}
    </SheetPage>
  )
}
