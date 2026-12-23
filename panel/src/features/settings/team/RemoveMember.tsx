import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { FieldGroup } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { PickField } from "@/features/settings/inputs"
import { useChange } from "@/features/settings/queries"
import { api, unwrap, type MailboxOnLeave, type Member } from "@/lib/api"
import { formatBytes } from "@/lib/format"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { memberName, useAllInboxes, useMembers } from "@/lib/workspace"

const DELETE = "delete"

export function RemoveMember({ member, onClose }: { member: Member; onClose: () => void }) {
  const { t, i18n } = useLingui()
  const { replace } = useRouter()
  const { workspaceId: ws } = useSession()
  const inboxes = useAllInboxes()
  const owned = (inboxes.data ?? []).filter((i) => i.owner_member_id === member.id)
  const others = (useMembers().data ?? []).filter((m) => m.id !== member.id)
  const [to, setTo] = useState<Record<string, string>>({})
  const name = member.name || member.email
  const remove = useChange(
    () => {
      const mailboxes: MailboxOnLeave[] = owned.map((i) =>
        to[i.id] === DELETE
          ? { inbox_id: i.id, action: "delete" }
          : { inbox_id: i.id, action: "hand_over", to_member_id: to[i.id] }
      )
      return unwrap(
        api.DELETE("/v1/members/{memberId}", {
          params: { path: { memberId: member.id } },
          ...(mailboxes.length > 0 ? { body: { mailboxes } } : {}),
        })
      )
    },
    keys.members(ws),
    keys.inboxes(ws)
  )
  const ready = !!inboxes.data && owned.every((i) => to[i.id])
  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent className="gap-4 p-4">
        <AlertDialogHeader>
          <AlertDialogTitle>
            <Trans>Remove {name} from the workspace?</Trans>
          </AlertDialogTitle>
          <AlertDialogDescription>
            <Trans>
              {name} loses access at once. Their assigned conversations become unassigned and stay in the inbox.
            </Trans>
            {owned.length > 0 && (
              <>
                {" "}
                <Trans>
                  {name} owns personal mailboxes. Decide what happens to each: delete it with everything in it, or hand
                  it to another member. You do not read them either way.
                </Trans>
              </>
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {owned.length > 0 && (
          <FieldGroup>
            {owned.map((i) => (
              <PickField
                key={i.id}
                id={`mailbox-${i.id}`}
                label={i.name}
                hint={[...(i.mailbox?.addresses ?? []), formatBytes(i.mailbox?.storage_bytes ?? 0, i18n.locale)].join(
                  " · "
                )}
                value={to[i.id] ?? ""}
                placeholder={t`Choose what happens`}
                options={[
                  ...others.map((m) => {
                    const who = memberName(m)
                    return [m.id, t`Hand over to ${who}`] as const
                  }),
                  [DELETE, t`Delete with everything in it`],
                ]}
                onChange={(v) => setTo({ ...to, [i.id]: v })}
              />
            ))}
          </FieldGroup>
        )}
        <ErrorAlert error={remove.error} />
        <AlertDialogFooter>
          <AlertDialogCancel>
            <Trans>Cancel</Trans>
          </AlertDialogCancel>
          <Button
            variant="destructive"
            disabled={!ready || remove.isPending}
            onClick={() => remove.mutate(undefined, { onSuccess: () => replace("/team", { block: false }) })}
          >
            {remove.isPending && <Spinner data-icon="inline-start" />}
            <Trans>Remove member {name}</Trans>
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
