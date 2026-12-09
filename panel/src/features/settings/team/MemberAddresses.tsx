import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useQuery } from "@tanstack/react-query"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { AddressState } from "@/features/settings/AddressState"
import { Card, CardRow } from "@/components/SettingsCard"
import { useChange } from "@/features/settings/queries"
import { api, unwrap, type Member } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"

export function MemberAddresses({ member }: { member: Member }) {
  const { t } = useLingui()
  const { workspaceId: ws } = useSession()
  const memberId = member.id
  const first = (member.name || member.email).split(" ")[0]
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
    <Card
      title={<Trans>Sender addresses</Trans>}
      text={<Trans>The addresses {first} can choose in the From field.</Trans>}
      rows={
        <div role="list" aria-label={t`Sender addresses`} className="border-t">
          {(list.data ?? []).map((a) => {
            const address = a.address
            const waiting = !a.verified && a.verification === "approval"
            return (
              <CardRow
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
          {(list.error || approve.error) && (
            <div className="border-t px-4 py-3">
              <ErrorAlert error={list.error ?? approve.error} />
            </div>
          )}
        </div>
      }
      foot={
        <p>
          <Trans>{first} adds addresses in their own account; you only approve those waiting for approval.</Trans>
        </p>
      }
    />
  )
}
