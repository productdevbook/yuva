import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { Link } from "react-router"

import { Choices } from "@/components/Choices"
import { SheetPage } from "@/components/SheetPage"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Loaded } from "@/features/settings/Loaded"
import { useRuleRuns } from "@/features/settings/rules/queries"
import { OUTCOMES, useAutomationText } from "@/features/settings/rules/text"
import type { AutomationRule, AutomationRunOutcome } from "@/lib/api"
import { formatDateTime } from "@/lib/format"

export function RunLog({ rule, onClose }: { rule: AutomationRule; onClose: () => void }) {
  const { t, i18n } = useLingui()
  const text = useAutomationText()
  const [outcome, setOutcome] = useState<AutomationRunOutcome | "all">("all")
  const runs = useRuleRuns(rule.id, outcome)
  const name = rule.name
  return (
    <SheetPage title={<Trans>Log of {name}</Trans>} onClose={onClose}>
      <p className="text-sm text-muted-foreground">
        <Trans>Every run of the last 30 days, newest first.</Trans>
      </p>
      <Choices
        size="sm"
        label={t`Outcome`}
        value={outcome}
        options={[["all", t`All`], ...OUTCOMES.map((o) => [o, text.outcome[o]] as const)]}
        onChange={setOutcome}
      />
      <Loaded query={runs}>
        {({ pages }) => {
          const items = pages.flatMap((p) => p.items)
          if (items.length === 0)
            return (
              <p className="py-6 text-center text-sm text-muted-foreground">
                <Trans>No runs in the last 30 days.</Trans>
              </p>
            )
          return (
            <ul className="text-sm">
              {items.map((run) => (
                <li key={run.id} className="flex flex-col gap-1 border-b py-3 last:border-b-0">
                  <span className="flex flex-wrap items-center gap-2">
                    <Badge variant={run.outcome === "failed" ? "destructive" : "outline"}>
                      {text.outcome[run.outcome]}
                    </Badge>
                    <time dateTime={run.created_at}>{formatDateTime(run.created_at, i18n.locale)}</time>
                    <Link to={`/inbox/${run.conversation_id}`} className="ms-auto font-medium hover:underline">
                      <Trans>Open conversation</Trans>
                    </Link>
                  </span>
                  <span className="text-muted-foreground">
                    {[
                      text.trigger[run.trigger],
                      ...run.actions.map((a) => `${text.action[a.type]}: ${text.result[a.result]}`),
                    ].join(" · ")}
                  </span>
                  {run.error && (
                    <span>
                      {text.reason[run.error] ?? run.error} {run.detail}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )
        }}
      </Loaded>
      {runs.hasNextPage && (
        <Button variant="outline" disabled={runs.isFetchingNextPage} onClick={() => void runs.fetchNextPage()}>
          <Trans>Show more</Trans>
        </Button>
      )}
    </SheetPage>
  )
}
