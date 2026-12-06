import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { Segmented } from "@/components/common/Segmented"
import { PRIORITIES, useEnumText } from "@/components/common/text"
import { useCurrent } from "@/features/conversation/current"
import { Labels } from "@/features/conversation/details/Labels"
import { Section, Setting } from "@/features/conversation/details/parts"
import { AssignMenu } from "@/features/conversation/header/AssignMenu"
import { useTakers } from "@/features/conversation/header/useTakers"
import { ConversationFields, useConversationFieldList } from "@/features/fields/ConversationFields"
import type { FeedbackProgress } from "@/lib/api"
import { useTeams } from "@/lib/workspace"

const STEPS: ("none" | FeedbackProgress)[] = ["none", "planned", "in_progress", "done", "wont_do"]
const PRIORITY_STEPS = [...PRIORITIES].toReversed()

export function Settings() {
  const { t } = useLingui()
  const text = useEnumText()
  const { c, changes } = useCurrent()
  const [assigning, setAssigning] = useState(false)
  const takers = useTakers(c.inbox_id)
  const team = useTeams().data?.find((x) => x.id === c.team_id)
  const hasFields = useConversationFieldList().length > 0
  return (
    <Section title={<Trans>This conversation</Trans>} className="gap-3" testId="panel-conversation">
      {takers.any && (
        <Setting label={<Trans>Assignee</Trans>}>
          <div className="-ms-2.5 flex max-w-full items-center">
            <AssignMenu open={assigning} onOpenChange={setAssigning} />
            {team && <span className="min-w-0 truncate text-muted-foreground">{team.name}</span>}
          </div>
        </Setting>
      )}
      <Setting label={<Trans>Labels</Trans>}>
        <Labels />
      </Setting>
      <Setting label={<Trans>Priority</Trans>}>
        <Segmented
          value={c.priority}
          onChange={(priority) => changes.update({ priority })}
          items={PRIORITY_STEPS.map((p) => ({ value: p, label: text.priority[p], testId: `panel-priority-${p}` }))}
          label={t`Priority`}
          className="max-w-full flex-wrap"
          itemClassName="h-6 px-2 text-small"
        />
      </Setting>
      {c.kind === "feedback" && (
        <Setting label={<Trans>Progress · the person sees this</Trans>}>
          <Segmented
            value={c.feedback?.progress ?? "none"}
            onChange={(p) => changes.update({ feedback_progress: p === "none" ? null : p })}
            items={STEPS.map((p) => ({
              value: p,
              label: p === "none" ? t`None` : text.progress[p],
              testId: `progress-step-${p}`,
            }))}
            label={t`Progress`}
            className="max-w-full flex-wrap"
            itemClassName="h-6 px-2 text-small"
          />
        </Setting>
      )}
      {hasFields && (
        <div data-testid="fields-section">
          <ConversationFields conversationId={c.id} />
        </div>
      )}
    </Section>
  )
}
