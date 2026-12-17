import { Trans } from "@lingui/react/macro"
import { UserPlusIcon } from "lucide-react"
import { Navigate, useRoute } from "@hamur/adapter-react"

import { LinkButton } from "@/components/LinkButton"
import { RowSkeletons } from "@/components/RowSkeletons"
import { ProductMembers } from "@/features/settings/products/ProductMembers"
import { SetupFrame, StepBox } from "@/features/setup/SetupFrame"
import { useSession } from "@/lib/session"
import { useInboxes } from "@/lib/workspace"

export function TeamStep() {
  const { inboxId, channelId } = useRoute("setup-inboxId-channelId-team").params
  const { canManage } = useSession()
  const inboxes = useInboxes()
  const inbox = inboxes.data?.find((i) => i.id === inboxId)
  const settings = `/settings/inboxes/${inboxId}/channels/${channelId}`
  if (inboxes.isPending) return <RowSkeletons count={4} />
  if (!inbox) return <Navigate to="/settings/products" replace />
  return (
    <SetupFrame
      step="team"
      later
      exit={settings}
      title={<Trans>Who replies to {inbox.name}?</Trans>}
      text={<Trans>Choose who answers this product's conversations, or invite new people.</Trans>}
    >
      <StepBox
        foot={
          <>
            {canManage && (
              <LinkButton variant="outline" to="/team/invites" className="me-auto">
                <UserPlusIcon data-icon="inline-start" />
                <Trans>Invite people</Trans>
              </LinkButton>
            )}
            <LinkButton variant="outline" to={`/setup/${inboxId}/${channelId}`}>
              <Trans>Back</Trans>
            </LinkButton>
            <LinkButton to="/">
              <Trans>Finish</Trans>
            </LinkButton>
          </>
        }
      >
        <ProductMembers inbox={inbox} />
      </StepBox>
    </SetupFrame>
  )
}
