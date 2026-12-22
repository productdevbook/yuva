import { Trans, useLingui } from "@lingui/react/macro"
import { SparklesIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { Spinner } from "@/components/ui/spinner"
import type { AiDrafts } from "@/features/conversation/ai/useAiDrafts"
import { useCurrent } from "@/features/conversation/current"
import { useAiError } from "@/features/settings/ai/text"
import { useReasonText } from "@/features/settings/ai/reasons"
import { ApiError, type AiRun } from "@/lib/api"
import { useSession } from "@/lib/session"

const FIXABLE = ["ai_paused", "ai_not_connected"]

type Status = { text?: string; bad?: boolean; fix?: boolean }

function useStatus({ writing, error, late, undrafted, stopped, spent }: AiDrafts): Status | undefined {
  const { t } = useLingui()
  const errorText = useAiError()
  const reasonText = useReasonText()
  const reasonOf = (run: AiRun) => {
    if (run.outcome === "greeting") return t`The customer only said hello.`
    if (run.outcome === "thanks") return t`The customer only said thanks.`
    return reasonText(run.reason) ?? t`The team has to answer.`
  }
  if (writing) return { text: t`The AI agent is writing a draft…` }
  if (error)
    return { text: errorText(error), bad: true, fix: error instanceof ApiError && FIXABLE.includes(error.code ?? "") }
  if (late) return { text: t`No AI draft came. Try again.`, bad: true }
  if (undrafted) {
    const reason = reasonOf(undrafted)
    return {
      text: t`No AI draft: ${reason}`,
      fix: undrafted.reason === "provider" || undrafted.reason === "budget",
    }
  }
  if (stopped)
    return {
      text: spent
        ? t`This month’s budget is spent. Raise it to go on.`
        : t`The AI agent has stopped: the provider reports a problem with the key or the account.`,
      fix: true,
    }
  return undefined
}

export function AiStatus() {
  const { ai } = useCurrent()
  const { canManage } = useSession()
  const status = useStatus(ai)
  return (
    <div role="status" className="empty:hidden">
      {status && (
        <p className="flex items-start gap-2 text-[13px] text-muted-foreground">
          {ai.writing ? <Spinner className="mt-0.5 size-3.5" /> : <SparklesIcon className="mt-0.5 size-3.5 shrink-0" />}
          <span className="min-w-0">
            <span className={status.bad ? "text-destructive" : undefined}>{status.text}</span>
            {status.fix && canManage && (
              <>
                {" "}
                <Link to="/settings/ai" className="font-medium text-primary hover:underline">
                  <Trans>Check the connection</Trans>
                </Link>
              </>
            )}
          </span>
        </p>
      )}
    </div>
  )
}
