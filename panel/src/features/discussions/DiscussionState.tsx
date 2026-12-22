import { Trans } from "@lingui/react/macro"

import { Pill } from "@/components/Pill"
import type { Discussion, DiscussionPost } from "@/lib/api"

export function PostState({ state }: { state: DiscussionPost["state"] }) {
  if (state === "published") return null
  return state === "pending" ? (
    <Pill tone="warn">
      <Trans>Waiting for approval</Trans>
    </Pill>
  ) : (
    <Pill>
      <Trans>Hidden</Trans>
    </Pill>
  )
}

export function DiscussionState({ d }: { d: Discussion }) {
  if (d.state !== "published") return <PostState state={d.state} />
  if (d.kind !== "idea" && d.answer_post_id)
    return (
      <Pill tone="good">
        <Trans>Answered</Trans>
      </Pill>
    )
  if (d.locked)
    return (
      <Pill>
        <Trans>Locked</Trans>
      </Pill>
    )
  if (d.kind === "idea") return null
  return (
    <Pill tone="warn">
      <Trans>Unanswered</Trans>
    </Pill>
  )
}
