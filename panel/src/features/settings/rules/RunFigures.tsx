import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { TriangleAlertIcon } from "lucide-react"

import { AttentionCard } from "@/components/SettingsCard"
import { Badge } from "@/components/ui/badge"
import { useAutomationText } from "@/features/settings/rules/text"
import type { AutomationRule } from "@/lib/api"
import { formatDateTime, formatRelative } from "@/lib/format"

export function failing(rules: AutomationRule[]) {
  return rules
    .filter((r) => (r.runs?.failed_30d ?? 0) > 0)
    .toSorted((a, b) => (b.runs?.last_run_at ?? "").localeCompare(a.runs?.last_run_at ?? ""))
}

export function RunFigures({ rule }: { rule: AutomationRule }) {
  const runs = rule.runs
  if (!runs || (runs.applied_30d === 0 && runs.failed_30d === 0)) return null
  return (
    <span className="flex shrink-0 items-center gap-2 text-[13px] text-muted-foreground tabular-nums max-sm:hidden">
      <Plural value={runs.applied_30d} one="# applied" other="# applied" />
      {runs.failed_30d > 0 && (
        <Badge variant="outline" className="border-warn/40 text-warn">
          <TriangleAlertIcon />
          <Plural value={runs.failed_30d} one="# failed" other="# failed" />
        </Badge>
      )}
    </span>
  )
}

export function RunLine({ rule }: { rule: AutomationRule }) {
  const { i18n } = useLingui()
  const runs = rule.runs
  if (!runs || (runs.applied_30d === 0 && runs.failed_30d === 0)) return null
  return (
    <span className="mt-1 flex flex-wrap items-center gap-x-1 gap-y-1 text-xs text-ink-quiet tabular-nums">
      <Plural value={runs.applied_30d} one="# applied in 30 days" other="# applied in 30 days" />
      {runs.last_run_at && <span>· {formatRelative(runs.last_run_at, i18n.locale)}</span>}
      {runs.failed_30d > 0 && (
        <Badge variant="outline" className="ms-1 border-warn/40 text-warn">
          <TriangleAlertIcon />
          <Plural value={runs.failed_30d} one="# failed" other="# failed" />
        </Badge>
      )}
    </span>
  )
}

export function LastRun({ rule }: { rule: AutomationRule }) {
  const { i18n } = useLingui()
  const text = useAutomationText()
  const runs = rule.runs
  if (!runs?.last_run_at || !runs.last_outcome) return null
  const when = formatDateTime(runs.last_run_at, i18n.locale)
  const outcome = text.outcome[runs.last_outcome]
  return (
    <p className="text-[13px] text-muted-foreground">
      <Trans>
        Last run {when}: <span className="font-medium text-foreground">{outcome}</span>.
      </Trans>{" "}
      <Plural value={runs.applied_30d} one="# applied in 30 days" other="# applied in 30 days" />
      {runs.failed_30d > 0 && (
        <>
          {", "}
          <span className="text-warn">
            <Plural value={runs.failed_30d} one="# failed" other="# failed" />
          </span>
        </>
      )}
      {"."}
    </p>
  )
}

export function FailingCard({ rule, action, mail }: { rule: AutomationRule; action: React.ReactNode; mail?: boolean }) {
  const { i18n } = useLingui()
  const failed = rule.runs?.failed_30d ?? 0
  const name = rule.name
  const when = rule.runs?.last_run_at ? formatDateTime(rule.runs.last_run_at, i18n.locale) : ""
  return (
    <AttentionCard
      title={
        mail ? (
          <Plural value={failed} one={`“${name}” failed on # e-mail`} other={`“${name}” failed on # e-mails`} />
        ) : (
          <Plural value={failed} one={`“${name}” failed # time`} other={`“${name}” failed # times`} />
        )
      }
      text={<Trans>In the last 30 days. When actions fail, none of them applies; the log says why.</Trans>}
      note={when && <Trans>Last run {when}.</Trans>}
      action={action}
    />
  )
}
