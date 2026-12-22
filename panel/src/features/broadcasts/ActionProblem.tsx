import { Trans, useLingui } from "@lingui/react/macro"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { problemOf } from "@/features/broadcasts/broadcastQueries"
import { useRuleText } from "@/features/broadcasts/Details"
import { ruleOf } from "@/features/broadcasts/review"
import { useItemText } from "@/features/broadcasts/reviewText"
import type { Broadcast, BroadcastReviewItem } from "@/lib/api"

function Refused({ b, items }: { b: Broadcast; items: BroadcastReviewItem[] }) {
  const { t } = useLingui()
  const { titles, problem } = useItemText(b, { ready: false, recipients: 0, items })
  const ruleText = useRuleText(b.inbox_id, b.audience.rules)
  const titleOf = (it: BroadcastReviewItem) => {
    const rule = ruleOf(it)
    const broken = rule && b.audience.rules[rule - 1]
    return broken ? `${t`Rule ${rule}`}: ${ruleText(broken)}` : titles[it.key]
  }
  return (
    <Alert variant="destructive" role="alert">
      <AlertDescription>
        <p>
          <Trans>It cannot resume yet:</Trans>
        </p>
        <ul>
          {items.map((it) => (
            <li key={it.key} className="wrap-anywhere">
              <strong>{titleOf(it)}</strong> {problem(it)}{" "}
              {it.key === "audience_rules" &&
                (b.kind === "triggered" ? (
                  <Trans>Choose Edit, change or remove the rule, then resume.</Trans>
                ) : (
                  <Trans>
                    The recipients can no longer be changed here. Duplicate this broadcast, change the rule in the copy,
                    then cancel this one.
                  </Trans>
                ))}
            </li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  )
}

export function ActionProblem({ b, error }: { b: Broadcast; error: unknown }) {
  const items = problemOf(error)?.items ?? []
  return items.length > 0 ? <Refused b={b} items={items} /> : <ErrorAlert error={error} />
}
