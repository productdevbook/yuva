import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { HistoryIcon } from "lucide-react"
import { useMutation, useQueries } from "@tanstack/react-query"
import { useState } from "react"
import { Link } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { CardPreview } from "@/components/SettingsCard"
import { Button } from "@/components/ui/button"
import { useRuleError } from "@/features/settings/rules/ruleError"
import { api, unwrap, type AutomationCondition, type AutomationTrigger } from "@/lib/api"
import { formatDate } from "@/lib/format"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"

const TRIED: AutomationTrigger[] = ["mail_received", "message_received", "conversation_created"]
const PAGE = 5

export function canTry(trigger: AutomationTrigger, inboxId: string) {
  return !!inboxId && TRIED.includes(trigger)
}

export function TryPast({
  inboxId,
  trigger,
  conditions,
}: {
  inboxId: string
  trigger: AutomationTrigger
  conditions: AutomationCondition[]
}) {
  const { i18n } = useLingui()
  const { workspaceId: ws } = useSession()
  const [shown, setShown] = useState(PAGE)
  const asked = JSON.stringify(conditions)
  const run = useMutation({
    mutationFn: () =>
      unwrap(api.POST("/v1/automation-rules/preview", { body: { inbox_id: inboxId, trigger, conditions } })).then(
        (r) => ({ ...r, asked })
      ),
    onSuccess: () => setShown(PAGE),
  })
  const { issue, error } = useRuleError(run)
  const result = run.data
  const items = result?.items.slice(0, shown) ?? []
  const subjects = useQueries({
    queries: items.map((m) => ({
      queryKey: keys.conversation(ws, m.conversation_id),
      queryFn: () =>
        unwrap(
          api.GET("/v1/conversations/{conversationId}", { params: { path: { conversationId: m.conversation_id } } })
        ),
      staleTime: 60_000,
    })),
  })
  const mail = trigger === "mail_received"
  const stale = !!result && result.asked !== asked
  return (
    <CardPreview
      icon={<HistoryIcon />}
      label={mail ? <Trans>Try on past mail</Trans> : <Trans>Try on past conversations</Trans>}
    >
      <div className="flex flex-col gap-3">
        {result && (
          <>
            <p className="text-sm">
              {mail ? (
                <Plural
                  value={result.scanned}
                  one="# e-mail arrived in the last 30 days;"
                  other="# e-mails arrived in the last 30 days;"
                />
              ) : (
                <Plural
                  value={result.scanned}
                  one="# trigger in the last 30 days;"
                  other="# triggers in the last 30 days;"
                />
              )}{" "}
              <Plural
                value={result.count}
                _0="none match these conditions."
                one="# matches these conditions."
                other="# match these conditions."
              />
              {stale && (
                <>
                  {" "}
                  <span className="text-muted-foreground">
                    <Trans>The conditions changed since; try again.</Trans>
                  </span>
                </>
              )}
            </p>
            {items.length > 0 && (
              <ul className="flex flex-col divide-y rounded-lg border bg-card text-sm">
                {items.map((m, n) => (
                  <li key={m.message_id ?? m.conversation_id}>
                    <Link
                      to={`/inbox/${m.conversation_id}`}
                      className="flex min-h-10 items-center gap-3 px-3 py-2 hover:bg-muted/40"
                    >
                      <span className="min-w-0 flex-1 truncate" dir="auto">
                        {subjects[n]?.data?.subject || <Trans>Conversation</Trans>}
                      </span>
                      <span className="shrink-0 text-[13px] text-muted-foreground">
                        {formatDate(m.at, i18n.locale)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {result.items.length > shown && (
              <Button variant="ghost" size="sm" className="w-fit max-sm:h-10" onClick={() => setShown(shown + PAGE)}>
                <Trans>Show more</Trans>
              </Button>
            )}
          </>
        )}
        <ErrorAlert error={issue?.text ?? error} />
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-fit max-sm:h-10"
          disabled={run.isPending}
          onClick={() => run.mutate()}
        >
          {result ? (
            <Trans>Try again</Trans>
          ) : mail ? (
            <Trans>Try on past mail</Trans>
          ) : (
            <Trans>Try on past conversations</Trans>
          )}
        </Button>
      </div>
    </CardPreview>
  )
}
