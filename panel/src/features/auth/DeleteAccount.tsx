import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { Button } from "@/components/ui/button"
import { TypedConfirm } from "@/features/settings/TypedConfirm"
import { api, ApiError, setWorkspace, unwrap } from "@/lib/api"
import { meKey } from "@/lib/session"

export function DeleteAccount({
  email,
  redirect = "/sign-in",
  description,
  disabled,
}: {
  email: string
  redirect?: string
  description?: React.ReactNode
  disabled?: boolean
}) {
  const { t } = useLingui()
  const qc = useQueryClient()
  const { replace } = useRouter()
  const [open, setOpen] = useState(false)
  const remove = useMutation({
    mutationFn: () => unwrap(api.DELETE("/v1/me", { body: { email } })),
    onSuccess: () => {
      setWorkspace(null)
      qc.clear()
      qc.setQueryData(meKey, null)
      void replace(redirect, { block: false })
    },
  })
  const lastOwner = remove.error instanceof ApiError && remove.error.code === "last_owner"
  return (
    <>
      <Button
        type="button"
        variant="destructive"
        className="self-start"
        disabled={disabled}
        onClick={() => {
          remove.reset()
          setOpen(true)
        }}
      >
        <Trans>Delete my account</Trans>
      </Button>
      {open && (
        <TypedConfirm
          title={<Trans>Delete your account?</Trans>}
          description={
            description ?? (
              <Trans>
                You leave every workspace and lose your sign-ins, passkeys and notifications. Messages you wrote stay in
                their conversations, shown as from a deleted member. Your personal mailboxes stay with the workspace,
                unread, until an owner or admin hands them to someone or deletes them. This cannot be undone.
              </Trans>
            )
          }
          label={<Trans>Type your e-mail address to confirm</Trans>}
          expected={email}
          confirm={<Trans>Delete my account</Trans>}
          busy={remove.isPending}
          error={
            lastOwner
              ? t`You are the only owner of a workspace. Make someone else an owner there, or delete that workspace, before you delete your account.`
              : remove.error
          }
          onConfirm={() => remove.mutate()}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  )
}
