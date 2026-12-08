import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { ActivityIcon, CircleCheckIcon, InboxIcon, MegaphoneIcon, UserRoundXIcon, type LucideIcon } from "lucide-react"

import { scoped } from "@/app/places"
import { LinkButton } from "@/components/LinkButton"
import { Wait } from "@/components/Wait"
import { useBroadcasts } from "@/features/broadcasts/broadcastQueries"
import type { Home } from "@/features/overview/data"
import { productOf, type Product } from "@/lib/products"
import { cn } from "@/lib/utils"

export type Task = {
  key: string
  icon: LucideIcon
  late?: boolean
  title: React.ReactNode
  text: React.ReactNode
  action: React.ReactNode
  to: string
}

export function useTasks(home: Home, products: Product[], productId: string): Task[] {
  const { t } = useLingui()
  const drafts = useBroadcasts(productId, ["draft"], "once").data?.pages[0]?.items ?? []
  const { waiting, oldest_waiting: oldest, unassigned } = home.inbox
  const tasks: Task[] = []
  const name = (id: string) => productOf(products, id)?.inbox.name ?? ""
  if (oldest)
    tasks.push({
      key: "waiting",
      icon: InboxIcon,
      late: true,
      title: <Plural value={waiting} one="# person is waiting for a reply" other="# people are waiting for a reply" />,
      text: (
        <>
          <Trans>Longest:</Trans> {oldest.contact.name || oldest.contact.email || t`Unnamed contact`}
          {!productId && products.length > 1 && <>, {name(oldest.inbox_id)}</>} · <Wait since={oldest.since} />
        </>
      ),
      action: <Trans>Start replying</Trans>,
      to: `/inbox/${oldest.id}`,
    })
  if (unassigned > 0)
    tasks.push({
      key: "unassigned",
      icon: UserRoundXIcon,
      title: (
        <Plural
          value={unassigned}
          one="# conversation has nobody assigned"
          other="# conversations have nobody assigned"
        />
      ),
      text: <Trans>Assign them so nobody answers twice</Trans>,
      action: <Trans>Assign</Trans>,
      to: scoped("/inbox?assignee=unassigned", productId),
    })
  for (const d of drafts.slice(0, 2))
    tasks.push({
      key: d.id,
      icon: MegaphoneIcon,
      title: <Trans>{d.name || t`Untitled broadcast`} is a draft</Trans>,
      text: d.subject || <Trans>No subject yet</Trans>,
      action: <Trans>Open draft</Trans>,
      to: `/broadcasts/${d.id}`,
    })
  for (const p of home.status_pages) {
    if (!p.published)
      tasks.push({
        key: p.id,
        icon: ActivityIcon,
        title: <Trans>The status page of {name(p.inbox_id) || p.name} is not published</Trans>,
        text: <Trans>Customers read about outages there once it is</Trans>,
        action: <Trans>Open status page</Trans>,
        to: scoped("/status", p.inbox_id),
      })
    else if (p.state !== "operational" && p.components.length > 0)
      tasks.push({
        key: p.id,
        icon: ActivityIcon,
        late: true,
        title: <Trans>{name(p.inbox_id) || p.name} reports a problem</Trans>,
        text: <Trans>Keep the status page up to date until it is solved</Trans>,
        action: <Trans>Post an update</Trans>,
        to: scoped("/status", p.inbox_id),
      })
  }
  return tasks
}

export function Todo({ home, products, productId = "" }: { home: Home; products: Product[]; productId?: string }) {
  const tasks = useTasks(home, products, productId)
  return (
    <section className="overflow-hidden rounded-lg border">
      <h2 className="border-b bg-muted/50 px-4 py-2.5 text-sm font-medium">
        <Trans>Waiting for you</Trans>
        {tasks.length > 0 && (
          <span className="ms-2 font-normal text-muted-foreground tabular-nums">{tasks.length}</span>
        )}
      </h2>
      {tasks.length === 0 ? (
        <p className="flex items-center gap-3 px-4 py-4 text-sm">
          <CircleCheckIcon aria-hidden className="size-4 text-good" />
          <Trans>Nothing is waiting for you. Everyone has an answer.</Trans>
        </p>
      ) : (
        <ul>
          {tasks.map((task, i) => (
            <li
              key={task.key}
              className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b px-4 py-3 last:border-b-0"
            >
              <span
                className={cn(
                  "flex size-8 shrink-0 items-center justify-center rounded-full",
                  task.late ? "bg-late/10 text-late" : "bg-muted text-muted-foreground"
                )}
              >
                <task.icon aria-hidden className="size-4" />
              </span>
              <span className="flex min-w-0 flex-1 basis-56 flex-col">
                <span className="font-medium">{task.title}</span>
                <span className="truncate text-sm text-muted-foreground">{task.text}</span>
              </span>
              <LinkButton to={task.to} variant={i === 0 ? "default" : "outline"} className="max-sm:ms-11">
                {task.action}
              </LinkButton>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
