import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { ThumbsDownIcon, ThumbsUpIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { LinkButton } from "@/components/LinkButton"
import { Button } from "@/components/ui/button"
import { pageLabel } from "@/features/discussions/text"
import { useDocsPages, type DocsScope } from "@/features/docs/queries"
import { useInboxLink } from "@/features/inbox/address"
import { useConversations } from "@/features/inbox/queries"
import { Box, Count } from "@/features/public/Box"
import { useGo } from "@/features/public/useGo"
import { formatRelative } from "@/lib/format"
import { useContactName } from "@/lib/source"
import { useChannelMap } from "@/lib/workspace"
import { cn } from "@/lib/utils"

const MIN_VOTES = 10
const SHOWN = 4

function LeastHelpful({ scope, onAll }: { scope: DocsScope; onAll: () => void }) {
  const { i18n } = useLingui()
  const { at } = useGo()
  const pages = (useDocsPages(scope, "helpful").data?.pages.flatMap((p) => p.items) ?? [])
    .filter((p) => p.up + p.down >= MIN_VOTES)
    .toSorted((a, b) => a.up / (a.up + a.down) - b.up / (b.up + b.down))
    .slice(0, SHOWN)
  if (pages.length === 0) return null
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 0 })
  return (
    <Box
      title={<Trans>Least helpful pages</Trans>}
      side={<Trans>Last {scope.days} days</Trans>}
      foot={
        <>
          <span className="me-auto">
            <Trans>Only pages with at least {MIN_VOTES} votes.</Trans>
          </span>
          <Button variant="link" size="sm" className="h-auto p-0 text-foreground" onClick={onAll}>
            <Trans>All pages</Trans>
          </Button>
        </>
      }
    >
      <ul className="flex flex-col divide-y">
        {pages.map((p) => {
          const share = p.up / (p.up + p.down)
          return (
            <li key={`${p.inbox_id} ${p.page}`} className="relative flex items-start gap-3 px-4 py-2.5 text-sm">
              <span className="flex min-w-0 flex-1 flex-col">
                <Link
                  to={at("/docs/page", { inbox: p.inbox_id, url: p.page, site: scope.site })}
                  className="truncate font-medium outline-none after:absolute after:inset-0 focus-visible:underline"
                  dir="auto"
                >
                  {pageLabel(p.page, p.title)}
                </Link>
                <span className="truncate text-xs text-muted-foreground">
                  <Plural value={p.open_feedback} one="# open feedback" other="# open feedback" />
                  {" · "}
                  <Plural value={p.open_threads} one="# discussion" other="# discussions" />
                </span>
              </span>
              <span className={cn("shrink-0 text-end tabular-nums", share < 0.5 ? "text-late" : "text-warn")}>
                {percent.format(share)}
                <span className="block text-xs text-muted-foreground">
                  <Trans>{p.down} no</Trans>
                </span>
              </span>
            </li>
          )
        })}
      </ul>
    </Box>
  )
}

function OpenFeedback({ scope }: { scope: DocsScope }) {
  const { i18n } = useLingui()
  const inboxLink = useInboxLink()
  const contactName = useContactName()
  const channels = useChannelMap()
  const list = useConversations({
    kind: ["feedback"],
    status: ["open"],
    inbox_id: scope.inboxId || undefined,
    site: scope.site || undefined,
  })
  const items = (list.data?.pages.flatMap((p) => p.items) ?? []).filter((c) => c.page)
  if (items.length === 0) return null
  return (
    <Box
      title={<Trans>Open feedback</Trans>}
      count={items.length}
      side={
        <Link to={inboxLink({ kind: "feedback" })} className="text-foreground hover:underline">
          <Trans>Open in the inbox</Trans>
        </Link>
      }
    >
      <ul className="flex flex-col divide-y">
        {items.slice(0, SHOWN).map((c) => {
          const name = contactName(c, channels.get(c.channel_id ?? ""), c.contact.name, c.contact.email)
          const up = c.feedback?.rating === "up"
          const Icon = up ? ThumbsUpIcon : ThumbsDownIcon
          return (
            <li key={c.id} className="flex items-start gap-3 px-4 py-2.5 text-sm">
              <span
                className={cn(
                  "grid size-7 shrink-0 place-items-center rounded-full [&_svg]:size-3.5",
                  up ? "bg-good/10 text-good" : "bg-late/10 text-late"
                )}
              >
                <Icon aria-hidden />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="line-clamp-2 font-medium" dir="auto">
                  “{c.feedback?.text || c.last_message?.text || c.subject}”
                </span>
                <span className="truncate text-xs text-muted-foreground">
                  {c.page?.page_title || c.page?.page_url} · {name} · {formatRelative(c.last_activity_at, i18n.locale)}
                </span>
              </span>
              <LinkButton variant="outline" size="sm" to={inboxLink({}, c.id)}>
                <Trans>Open</Trans>
              </LinkButton>
            </li>
          )
        })}
      </ul>
      {items.length > SHOWN && (
        <p className="border-t px-4 py-2 text-xs text-muted-foreground">
          <Count n={items.length - SHOWN} /> <Trans>more in the inbox</Trans>
        </p>
      )}
    </Box>
  )
}

export function DocsBottom({ scope, onPages }: { scope: DocsScope; onPages: () => void }) {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <LeastHelpful scope={scope} onAll={onPages} />
      <OpenFeedback scope={scope} />
    </div>
  )
}
