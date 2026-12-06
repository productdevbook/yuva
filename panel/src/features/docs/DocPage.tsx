import { Trans, useLingui } from "@lingui/react/macro"
import { ExternalLinkIcon } from "lucide-react"

import { BackButton } from "@/components/BackButton"
import { ChartBlock } from "@/components/ChartBlock"
import { ErrorAlert } from "@/components/ErrorAlert"
import { Page } from "@/components/Page"
import { Stats } from "@/components/Stats"
import { Button } from "@/components/ui/button"
import { ItemGroup } from "@/components/ui/item"
import { THREAD_KEYS } from "@/features/discussions/keys"
import { pageLabel } from "@/features/discussions/text"
import { Discussions } from "@/features/docs/Discussions"
import { Window } from "@/features/docs/Pages"
import { useDocPage } from "@/features/docs/queries"
import { useShare } from "@/features/docs/share"
import { Traffic } from "@/features/docs/Traffic"
import { useDocsScope } from "@/features/docs/useDocsScope"
import { MoreButton } from "@/features/inbox/MoreButton"
import { useConversations } from "@/features/inbox/queries"
import { ConversationItem } from "@/features/linked/ConversationItem"
import { useGo } from "@/features/public/useGo"
import { useAddress } from "@/hooks/use-address"
import { useHotkeys } from "@/hooks/use-hotkeys"
import type { DocsDays } from "@/lib/keys"
import { formatDate, formatShort } from "@/lib/format"
import { usePageActions } from "@/lib/pageActions"

function lastDays(rows: { day: string; up: number; down: number }[], days: DocsDays) {
  const known = new Map(rows.map((r) => [r.day, r]))
  return Array.from({ length: days }, (_, i) => {
    const at = new Date()
    at.setUTCDate(at.getUTCDate() - (days - 1 - i))
    const day = at.toISOString().slice(0, 10)
    return { at: day, up: known.get(day)?.up ?? 0, down: known.get(day)?.down ?? 0 }
  })
}

function Conversations({ inboxId, page, kind }: { inboxId: string; page: string; kind: "feedback" | "conversation" }) {
  const { i18n } = useLingui()
  const list = useConversations({ inbox_id: inboxId, page, kind: [kind] })
  const items = list.data?.pages.flatMap((p) => p.items) ?? []
  if (items.length === 0) return <ErrorAlert error={list.error} />
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-semibold">{kind === "feedback" ? <Trans>Feedback</Trans> : <Trans>Conversations</Trans>}</h2>
      <ItemGroup className="gap-0! divide-y">
        {items.map((c) => (
          <ConversationItem key={c.id} c={c} to={`/inbox/${c.id}`}>
            {() => (
              <time dateTime={c.last_activity_at} className="text-sm text-muted-foreground">
                {formatShort(c.last_activity_at, i18n.locale)}
              </time>
            )}
          </ConversationItem>
        ))}
      </ItemGroup>
      <MoreButton query={list} />
    </section>
  )
}

export function DocPage() {
  const { t, i18n } = useLingui()
  const { params } = useAddress()
  const { go } = useGo()
  const share = useShare()
  const place = useDocsScope()
  const page = params.get("url") ?? ""
  const scope = { ...place, inboxId: params.get("inbox") ?? place.inboxId }
  const { data, error, isPending } = useDocPage(scope, page)
  const number = new Intl.NumberFormat(i18n.locale)
  const onBack = () =>
    go("/docs", { tab: "pages", site: scope.site, days: scope.days === 30 ? "" : String(scope.days) })
  const open = t`Open the page`
  const safe = /^https?:\/\//.test(page)
  const view = () => void window.open(page, "_blank", "noopener,noreferrer")
  useHotkeys({ Escape: onBack })
  usePageActions({
    title: t`Docs`,
    actions: safe ? [{ id: "doc-view", label: open, keys: THREAD_KEYS.page, run: view }] : [],
  })
  const p = data?.page
  const ratings = data?.days ?? []
  return (
    <Page
      title={pageLabel(page, p?.title)}
      back={<BackButton onClick={onBack}>{t`Pages`}</BackButton>}
      actions={
        safe && (
          <Button variant="outline" title={`${open} (${THREAD_KEYS.page})`} onClick={view}>
            {open}
            <ExternalLinkIcon data-icon="inline-end" />
          </Button>
        )
      }
    >
      <ErrorAlert error={error} />
      <Discussions
        filters={{ inbox_id: scope.inboxId, page }}
        empty={<Trans>No discussions on this page yet.</Trans>}
        onPage
      />
      <Conversations inboxId={scope.inboxId} page={page} kind="conversation" />
      <Conversations inboxId={scope.inboxId} page={page} kind="feedback" />
      <Stats
        loading={isPending}
        stats={[
          { key: "share", label: t`Found helpful`, value: (p && share(p)) ?? t`No ratings` },
          { key: "up", label: t`Helpful`, value: number.format(p?.up ?? 0) },
          { key: "down", label: t`Not helpful`, value: number.format(p?.down ?? 0) },
        ]}
      />
      <ChartBlock
        title={t`Ratings per day`}
        actions={<Window scope={scope} />}
        loading={isPending}
        empty={t`No ratings in this window.`}
        rows={ratings.some((d) => d.up + d.down > 0) ? lastDays(ratings, scope.days) : []}
        series={[
          { key: "up", label: t`Helpful`, color: "var(--chart-1)" },
          { key: "down", label: t`Not helpful`, color: "var(--muted-foreground)" },
        ]}
        bars
        name={(day) => formatDate(day, i18n.locale)}
        format={(v) => number.format(v)}
      />
      <Traffic scope={scope} page={page} ratings={(p?.up ?? 0) + (p?.down ?? 0)} />
    </Page>
  )
}
