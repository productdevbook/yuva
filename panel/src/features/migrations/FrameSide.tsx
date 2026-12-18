import { Trans, useLingui } from "@lingui/react/macro"
import { ExternalLinkIcon, KeyRoundIcon, ShieldCheckIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { Facts } from "@/components/Facts"
import { Side } from "@/components/Side"
import { NotifyMe } from "@/features/migrations/NotifyMe"
import { StateBadge } from "@/features/migrations/parts"
import { useMigrations, usePresets } from "@/features/migrations/queries"
import { isFile } from "@/features/migrations/steps"
import { guideUrl, usePresetName, useMigrationText } from "@/features/migrations/text"
import type { Migration } from "@/lib/api"
import { formatDateTime } from "@/lib/format"
import { cn } from "@/lib/utils"
import { memberName, useInboxes, useMembers } from "@/lib/workspace"

function dot(m: Migration) {
  if (m.state === "needs_attention") return "bg-warn"
  if (m.state === "completed" || m.state === "syncing") return "bg-good"
  if (m.state === "copying" || m.state === "scanning") return "bg-chart-1"
  return "bg-muted-foreground"
}

function Others({ m }: { m: Migration }) {
  const text = useMigrationText()
  const list = useMigrations()
  const others = (list.data?.pages.flatMap((p) => p.items) ?? []).filter((x) => x.id !== m.id).slice(0, 5)
  if (others.length === 0) return null
  return (
    <Side title={<Trans>Other imports</Trans>}>
      <ul className="flex flex-col gap-2.5">
        {others.map((x) => (
          <li key={x.id} className="flex items-start gap-2">
            <span aria-hidden className={cn("mt-1.5 size-2 shrink-0 rounded-full", dot(x))} />
            <Link to={`/migrations/${x.id}`} className="flex min-w-0 flex-col hover:underline">
              <span className="truncate">{x.source_address}</span>
              <span className="text-xs text-muted-foreground">{text.state[x.state]}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Side>
  )
}

export function FrameSide({ m }: { m: Migration }) {
  const { t, i18n } = useLingui()
  const presetName = usePresetName()
  const preset = usePresets().data?.find((p) => p.id === m.preset)
  const inbox = useInboxes().data?.find((i) => i.id === m.inbox_id)
  const member = useMembers().data?.find((x) => x.id === m.member_id)
  const by = member ? memberName(member) : (m.via ?? "")
  const when = formatDateTime(m.started_at ?? m.created_at, i18n.locale)
  const file = isFile(m)
  return (
    <>
      <Side title={<Trans>This import</Trans>}>
        <Facts
          rows={[
            [t`Source`, m.source_address],
            ...(preset ? [[t`Provider`, presetName(preset.id, preset.name)] as [string, string]] : []),
            [t`Target`, inbox?.name ?? t`Chosen when mapping`],
            [t`Started by`, by ? `${by} · ${when}` : when],
            [t`State`, <StateBadge key="state" m={m} />],
          ]}
        />
      </Side>
      <NotifyMe m={m} />
      {!file && (
        <Side title={<Trans>Access</Trans>}>
          <ul className="flex flex-col gap-3">
            <li className="flex items-start gap-2">
              <ShieldCheckIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <span className="flex flex-col">
                <Trans>Read only</Trans>
                <span className="text-xs text-muted-foreground">
                  <Trans>Nothing in the source is deleted, moved or marked as read</Trans>
                </span>
              </span>
            </li>
            <li className="flex items-start gap-2">
              <KeyRoundIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <span className="flex flex-col">
                <Trans>Sign-in details</Trans>
                <span className="text-xs text-muted-foreground">
                  <Trans>Deleted when the import finishes, or after 30 days of syncing</Trans>
                </span>
              </span>
            </li>
          </ul>
        </Side>
      )}
      <Others m={m} />
      {preset?.guide && (
        <Side title={<Trans>Help</Trans>}>
          <a
            href={guideUrl(preset.guide)}
            target="_blank"
            rel="noreferrer noopener"
            className="flex items-center gap-1.5 font-medium text-primary hover:underline"
          >
            <Trans>Guide for {presetName(preset.id, preset.name)}</Trans>
            <ExternalLinkIcon className="size-3.5 shrink-0" />
          </a>
        </Side>
      )}
    </>
  )
}
