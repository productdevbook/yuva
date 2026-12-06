import { Trans } from "@lingui/react/macro"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Item, ItemActions, ItemContent } from "@/components/ui/item"
import { firstName } from "@/features/conversation/actions"
import type { Colleagues } from "@/features/conversation/useColleagues"

export function Collision({ colleagues: { beatenBy, mate, claim, leave } }: { colleagues: Colleagues }) {
  const name = firstName(beatenBy ?? mate?.name ?? "")
  if (beatenBy)
    return (
      <Alert role="status">
        <AlertTitle>
          <Trans>{name} replied before you.</Trans>
        </AlertTitle>
        <AlertDescription>
          <Trans>Your draft is still here; send it as well or clear it.</Trans>
        </AlertDescription>
      </Alert>
    )
  if (!mate) return null
  return (
    <Item size="xs" role="status" className="px-0">
      <ItemContent>
        {mate.typing ? <Trans>{name} is typing a reply too.</Trans> : <Trans>{name} is looking at this too.</Trans>}
      </ItemContent>
      <ItemActions>
        <Button variant="outline" size="xs" onClick={claim}>
          <Trans>I'll reply</Trans>
        </Button>
        <Button variant="ghost" size="xs" onClick={leave}>
          <Trans>Leave it to {name}</Trans>
        </Button>
      </ItemActions>
    </Item>
  )
}
