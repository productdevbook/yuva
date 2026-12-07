import { Trans, useLingui } from "@lingui/react/macro"
import { useQuery } from "@tanstack/react-query"

import { ErrorAlert } from "@/components/ErrorAlert"
import { SettingRow } from "@/components/SettingRow"
import { SettingsPart } from "@/components/SettingsPart"
import { useChange } from "@/features/settings/queries"
import { api, unwrap, type Member, type MemberAddress } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"

function useAddressState() {
  const { t } = useLingui()
  return (a: MemberAddress) =>
    a.verified
      ? t`Verified, mail can be sent from it.`
      : a.verification === "approval"
        ? t`Waiting for an owner or admin to approve it.`
        : t`Waiting for the member to enter the code sent to it.`
}

export function MemberAddresses({ member }: { member: Member }) {
  const { t } = useLingui()
  const { workspaceId: ws } = useSession()
  const state = useAddressState()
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
  return (
    <SettingsPart
      rows
      title={<Trans>Sender addresses</Trans>}
      text={
        <Trans>
          Addresses {name} added to send mail from. Approving one takes effect at once; an owner or admin approves.
        </Trans>
      }
    >
      {list.data?.length === 0 && (
        <SettingRow
          name={<Trans>Addresses</Trans>}
          description={<Trans>{name} has not added an address to send from.</Trans>}
          empty={t`None`}
        />
      )}
      {(list.data ?? []).map((a) => (
        <SettingRow
          key={a.id}
          name={<bdi>{a.address}</bdi>}
          description={state(a)}
          flash={a.verified}
          action={
            !a.verified && a.verification === "approval"
              ? {
                  label: <Trans>Approve</Trans>,
                  disabled: approve.isPending,
                  onClick: () => approve.mutate(a.id),
                }
              : undefined
          }
        />
      ))}
      <ErrorAlert error={list.error ?? approve.error} />
    </SettingsPart>
  )
}
