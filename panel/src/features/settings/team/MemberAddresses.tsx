import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useQuery } from "@tanstack/react-query"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { SettingLine } from "@/components/SettingRow"
import { Button } from "@/components/ui/button"
import { AddressState } from "@/features/settings/AddressState"
import { useChange } from "@/features/settings/queries"
import { api, unwrap, type Member } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"

export function useMemberAddresses(memberId: string, enabled = true) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: keys.memberAddresses(ws, memberId),
    queryFn: () =>
      unwrap(api.GET("/v1/members/{memberId}/addresses", { params: { path: { memberId } } })).then((r) => r.items),
    enabled,
  })
}

export function MemberAddresses({ member, onClose }: { member: Member; onClose: () => void }) {
  const { t } = useLingui()
  const { workspaceId: ws } = useSession()
  const memberId = member.id
  const first = (member.name || member.email).split(" ")[0]
  const list = useMemberAddresses(memberId)
  const approve = useChange(
    (memberAddressId: string) =>
      unwrap(
        api.POST("/v1/members/{memberId}/addresses/{memberAddressId}/approve", {
          params: { path: { memberId, memberAddressId } },
        })
      ),
    keys.memberAddresses(ws, memberId)
  )
  return (
    <PanelDialog
      title={<Trans>Sender addresses</Trans>}
      description={<Trans>The addresses {first} can choose in the From field.</Trans>}
      onClose={onClose}
    >
      <div role="list" aria-label={t`Sender addresses`} className="y-cd">
        {(list.data ?? []).map((a) => {
          const address = a.address
          const waiting = !a.verified && a.verification === "approval"
          return (
            <SettingLine
              key={a.id}
              title={<bdi>{address}</bdi>}
              text={
                a.verified ? (
                  <Plural
                    value={a.usable_channel_ids.length}
                    _0="No channel can send from it yet"
                    one="Usable in # channel"
                    other="Usable in # channels"
                  />
                ) : waiting ? (
                  <Trans>Mail to this domain lands in a shared inbox, so no code was sent.</Trans>
                ) : undefined
              }
              end={
                <>
                  <AddressState address={a} />
                  {waiting && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={approve.isPending}
                      aria-label={t`Approve ${address}`}
                      onClick={() => approve.mutate(a.id)}
                    >
                      <Trans>Approve</Trans>
                    </Button>
                  )}
                </>
              }
            />
          )
        })}
      </div>
      <ErrorAlert error={list.error ?? approve.error} />
      <p className="y-s13 y-q y-mt12">
        <Trans>{first} adds addresses in their own account; you only approve those waiting for approval.</Trans>
      </p>
    </PanelDialog>
  )
}
