import { Trans } from "@lingui/react/macro"
import { Link } from "@hamur/adapter-react"

import { PanelDialog } from "@/components/PanelDialog"
import { Button } from "@/components/ui/button"
import { DialogFooter } from "@/components/ui/dialog"
import { Item, ItemContent, ItemDescription, ItemGroup } from "@/components/ui/item"
import { useInboxLink } from "@/features/inbox/address"
import type { ConversationBulkFailure, ConversationListItem } from "@/lib/api"
import { useCustomFields } from "@/lib/workspace"

function Reason({ failure }: { failure: ConversationBulkFailure }) {
  const fields = useCustomFields("conversation").data
  const name = fields?.find((f) => f.key === failure.field)?.name ?? failure.field
  if (failure.code === "field_required") return <Trans>Needs “{name}” before it can close</Trans>
  if (failure.code === "field_invalid") return <Trans>“{name}” holds a value that does not fit</Trans>
  if (failure.code === "no_email_channel") return <Trans>That inbox has no e-mail channel</Trans>
  if (failure.code === "purpose_mismatch") return <Trans>Only e-mail can go to a mail inbox</Trans>
  if (failure.code === "team_access") return <Trans>This team has no access to the inbox</Trans>
  if (failure.code === "forbidden") return <Trans>It is in another member’s personal mailbox</Trans>
  if (failure.code === "not_found") return <Trans>You cannot see it any more</Trans>
  return failure.detail ?? failure.code
}

export function BulkFailures({
  failures,
  rows,
  onClose,
}: {
  failures: ConversationBulkFailure[]
  rows: ConversationListItem[]
  onClose: () => void
}) {
  const inboxLink = useInboxLink()
  const refused = failures.length
  return (
    <PanelDialog title={<Trans>{refused} could not be changed</Trans>} onClose={onClose}>
      <ItemGroup className="max-h-80 gap-1! overflow-y-auto">
        {failures.map((f) => {
          const row = rows.find((c) => c.id === f.id)
          return (
            <Item key={f.id} size="xs" render={<Link to={inboxLink({}, f.id)} onClick={onClose} />}>
              <ItemContent className="min-w-0">
                <span className="truncate font-medium">
                  {row?.subject || row?.contact.name || row?.last_message?.text || <Trans>No subject</Trans>}
                </span>
                <ItemDescription>
                  <Reason failure={f} />
                </ItemDescription>
              </ItemContent>
            </Item>
          )
        })}
      </ItemGroup>
      <DialogFooter>
        <Button onClick={onClose}>
          <Trans>Close</Trans>
        </Button>
      </DialogFooter>
    </PanelDialog>
  )
}
