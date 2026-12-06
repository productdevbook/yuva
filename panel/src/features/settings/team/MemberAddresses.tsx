import { Trans, useLingui } from "@lingui/react/macro"
import { useQuery } from "@tanstack/react-query"

import { ErrorAlert } from "@/components/ErrorAlert"
import { SelectList } from "@/components/SelectList"
import { SettingsPart } from "@/components/SettingsPart"
import { Button } from "@/components/ui/button"
import { AddressState } from "@/features/settings/AddressState"
import { useChange } from "@/features/settings/queries"
import { api, unwrap, type Member } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"

export function MemberAddresses({ member }: { member: Member }) {
  const { t } = useLingui()
  const { workspaceId: ws } = useSession()
  const memberId = member.id
  const name = member.name || member.email
  const key = keys.memberAddresses(ws, memberId)
  const list = useQuery({
    queryKey: key,
    queryFn: () =>
      unwrap(api.GET("/v1/members/{memberId}/addresses", { params: { path: { memberId } } })).then((r) => r.items),
  })
  const approve = useChange(
    (memberAddressId: string) =>
      unwrap(
        api.POST("/v1/members/{memberId}/addresses/{memberAddressId}/approve", {
          params: { path: { memberId, memberAddressId } },
        })
      ),
    key
  )
  if (!list.error && !list.data?.length) return null
  return (
    <SettingsPart
      title={<Trans>Addresses to send from</Trans>}
      text={<Trans>Addresses {name} added to send mail from. Those waiting for approval need an owner or admin.</Trans>}
    >
      <SelectList
        label={t`Addresses to send from`}
        keys={false}
        rows={(list.data ?? []).map((a) => {
          const address = a.address
          return {
            id: a.id,
            name: address,
            end: (
              <>
                <AddressState address={a} />
                {!a.verified && a.verification === "approval" && (
                  <Button
                    size="sm"
                    disabled={approve.isPending}
                    aria-label={t`Approve ${address}`}
                    onClick={() => approve.mutate(a.id, { onSuccess: () => toast(t`Address approved`) })}
                  >
                    <Trans>Approve</Trans>
                  </Button>
                )}
              </>
            ),
          }
        })}
      />
      <ErrorAlert error={list.error ?? approve.error} />
    </SettingsPart>
  )
}
