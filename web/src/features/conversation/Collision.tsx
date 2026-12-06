import { Trans, useLingui } from "@lingui/react/macro"

import { keyLabel, SHORTCUTS } from "@/components/common/shortcuts"
import { Button } from "@/components/ui/button"
import { firstName } from "@/features/conversation/actions"
import type { Colleagues } from "@/features/conversation/useColleagues"

const line = "m-0 pb-2 text-small text-fg2"

export function Collision({ colleagues: { beatenBy, mate, claim, leave } }: { colleagues: Colleagues }) {
  const { t } = useLingui()
  const name = firstName(beatenBy ?? mate?.name ?? "")
  const replyKey = keyLabel(SHORTCUTS.reply).join("")
  const leaveKey = keyLabel(SHORTCUTS.leave).join("")
  if (beatenBy)
    return (
      <p role="status" className={line} data-testid="beaten">
        <b className="font-medium text-foreground">
          <Trans>{name} replied before you.</Trans>
        </b>{" "}
        <Trans>Your draft is still here; send it as well or clear it.</Trans>
      </p>
    )
  if (!mate) return null
  return (
    <div role="status" className="flex flex-wrap items-center gap-1 pb-2 text-small" data-testid="collision">
      <span className="min-w-0 flex-1 truncate">
        {mate.typing ? <Trans>{name} is typing a reply too.</Trans> : <Trans>{name} is looking at this too.</Trans>}
      </span>
      <Button variant="plain" size="bar" onClick={claim} title={t`I'll reply (${replyKey})`}>
        <Trans>I'll reply</Trans>
      </Button>
      <Button variant="plain" size="bar" onClick={leave} title={t`Leave it to ${name} (${leaveKey})`}>
        <Trans>Leave it to {name}</Trans>
      </Button>
    </div>
  )
}
