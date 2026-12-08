import { Trans, useLingui } from "@lingui/react/macro"

import { useAllEntries } from "@/features/changelog/queries"
import { Box } from "@/features/public/Box"
import { usePageViews } from "@/features/public/usePageViews"
import { RangeChoice, rangeOf, Tiles } from "@/features/public/Tiles"
import { useAddress } from "@/hooks/use-address"
import { useMinute } from "@/lib/sla"
import type { Changelog } from "@/lib/api"

const DAY = 86_400_000

export function UpdatesStats({ changelogs, mailed }: { changelogs: Changelog[]; mailed: Map<string, number> }) {
  const { i18n } = useLingui()
  const { params, set } = useAddress()
  const now = useMinute()
  const days = rangeOf(params.get("days"))
  const published = useAllEntries(
    changelogs.map((c) => c.id),
    { state: "published" }
  )
  const views = usePageViews(
    changelogs.map((c) => c.analytics_property_id),
    days
  )
  const since = now - days * DAY
  const recent = published.data.filter((e) => e.published_at && Date.parse(e.published_at) >= since)
  const reach = recent.reduce((n, e) => n + (mailed.get(e.id) ?? 0), 0)
  const mails = number(recent.filter((e) => mailed.has(e.id)).length)
  function number(n: number) {
    return new Intl.NumberFormat(i18n.locale).format(n)
  }
  return (
    <Box
      title={<Trans>Last {days} days</Trans>}
      side={<RangeChoice value={days} onChange={(d) => set({ days: d === 30 ? "" : String(d) })} />}
    >
      <Tiles
        loading={published.isPending}
        tiles={[
          { key: "published", value: number(recent.length), label: <Trans>posts published</Trans> },
          {
            key: "mail",
            value: number(reach),
            label: <Trans>subscribers e-mailed, from {mails} posts</Trans>,
          },
          ...(views === undefined ? [] : [{ key: "views", value: number(views), label: <Trans>page views</Trans> }]),
        ]}
      />
    </Box>
  )
}
