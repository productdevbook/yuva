import { Trans, useLingui } from "@lingui/react/macro"
import { TriangleAlertIcon } from "lucide-react"
import { Suspense, useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { useCurrent } from "@/features/conversation/current"
import { useAuthorName, type ThreadContext } from "@/features/conversation/messages/context"
import type { AiRun, Message } from "@/lib/api"
import { lazy } from "@/lib/lazy"
import { SHORTCUTS } from "@/lib/shortcuts"

const WhyAnswer = lazy(() => import("@/features/conversation/ai/WhyAnswer"))

function Mark({ children }: { children: React.ReactNode }) {
  return (
    <Badge variant="outline" className="h-auto min-h-5 whitespace-normal">
      <TriangleAlertIcon className="text-warn" />
      {children}
    </Badge>
  )
}

function WhyButton({ id }: { id: string }) {
  const { t } = useLingui()
  const { ai } = useCurrent()
  return (
    <Button
      variant="ghost"
      size="xs"
      className="pointer-coarse:h-9"
      aria-expanded={ai.why === id}
      title={`${t`Why this answer`} (${SHORTCUTS.whyAnswer})`}
      onClick={() => ai.toggleWhy(id)}
    >
      <Trans>Why this answer</Trans>
    </Button>
  )
}

function Why({ id, run }: { id: string; run?: AiRun }) {
  const { ai } = useCurrent()
  if (!run || ai.why !== id) return null
  return (
    <Suspense fallback={null}>
      <WhyAnswer run={run} />
    </Suspense>
  )
}

function Facts({ id, run, older }: { id: string; run?: AiRun; older?: boolean }) {
  const { ai } = useCurrent()
  if (!run && !older) return null
  const sources = run?.sources.flatMap((s) => s.title ?? []).join(" · ")
  return (
    <div className="flex w-full min-w-0 basis-full flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {sources && ai.why !== id && (
          <span className="min-w-0 wrap-anywhere text-muted-foreground">
            <span className="font-medium">
              <Trans>Sources</Trans>
            </span>{" "}
            <bdi>{sources}</bdi>
          </span>
        )}
        {older && (
          <Mark>
            <Trans>Older than the customer’s last message</Trans>
          </Mark>
        )}
        {run?.uses_team_content && (
          <Mark>
            <Trans>Uses team-only content</Trans>
          </Mark>
        )}
        {run?.source_withdrawn && (
          <Mark>
            <Trans>A source of this draft was withdrawn</Trans>
          </Mark>
        )}
        {run && <WhyButton id={id} />}
      </div>
      <Why id={id} run={run} />
    </div>
  )
}

export function DraftFacts({ m }: { m: Message }) {
  const { ai } = useCurrent()
  return m.author.ai ? <Facts id={m.id} run={ai.runOf(m)} older={ai.isOlder(m)} /> : null
}

function useUsedText(m: Message, ctx: ThreadContext) {
  const { t } = useLingui()
  const name = useAuthorName(m, ctx)
  return t`${name} already sent a reply from this AI draft.`
}

function UsedBy({ m, ctx }: { m: Message; ctx: ThreadContext }) {
  return <>{useUsedText(m, ctx)} </>
}

export function UsedDraft({ m, ctx }: { m: Message; ctx: ThreadContext }) {
  const { t } = useLingui()
  const used = useUsedText(m, ctx)
  return <ErrorAlert error={`${used} ${t`Your text is kept. Send again to send it as your own reply.`}`} />
}

export const GONE_ID = "gone-draft"

function GoneDraft({ sent, ctx, onSettle }: { sent?: Message; ctx: ThreadContext; onSettle: (keep: boolean) => void }) {
  return (
    <Alert id={GONE_ID} tabIndex={-1}>
      <TriangleAlertIcon className="text-warn" />
      <AlertDescription>
        {sent && <UsedBy m={sent} ctx={ctx} />}
        <Trans>
          The draft this text came from is gone: it was discarded or sent, or a message it answers was removed. Choose
          what to do with its text before you send.
        </Trans>
      </AlertDescription>
      <div className="col-start-2 mt-1 flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => onSettle(false)}>
          <Trans>Remove its text</Trans>
        </Button>
        <Button variant="ghost" size="sm" onClick={() => onSettle(true)}>
          <Trans>Keep the text</Trans>
        </Button>
      </div>
    </Alert>
  )
}

export function LinkedDraft({
  id,
  m,
  gone,
  sent,
  ctx,
  onSettle,
}: {
  id: string
  m?: Message
  gone: boolean
  sent?: Message
  ctx: ThreadContext
  onSettle: (keep: boolean) => void
}) {
  const { ai } = useCurrent()
  const [runId, setRunId] = useState<string>()
  const found = m && ai.runOf(m)
  if (found && found.id !== runId) setRunId(found.id)
  return (
    <>
      {gone && <GoneDraft sent={sent} ctx={ctx} onSettle={onSettle} />}
      {m ? <DraftFacts m={m} /> : gone && <Facts id={id} run={ai.runs.find((r) => r.id === runId)} />}
    </>
  )
}

export function AiOrigin({ m }: { m: Message }) {
  const { ai } = useCurrent()
  if (m.draft || !(m.ai_draft || m.author.ai)) return null
  const run = ai.runOf(m)
  if (!run && !m.ai_draft) return null
  return (
    <div className="flex w-full flex-col gap-2">
      <div className="flex items-center gap-1 px-3 text-xs text-muted-foreground">
        {m.ai_draft && <Trans>From an AI draft</Trans>}
        {run && <WhyButton id={m.id} />}
      </div>
      <Why id={m.id} run={run} />
    </div>
  )
}
