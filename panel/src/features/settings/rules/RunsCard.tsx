import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { Link } from "react-router"

import { Choices } from "@/components/Choices"
import { CardBody, CardFoot, CardHeading, CardRow, SettingsCard } from "@/components/SettingsCard"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Loaded } from "@/features/settings/Loaded"
import { useRuleRuns } from "@/features/settings/rules/queries"
import { OUTCOMES, useAutomationText } from "@/features/settings/rules/text"
import type { AutomationRunOutcome } from "@/lib/api"
import { formatShort } from "@/lib/format"
import { cn } from "@/lib/utils"

export function RunsCard({ ruleId, title }: { ruleId: string; title?: React.ReactNode }) {
  const { t, i18n } = useLingui()
  const text = useAutomationText()
  const [outcome, setOutcome] = useState<AutomationRunOutcome | "all">("all")
  const runs = useRuleRuns(ruleId, outcome)
  return (
    <SettingsCard id="runs">
      <CardBody>
        <CardHeading
          title={title ?? <Trans>Recent runs</Trans>}
          text={<Trans>Every run of the last 30 days, newest first.</Trans>}
        />
        <Choices
          size="sm"
          label={t`Outcome`}
          value={outcome}
          options={[["all", t`All`], ...OUTCOMES.map((o) => [o, text.outcome[o]] as const)]}
          onChange={setOutcome}
        />
      </CardBody>
      <Loaded query={runs}>
        {({ pages }) => {
          const items = pages.flatMap((p) => p.items)
          if (items.length === 0)
            return (
              <CardRow className="justify-center text-[13px] text-muted-foreground">
                <Trans>No runs in the last 30 days.</Trans>
              </CardRow>
            )
          return items.map((run) => (
            <CardRow key={run.id} className="items-start py-2.5 max-sm:flex-wrap">
              <Badge
                variant="outline"
                className={cn(
                  "w-24 shrink-0 justify-center",
                  run.outcome === "applied" && "text-good",
                  run.outcome === "failed" && "border-destructive/40 text-destructive"
                )}
              >
                {text.outcome[run.outcome]}
              </Badge>
              <time dateTime={run.created_at} className="w-28 shrink-0 text-[13px] text-muted-foreground tabular-nums">
                {formatShort(run.created_at, i18n.locale)}
              </time>
              <span className="min-w-0 flex-1 text-[13px]">
                {run.error && (
                  <span className="block font-medium">
                    {text.reason[run.error] ?? run.error} {run.detail}
                  </span>
                )}
                <span className="text-muted-foreground">
                  {run.actions.length > 0
                    ? run.actions.map((a) => `${text.action[a.type]}: ${text.result[a.result]}`).join(" · ")
                    : text.trigger[run.trigger]}
                </span>
              </span>
              <Link
                to={`/inbox/${run.conversation_id}`}
                className="shrink-0 text-[13px] font-medium hover:underline max-sm:min-h-10"
              >
                <Trans>Open conversation</Trans>
              </Link>
            </CardRow>
          ))
        }}
      </Loaded>
      <CardFoot note={<Trans>The log keeps 30 days; each page shows 25 runs.</Trans>}>
        {runs.hasNextPage && (
          <Button
            variant="outline"
            size="sm"
            className="max-sm:h-10"
            disabled={runs.isFetchingNextPage}
            onClick={() => void runs.fetchNextPage()}
          >
            <Trans>Show more</Trans>
          </Button>
        )}
      </CardFoot>
    </SettingsCard>
  )
}
