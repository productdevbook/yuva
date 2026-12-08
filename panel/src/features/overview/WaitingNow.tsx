import { Trans, useLingui } from "@lingui/react/macro"
import { AtSignIcon, ChevronRightIcon } from "lucide-react"
import { Link } from "react-router"

import { ProductMark } from "@/components/ProductMark"
import { Wait } from "@/components/Wait"
import type { Home } from "@/features/overview/data"
import { Headline } from "@/features/overview/Headline"
import { OtherWork } from "@/features/overview/OtherWork"
import { useMentions } from "@/features/inbox/queries"
import { useTasks, type Task } from "@/features/overview/Todo"
import { productColor, productOf, type Product } from "@/lib/products"
import { useSourceText } from "@/lib/source"
import { memberName, useMemberMap } from "@/lib/workspace"

type Props = { home: Home; products: Product[] }

function Share({ home, products }: Props) {
  const { i18n } = useLingui()
  const number = new Intl.NumberFormat(i18n.locale)
  const parts = home.products
    .flatMap((p) => {
      const inbox = productOf(products, p.inbox_id)?.inbox
      return inbox && p.waiting > 0 ? [{ inbox, waiting: p.waiting }] : []
    })
    .toSorted((a, b) => b.waiting - a.waiting)
  if (parts.length < 2) return null
  return (
    <div className="flex w-full flex-col gap-2">
      <div aria-hidden className="flex h-1.5 w-full gap-0.5">
        {parts.map((p) => (
          <span
            key={p.inbox.id}
            className="rounded-full"
            style={{ flexGrow: p.waiting, background: productColor(p.inbox) }}
          />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
        {parts.map((p) => (
          <li key={p.inbox.id} className="flex items-center gap-1.5">
            <span aria-hidden className="size-2 rounded-full" style={{ background: productColor(p.inbox) }} />
            <span className="text-muted-foreground">{p.inbox.name}</span>
            <span className="font-medium tabular-nums">{number.format(p.waiting)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function First({ home, products }: Props) {
  const { t } = useLingui()
  const source = useSourceText()
  const shown = home.inbox.waiting_conversations.slice(0, 3)
  const rest = home.inbox.waiting - shown.length
  if (shown.length === 0) return null
  return (
    <div className="flex min-w-0 flex-col gap-1 border-t p-4 max-sm:hidden md:border-t-0 md:border-s">
      <h3 className="text-xs text-muted-foreground">
        <Trans>These first · waiting the longest</Trans>
      </h3>
      <ul className="-mx-2 flex flex-col">
        {shown.map((c) => {
          const product = productOf(products, c.inbox_id)?.inbox
          return (
            <li key={c.id}>
              <Link to={`/inbox/${c.id}`} className="flex items-start gap-3 rounded-md px-2 py-2 hover:bg-muted">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-medium" dir="auto">
                    {c.subject || c.preview}
                  </span>
                  <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                    <span className="truncate">{c.contact.name || c.contact.email || t`Unnamed contact`}</span>
                    {product && products.length > 1 && (
                      <>
                        ·
                        <ProductMark inbox={product} size="sm" className="size-4 text-[9px]" />
                        <span className="truncate">{product.name}</span>
                      </>
                    )}
                    {c.channel_kind && <span className="shrink-0">· {source[c.channel_kind]}</span>}
                  </span>
                </span>
                <Wait since={c.since} />
              </Link>
            </li>
          )
        })}
      </ul>
      {rest > 0 && (
        <Link
          to="/inbox"
          className="mt-auto flex items-center gap-1 self-start pt-2 text-sm text-muted-foreground hover:text-foreground"
        >
          <Trans>Next {rest} conversations</Trans>
          <ChevronRightIcon aria-hidden className="size-3.5 rtl:rotate-180" />
        </Link>
      )}
    </div>
  )
}

function useMentionTasks(): Task[] {
  const { t } = useLingui()
  const members = useMemberMap()
  const mentions = useMentions().data?.pages[0]?.items ?? []
  return mentions
    .filter((m) => !m.seen)
    .slice(0, 2)
    .map(({ note, conversation }) => {
      const author = note.author.member_id && members.get(note.author.member_id)
      const name = author ? memberName(author) : t`A teammate`
      return {
        key: `mention:${note.id}`,
        icon: AtSignIcon,
        title: <Trans>{name} mentioned you</Trans>,
        text: (
          <>
            “{note.text}” · {conversation.subject}
          </>
        ),
        action: <Trans>Open conversation</Trans>,
        to: `/inbox/${conversation.id}`,
      }
    })
}

export function WaitingNow({ home, products, fresh }: Props & { fresh: boolean }) {
  const all = useTasks(home, products, "").filter((task) => task.key !== "waiting")
  const mentions = useMentionTasks()
  const tasks = [...all.slice(0, 1), ...mentions, ...all.slice(1)]
  const count = tasks.length + (home.inbox.oldest_waiting ? 1 : 0)
  return (
    <section className="flex flex-col gap-3 max-sm:-mx-4 sm:overflow-hidden sm:rounded-lg sm:border">
      <header className="flex items-center gap-2 border-b bg-muted/50 px-4 py-2.5 text-sm max-sm:hidden">
        <h2 className="font-medium">
          <Trans>Waiting for you</Trans>
          {count > 0 && <span className="ms-2 font-normal text-muted-foreground tabular-nums">{count}</span>}
        </h2>
        <span className="ms-auto truncate text-xs text-muted-foreground max-md:hidden">
          <Trans>From every part, the most urgent first</Trans>
        </span>
      </header>
      <div className="grid sm:-mt-3 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="px-4 py-2 sm:py-5">
          <Headline home={home} fresh={fresh}>
            <Share home={home} products={products} />
          </Headline>
        </div>
        <First home={home} products={products} />
      </div>
      <OtherWork tasks={tasks} />
    </section>
  )
}
