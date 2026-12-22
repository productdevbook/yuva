import { Trans, useLingui } from "@lingui/react/macro"
import { SparklesIcon } from "lucide-react"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Kbd } from "@/components/ui/kbd"
import { Spinner } from "@/components/ui/spinner"
import { handover } from "@/features/conversation/ai/runs"
import { useCurrent } from "@/features/conversation/current"
import { useReasonText } from "@/features/settings/ai/reasons"
import type { Message } from "@/lib/api"
import { keyLabel, SHORTCUTS } from "@/lib/shortcuts"

function Bar({ action, children }: { action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div
      role="status"
      className="flex flex-wrap items-start gap-x-3 gap-y-2 rounded-lg border border-primary/20 bg-team px-3 py-2 text-sm"
    >
      <SparklesIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
      <div className="flex min-w-0 flex-1 basis-40 flex-col gap-0.5">{children}</div>
      {action}
    </div>
  )
}

function Handling() {
  const { actions } = useCurrent()
  const [taking, setTaking] = useState(false)
  return (
    <Bar
      action={
        <Button
          variant="outline"
          size="sm"
          className="pointer-coarse:h-9"
          disabled={taking}
          onClick={() => {
            setTaking(true)
            void actions.claim().finally(() => setTaking(false))
          }}
        >
          {taking && <Spinner data-icon="inline-start" />}
          <Trans>Take over</Trans>
          <Kbd data-icon="inline-end" className="pointer-coarse:hidden">
            {keyLabel(SHORTCUTS.take).join("")}
          </Kbd>
        </Button>
      }
    >
      <p className="font-medium">
        <Trans>The AI agent is answering</Trans>
      </p>
      <p className="text-[13px] text-muted-foreground">
        <Trans>It stops when you take over or send a reply.</Trans>
      </p>
    </Bar>
  )
}

export function AiBar({ items }: { items: Message[] }) {
  const { t } = useLingui()
  const { c } = useCurrent()
  const reasonText = useReasonText()
  if (c.ai?.state === "handling") return <Handling />
  const handed = handover(c.ai, items)
  if (!handed) return null
  return (
    <Bar>
      <p>
        <span className="font-medium">{t`Handed over to the team`}</span>
        {handed.reason && <> · {reasonText(handed.reason)}</>}
      </p>
      {handed.summary && (
        <p className="text-[13px] whitespace-pre-wrap text-muted-foreground max-sm:line-clamp-4" dir="auto">
          {handed.summary.body}
        </p>
      )}
    </Bar>
  )
}
