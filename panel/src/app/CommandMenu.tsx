import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { useNavigate } from "react-router"

import { scoped, usePlaces, useWorkspacePages } from "@/app/places"
import { Kbd, KbdGroup } from "@/components/ui/kbd"
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import { useContactSearch } from "@/features/contact/queries"
import { useSettingsAreas } from "@/features/settings/pages"
import { useInboxLink } from "@/features/inbox/address"
import { useConversations } from "@/features/inbox/queries"
import { useDebounced } from "@/hooks/use-debounced"
import { foldText } from "@/lib/highlight"
import { currentActions } from "@/lib/pageActions"
import { useProduct, useProducts } from "@/lib/products"
import { keyLabel } from "@/lib/shortcuts"
import { setTheme } from "@/lib/theme"

type Entry = { id: string; label: string; hint?: string; keys?: string; run: () => void; found?: boolean }

export function CommandMenu({ onClose, onKeys }: { onClose: () => void; onKeys: () => void }) {
  const { t } = useLingui()
  const navigate = useNavigate()
  const places = usePlaces()
  const others = useWorkspacePages()
  const areas = useSettingsAreas()
  const products = useProducts() ?? []
  const product = useProduct().id
  const [actions] = useState(currentActions)
  const [text, setText] = useState("")
  const q = useDebounced(text.trim(), 200)
  const conversations = useConversations(q ? { q } : { status: ["open"] })
  const people = useContactSearch(q, q.length >= 2)
  const inboxLink = useInboxLink()
  const go = (to: string) => () => void navigate(to)

  const groups: { title: string; entries: Entry[] }[] = [
    ...actions.map((g) => ({ title: g.title, entries: g.actions as Entry[] })),
    {
      title: q ? t`Conversations` : t`Open conversations`,
      entries: (conversations.data?.pages[0]?.items ?? []).slice(0, 6).map((c) => ({
        id: `c:${c.id}`,
        label: c.contact.name || c.contact.email || t`Unnamed contact`,
        hint: c.subject || c.last_message?.text,
        found: true,
        run: go(`/inbox/${c.id}`),
      })),
    },
    {
      title: t`People`,
      entries: (q.length >= 2 ? (people.data ?? []) : []).slice(0, 6).map((p) => ({
        id: `p:${p.id}`,
        label: p.name || p.emails[0] || t`Unnamed contact`,
        hint: p.name ? p.emails[0] : undefined,
        found: true,
        run: go(`/contacts/${p.id}`),
      })),
    },
    {
      title: t`Go to`,
      entries: [...places.flatMap((p) => p.pages), ...others].map((p) => ({
        id: p.to,
        label: p.label,
        keys: p.keys,
        run: go(scoped(p.to, product)),
      })),
    },
    {
      title: t`Settings`,
      entries: areas.flatMap((a) =>
        a.parts.map((p) => ({ id: `s:${p.key}`, label: p.label, hint: a.label, run: go(p.to) }))
      ),
    },
    {
      title: t`Products`,
      entries:
        products.length > 1
          ? [
              { id: "product:", label: t`All products`, run: go(inboxLink({ product: undefined })) },
              ...products.map((p) => ({ id: p.id, label: p.inbox.name, run: go(`/products/${p.id}`) })),
            ]
          : [],
    },
    {
      title: t`Appearance`,
      entries: [
        { id: "light", label: t`Light appearance`, run: () => setTheme("light") },
        { id: "dark", label: t`Dark appearance`, run: () => setTheme("dark") },
        { id: "system", label: t`Follow the system appearance`, run: () => setTheme("system") },
        { id: "keys", label: t`Keyboard shortcuts`, keys: "?", run: onKeys },
      ],
    },
  ]
  const words = foldText(text.trim()).split(/\s+/)
  const matches = (e: Entry, title: string) => {
    const haystack = foldText(`${e.label} ${title}`)
    return e.found || words.every((w) => haystack.includes(w))
  }
  return (
    <CommandDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t`Everything`}
      description={t`Search people, actions or settings`}
    >
      <Command shouldFilter={false} loop>
        <CommandInput value={text} onValueChange={setText} placeholder={t`Search people, actions or settings`} />
        <CommandList>
          <CommandEmpty>
            {conversations.isFetching ? <Trans>Searching…</Trans> : <Trans>Nothing found</Trans>}
          </CommandEmpty>
          {groups.map(({ title, entries }) => {
            const shown = entries.filter((e) => matches(e, title))
            return (
              shown.length > 0 && (
                <CommandGroup key={title} heading={title}>
                  {shown.map((e) => (
                    <CommandItem
                      key={e.id}
                      value={`${title}:${e.id}`}
                      onSelect={() => {
                        onClose()
                        e.run()
                      }}
                    >
                      <span className="shrink-0 truncate">{e.label}</span>
                      {e.hint && <span className="min-w-0 flex-1 truncate text-muted-foreground">{e.hint}</span>}
                      {e.keys && (
                        <KbdGroup className="ms-auto">
                          {keyLabel(e.keys).map((k) => (
                            <Kbd key={k}>{k}</Kbd>
                          ))}
                        </KbdGroup>
                      )}
                    </CommandItem>
                  ))}
                </CommandGroup>
              )
            )
          })}
        </CommandList>
      </Command>
    </CommandDialog>
  )
}
