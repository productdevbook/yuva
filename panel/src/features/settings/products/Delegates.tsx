import { Trans, useLingui } from "@lingui/react/macro"
import { useQuery } from "@tanstack/react-query"
import { useState } from "react"

import { PickSelect } from "@/components/PickSelect"
import { SelectList } from "@/components/SelectList"
import { Card } from "@/components/SettingsCard"
import { Button } from "@/components/ui/button"
import { ErrorAlert } from "@/components/ErrorAlert"
import { LinkForm } from "@/features/linking/LinkForm"
import { PickField } from "@/features/settings/inputs"
import { Loaded } from "@/features/settings/Loaded"
import { useChange } from "@/features/settings/queries"
import { api, unwrap, type Inbox, type MailboxDelegateAccess } from "@/lib/api"
import { formatRelative } from "@/lib/format"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { memberName, useMembers } from "@/lib/workspace"

export function Delegates({ inbox }: { inbox: Inbox }) {
  const { t, i18n } = useLingui()
  const { workspaceId: ws } = useSession()
  const members = useMembers().data ?? []
  const key = keys.delegates(ws, inbox.id)
  const [adding, setAdding] = useState(false)
  const [member, setMember] = useState("")
  const [access, setAccess] = useState<MailboxDelegateAccess>("read")
  const list = useQuery({
    queryKey: key,
    queryFn: () =>
      unwrap(api.GET("/v1/inboxes/{inboxId}/delegates", { params: { path: { inboxId: inbox.id } } })).then(
        (r) => r.items
      ),
  })
  const give = useChange(
    (v: { memberId: string; access: MailboxDelegateAccess }) =>
      unwrap(
        api.PUT("/v1/inboxes/{inboxId}/delegates/{memberId}", {
          params: { path: { inboxId: inbox.id, memberId: v.memberId } },
          body: { access: v.access },
        })
      ),
    key
  )
  const remove = useChange(
    (memberId: string) =>
      unwrap(
        api.DELETE("/v1/inboxes/{inboxId}/delegates/{memberId}", { params: { path: { inboxId: inbox.id, memberId } } })
      ),
    key
  )
  const options: [MailboxDelegateAccess, string][] = [
    ["read", t({ message: "Read", context: "mailbox access" })],
    ["send", t`Read and send`],
  ]
  const taken = [inbox.owner_member_id, ...(list.data ?? []).map((d) => d.member_id)]
  return (
    <Card
      title={<Trans>Delegates</Trans>}
      text={
        <>
          <Trans>
            Members you let into this mailbox. They can read it, or read and send mail on your behalf. They never change
            its settings, filters or migrations.
          </Trans>{" "}
          <Trans>Those who may send can also set its out-of-office message.</Trans>
        </>
      }
    >
      <Loaded query={list} empty={<Trans>Nobody else reads this mailbox.</Trans>}>
        {(rows) => (
          <SelectList
            label={t`Delegates`}
            rows={rows.map((d) => {
              const person = d.name || d.email
              return {
                id: d.member_id,
                name: person,
                text: `${d.email} · ${formatRelative(d.created_at, i18n.locale)}`,
                end: (
                  <span className="w-40 shrink-0">
                    <PickSelect
                      label={t`Access of ${person}`}
                      value={d.access}
                      options={options}
                      disabled={give.isPending}
                      onChange={(v) => give.mutate({ memberId: d.member_id, access: v as MailboxDelegateAccess })}
                    />
                  </span>
                ),
              }
            })}
            remove={{
              label: t`Remove`,
              description: <Trans>They stop reading this mailbox at once.</Trans>,
              run: remove.mutateAsync,
            }}
          />
        )}
      </Loaded>
      {!adding && <ErrorAlert error={give.error} />}
      <Button variant="outline" className="self-start" onClick={() => setAdding(true)}>
        <Trans>Add a member</Trans>
      </Button>
      {adding && (
        <LinkForm
          title={<Trans>Add a member</Trans>}
          submit={<Trans>Add</Trans>}
          busy={give.isPending}
          ready={!!member}
          error={give.error}
          onSubmit={() =>
            give.mutate(
              { memberId: member, access },
              {
                onSuccess: () => {
                  setMember("")
                  setAdding(false)
                },
              }
            )
          }
          onClose={() => setAdding(false)}
        >
          <PickField
            id="delegate-member"
            label={<Trans>Member</Trans>}
            placeholder={t`Pick a member`}
            value={member}
            options={members.filter((m) => !taken.includes(m.id)).map((m) => [m.id, memberName(m)] as const)}
            onChange={setMember}
          />
          <PickField
            id="delegate-access"
            label={<Trans>Access</Trans>}
            value={access}
            options={options}
            onChange={setAccess}
          />
        </LinkForm>
      )}
    </Card>
  )
}
