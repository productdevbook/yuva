import { Trans, useLingui } from "@lingui/react/macro"
import { useQueries } from "@tanstack/react-query"
import { Command as Cmd } from "cmdk"
import { CheckIcon, MessageSquareIcon, SearchIcon } from "lucide-react"
import { Suspense, useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { scoped, usePlaces, useWorkspacePages } from "@/app/places"
import { PersonAvatar } from "@/components/PersonAvatar"
import { Command, CommandDialog, CommandEmpty, CommandGroup, CommandItem, CommandList } from "@/components/ui/command"
import { Kbd, KbdGroup } from "@/components/ui/kbd"
import { useContactSearch } from "@/features/contact/queries"
import { useInboxLink } from "@/features/inbox/address"
import { awaitsNumber, searchedNumber, useNumberLookup } from "@/features/inbox/number"
import { useConversations } from "@/features/inbox/queries"
import { useSettingsAreas } from "@/features/settings/pages"
import { useDebounced } from "@/hooks/use-debounced"
import { useIsMobile } from "@/hooks/use-mobile"
import { api, isGone, unwrap, type ConversationListItem } from "@/lib/api"
import { useErrorText } from "@/lib/errors"
import { formatRelative } from "@/lib/format"
import { foldText } from "@/lib/highlight"
import { lazy } from "@/lib/lazy"
import { currentActions } from "@/lib/pageActions"
import { keys } from "@/lib/keys"
import { productOf, useProduct, useProducts } from "@/lib/products"
import { forgetConversation, recentConversations } from "@/lib/recent"
import { useSession } from "@/lib/session"
import { keyLabel } from "@/lib/shortcuts"
import { setTheme } from "@/lib/theme"
import { cn } from "@/lib/utils"

const CommandPreview = lazy(() => import("@/app/CommandPreview").then((m) => ({ default: m.CommandPreview })))

type Scope = "all" | "conversations" | "people" | "settings" | "actions"
type Entry = {
  id: string
  label: string
  hint?: string
  keys?: string
  run: () => void
  found?: boolean
  person?: boolean
  recent?: boolean
  checked?: boolean
  conversation?: ConversationListItem
}
type Group = { title: string; scope: Exclude<Scope, "all">; entries: Entry[] }

const SCOPES: Scope[] = ["all", "conversations", "people", "settings", "actions"]

function Marked({ text, word }: { text: string; word: string }) {
  const at = word ? text.toLocaleLowerCase().indexOf(word.toLocaleLowerCase()) : -1
  if (at < 0) return text
  return (
    <>
      {text.slice(0, at)}
      <mark className="bg-transparent text-primary">{text.slice(at, at + word.length)}</mark>
      {text.slice(at + word.length)}
    </>
  )
}

function useRecent() {
  const { workspaceId: ws } = useSession()
  const [opened] = useState(() => recentConversations(ws).slice(0, 5))
  const found = useQueries({
    queries: opened.map(({ id }) => ({
      queryKey: keys.conversation(ws, id),
      queryFn: () =>
        unwrap(api.GET("/v1/conversations/{conversationId}", { params: { path: { conversationId: id } } })),
      retry: false,
    })),
  })
  opened.forEach(({ id }, i) => {
    if (isGone(found[i]?.error)) forgetConversation(ws, id)
  })
  return opened.flatMap(({ at }, i) => {
    const c = found[i]?.data
    return c && !c.trashed_at ? [{ c, at }] : []
  })
}

function useGroups(q: string, onKeys: () => void): Group[] {
  const { t, i18n } = useLingui()
  const { navigate } = useRouter()
  const places = usePlaces()
  const others = useWorkspacePages()
  const areas = useSettingsAreas()
  const products = useProducts() ?? []
  const product = useProduct().id
  const [actions] = useState(currentActions)
  const conversations = useConversations(q ? { q } : { status: ["open"] })
  const findsPeople = q.length >= 2 && !searchedNumber(q)
  const people = useContactSearch(q, findsPeople)
  const inboxLink = useInboxLink()
  const recent = useRecent()
  const go = (to: string) => () => void navigate(to)
  return [
    {
      title: t`Recently opened`,
      scope: "conversations",
      entries: recent.map(({ c, at }) => {
        const where = productOf(products, c.inbox_id)?.inbox.name
        const when = formatRelative(new Date(at).toISOString(), i18n.locale)
        const opened = t`you opened it ${when}`
        return {
          id: `r:${c.id}`,
          label: c.subject || t`Untitled conversation`,
          hint: where ? `${where} · ${opened}` : opened,
          recent: true,
          run: go(`/inbox/${c.id}`),
        }
      }),
    },
    ...actions.map((g) => ({ title: g.title, scope: "actions" as const, entries: g.actions as Entry[] })),
    {
      title: q ? t`Conversations` : t`Open conversations`,
      scope: "conversations",
      entries: (conversations.data?.pages[0]?.items ?? []).slice(0, 6).map((c) => ({
        id: `c:${c.id}`,
        label: c.subject || c.last_message?.text || c.contact.name || t`Unnamed contact`,
        hint: `#${c.number} · ${c.contact.name || c.contact.email || t`Unnamed contact`}`,
        found: true,
        conversation: c,
        run: go(`/inbox/${c.id}`),
      })),
    },
    {
      title: t`People`,
      scope: "people",
      entries: (findsPeople ? (people.data ?? []) : []).slice(0, 6).map((p) => ({
        id: `p:${p.id}`,
        label: p.name || p.emails[0] || t`Unnamed contact`,
        hint: p.name ? p.emails[0] : undefined,
        found: true,
        person: true,
        run: go(`/contacts/${p.id}`),
      })),
    },
    {
      title: t`Go to`,
      scope: "settings",
      entries: [...places.flatMap((p) => p.pages), ...others].map((p) => ({
        id: p.to,
        label: p.label,
        keys: p.keys,
        run: go(scoped(p.to, product)),
      })),
    },
    {
      title: t`Settings`,
      scope: "settings",
      entries: areas.flatMap((a) =>
        a.parts.map((p) => ({ id: `s:${p.key}`, label: p.label, hint: a.label, run: go(p.to) }))
      ),
    },
    {
      title: t`Products`,
      scope: "settings",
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
      scope: "actions",
      entries: [
        { id: "light", label: t`Light appearance`, run: () => setTheme("light") },
        { id: "dark", label: t`Dark appearance`, run: () => setTheme("dark") },
        { id: "system", label: t`Follow the system appearance`, run: () => setTheme("system") },
        { id: "keys", label: t`Keyboard shortcuts`, keys: "?", run: onKeys },
      ],
    },
  ]
}

function NoNumber({ text, q }: { text: string; q: string }) {
  const errorText = useErrorText()
  const { number, lookup } = useNumberLookup(q)
  if (awaitsNumber(text, q) || lookup.isFetching) return <Trans>Searching…</Trans>
  if (lookup.error) return errorText(lookup.error)
  return <Trans>No conversation #{number}</Trans>
}

export function CommandMenu({ onClose, onKeys }: { onClose: () => void; onKeys: () => void }) {
  const { t, i18n } = useLingui()
  const phone = useIsMobile()
  const [text, setText] = useState("")
  const [scope, setScope] = useState<Scope>("all")
  const [active, setActive] = useState("")
  const q = useDebounced(text.trim(), 200)
  const groups = useGroups(q, onKeys)
  const words = foldText(text.trim()).split(/\s+/)
  const matches = (e: Entry, title: string) =>
    searchedNumber(text)
      ? !!e.found && !awaitsNumber(text, q)
      : e.found || words.every((w) => foldText(`${e.label} ${title}`).includes(w))
  const found = groups.map((g) => ({ ...g, entries: g.entries.filter((e) => matches(e, g.title)) }))
  const count = (s: Scope) =>
    found.filter((g) => s === "all" || g.scope === s).reduce((n, g) => n + g.entries.length, 0)
  const shown = found.filter((g) => g.entries.length > 0 && (scope === "all" || g.scope === scope))
  const preview = shown
    .flatMap((g) => g.entries.map((e) => [`${g.title}:${e.id}`, e] as const))
    .find(([v]) => v === active)?.[1]?.conversation
  const labels: Record<Scope, string> = {
    all: t`All`,
    conversations: t`Conversations`,
    people: t`People`,
    settings: t`Settings`,
    actions: t`Actions`,
  }
  const number = new Intl.NumberFormat(i18n.locale)
  const word = text.trim().split(/\s+/)[0] ?? ""
  return (
    <CommandDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t`Everything`}
      description={t`Search people, actions or settings`}
      className="top-[8vh] sm:max-w-[min(56rem,calc(100%-2rem))]"
    >
      <Command shouldFilter={false} loop value={active} onValueChange={setActive}>
        <div className="flex items-center gap-3 border-b px-4">
          <SearchIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          <Cmd.Input
            value={text}
            onValueChange={setText}
            placeholder={t`Search people, actions or settings`}
            className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
            onKeyDown={(e) => {
              if (e.key !== "Tab") return
              e.preventDefault()
              const step = e.shiftKey ? -1 : 1
              setScope((s) => SCOPES[(SCOPES.indexOf(s) + step + SCOPES.length) % SCOPES.length])
            }}
          />
          <Kbd className="max-sm:hidden">Esc</Kbd>
        </div>
        <div
          role="tablist"
          aria-label={t`Scope`}
          className="flex items-center gap-1 overflow-x-auto border-b px-3 py-2"
        >
          {SCOPES.map((s) => (
            <button
              key={s}
              type="button"
              role="tab"
              aria-selected={scope === s}
              onClick={() => setScope(s)}
              className={cn(
                "flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-sm text-muted-foreground hover:bg-muted max-sm:h-10",
                scope === s && "bg-background font-medium text-foreground shadow-sm ring-1 ring-border"
              )}
            >
              {labels[s]}
              <span className="rounded-full bg-muted px-1.5 text-xs tabular-nums">{number.format(count(s))}</span>
            </button>
          ))}
          <span className="ms-auto flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground max-md:hidden">
            <Kbd>Tab</Kbd>
            <Trans>changes the scope</Trans>
          </span>
        </div>
        <div className="grid md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <CommandList className="max-h-[min(60vh,32rem)] p-1">
            <CommandEmpty>
              {searchedNumber(text) && (scope === "all" || scope === "conversations") ? (
                <NoNumber text={text.trim()} q={q} />
              ) : (
                <Trans>Nothing found</Trans>
              )}
            </CommandEmpty>
            {shown.map(({ title, entries }) => (
              <CommandGroup key={title} heading={title}>
                {entries.map((e) => (
                  <CommandItem
                    key={e.id}
                    value={`${title}:${e.id}`}
                    className="gap-3 py-2 max-sm:min-h-10"
                    onSelect={() => {
                      onClose()
                      e.run()
                    }}
                  >
                    {(e.conversation || e.recent) && <MessageSquareIcon className="text-muted-foreground" />}
                    {e.person && <PersonAvatar name={e.label} size="sm" />}
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate" dir="auto">
                        <Marked text={e.label} word={word} />
                      </span>
                      {e.hint && (
                        <span className="truncate text-xs text-muted-foreground">
                          <Marked text={e.hint} word={word} />
                        </span>
                      )}
                    </span>
                    {e.checked && <CheckIcon aria-hidden className="text-muted-foreground" />}
                    {e.keys && (
                      <KbdGroup>
                        {keyLabel(e.keys).map((k) => (
                          <Kbd key={k}>{k}</Kbd>
                        ))}
                      </KbdGroup>
                    )}
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
          </CommandList>
          {!phone && (
            <div className="max-h-[min(60vh,32rem)] overflow-y-auto border-s bg-muted/20 max-md:hidden">
              {preview ? (
                <Suspense fallback={null}>
                  <CommandPreview c={preview} />
                </Suspense>
              ) : (
                <p className="p-4 text-sm text-muted-foreground">
                  <Trans>Move to a conversation to see it here.</Trans>
                </p>
              )}
            </div>
          )}
        </div>
        <footer className="flex items-center gap-4 border-t px-4 py-2 text-xs text-muted-foreground max-sm:hidden">
          <span className="flex items-center gap-1">
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd>
            <Trans>choose</Trans>
          </span>
          <span className="flex items-center gap-1">
            <Kbd>↵</Kbd>
            <Trans>open</Trans>
          </span>
          <button
            type="button"
            className="ms-auto flex items-center gap-1.5 hover:text-foreground"
            onClick={() => {
              onClose()
              onKeys()
            }}
          >
            <Kbd>?</Kbd>
            <Trans>Keyboard shortcuts</Trans>
          </button>
        </footer>
      </Command>
    </CommandDialog>
  )
}
