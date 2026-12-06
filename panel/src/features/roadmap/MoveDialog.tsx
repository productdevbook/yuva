import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { PickSelect } from "@/components/PickSelect"
import { Textarea } from "@/components/ui/textarea"
import { useLinked } from "@/features/linked/queries"
import { LinkField, LinkForm } from "@/features/linking/LinkForm"
import { PROGRESS, useMoveIdea } from "@/features/roadmap/queries"
import type { Discussion, IdeaStage } from "@/lib/api"
import { IDEA_STAGES, useEnumText } from "@/lib/enums"
import { toast } from "@/lib/toast"

function Effect({ idea, to }: { idea: Discussion; to: IdeaStage }) {
  const text = useEnumText()
  const list = useLinked({ kind: "idea", id: idea.id })
  const items = list.data?.pages.flatMap((p) => p.items) ?? []
  const linked = idea.linked_count ?? 0
  const target = PROGRESS[to]
  if (!target) return <Trans>The progress of the linked feedback does not change. Linked feedback: {linked}</Trans>
  const progress = text.progress[target]
  const same = items.filter((c) => c.feedback?.progress === target).length
  const gets = linked - same
  return (
    <Trans>
      Linked feedback that gets the progress {progress}: {gets} of {linked}.
    </Trans>
  )
}

export function MoveDialog({
  idea,
  to: initial,
  onClose,
  onMoved,
}: {
  idea: Discussion
  to: IdeaStage
  onClose: () => void
  onMoved: (stage: IdeaStage) => void
}) {
  const { t } = useLingui()
  const text = useEnumText()
  const move = useMoveIdea(idea.id)
  const [to, setTo] = useState(initial)
  const [comment, setComment] = useState("")
  const { title } = idea
  const stage = text.stage[to]
  return (
    <LinkForm
      title={<Trans>Move “{title}”</Trans>}
      description={!!idea.linked_count && <Effect idea={idea} to={to} />}
      submit={<Trans>Move</Trans>}
      busy={move.isPending}
      ready={to !== idea.stage}
      error={move.error}
      onSubmit={() =>
        move.mutate(
          { stage: to, comment: comment.trim() || undefined },
          {
            onSuccess: () => {
              toast(t`Moved to ${stage}`)
              onMoved(to)
            },
          }
        )
      }
      onClose={onClose}
    >
      <LinkField id="move-stage" label={<Trans>Stage</Trans>}>
        <PickSelect
          id="move-stage"
          value={to}
          options={IDEA_STAGES.map((s) => [s, text.stage[s]])}
          onChange={(s) => setTo(s as IdeaStage)}
        />
      </LinkField>
      <LinkField
        id="move-comment"
        label={<Trans>Tell the people who follow it</Trans>}
        hint={<Trans>Optional. Posted as your public reply on the idea. Markdown works.</Trans>}
      >
        <Textarea
          id="move-comment"
          maxLength={20000}
          className="max-h-64"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
        />
      </LinkField>
    </LinkForm>
  )
}
