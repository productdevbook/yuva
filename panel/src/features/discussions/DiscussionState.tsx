import { Trans } from "@lingui/react/macro"
import { CircleCheckIcon, CircleDotIcon, EyeOffIcon, HourglassIcon, LockIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import type { Discussion, DiscussionPost } from "@/lib/api"

export function PostState({ state }: { state: DiscussionPost["state"] }) {
  if (state === "published") return null
  return (
    <Badge variant="outline">
      {state === "pending" ? <HourglassIcon className="text-warn" /> : <EyeOffIcon />}
      {state === "pending" ? <Trans>Waiting for approval</Trans> : <Trans>Hidden</Trans>}
    </Badge>
  )
}

export function DiscussionState({ d }: { d: Discussion }) {
  if (d.state !== "published") return <PostState state={d.state} />
  if (d.kind !== "idea" && d.answer_post_id)
    return (
      <Badge variant="outline">
        <CircleCheckIcon className="text-good" />
        <Trans>Answered</Trans>
      </Badge>
    )
  if (d.locked)
    return (
      <Badge variant="outline">
        <LockIcon />
        <Trans>Locked</Trans>
      </Badge>
    )
  if (d.kind === "idea") return null
  return (
    <Badge variant="outline">
      <CircleDotIcon className="text-warn" />
      <Trans>Unanswered</Trans>
    </Badge>
  )
}
