import { useLingui } from "@lingui/react/macro"

import { useNumber } from "@/features/broadcasts/numbers"
import {
  useDeleteMigration,
  useFinishMigration,
  useMigrationStep,
  usePresets,
  useRemoveHistory,
} from "@/features/migrations/queries"
import { isHelpdesk } from "@/features/migrations/text"
import type { Migration } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"

export function useMigrationConfirms(m: Migration) {
  const { t } = useLingui()
  const num = useNumber()
  const [confirm, dialog] = useConfirm()
  const cancel = useMigrationStep(m.id, "cancel")
  const finish = useFinishMigration(m.id)
  const remove = useRemoveHistory(m.id)
  const del = useDeleteMigration(m.id)
  const removable = m.removable_conversations ?? 0
  const count = num(removable)
  const address = m.source_address
  const provider = usePresets().data?.find((p) => p.id === m.preset)?.name ?? ""
  const desk = isHelpdesk(m.source) && provider !== ""
  return {
    dialog,
    error: cancel.error ?? finish.error ?? remove.error ?? del.error,
    pending: cancel.isPending || finish.isPending || remove.isPending || del.isPending,
    finish: () =>
      confirm({
        title: t`Finish the migration?`,
        description: desk
          ? m.verified_at
            ? t`Sync stops and Yuva's token for ${provider} is deleted. What reaches only ${provider} from now on is not copied.`
            : t`No test message has reached Yuva by the new route yet. If you finish now, mail that still goes only to ${provider} is not copied. Yuva's token is deleted.`
          : m.verified_at
            ? t`Sync stops and the mailbox's credentials are deleted. Mail that reaches only the old mailbox from now on is not copied.`
            : t`No test message has reached Yuva by the new route yet. If you finish now, mail that still goes only to the old mailbox is not copied. The credentials are deleted.`,
        confirm: m.verified_at ? t`Finish` : t`Finish anyway`,
        run: () => finish.mutate(!m.verified_at),
      }),
    cancel: () =>
      confirm({
        title: desk ? t`Cancel moving from ${provider}?` : t`Cancel moving ${address}?`,
        description: desk
          ? t`It stops for good. What was imported stays, and Yuva's token is deleted. Nothing changes in ${provider}.`
          : t`It stops for good. What was imported stays, and the mailbox's credentials are deleted. Nothing changes in the mailbox.`,
        confirm: t`Cancel the migration`,
        run: () => cancel.mutate(),
      }),
    removeHistory: () =>
      confirm({
        title: t`Remove imported history?`,
        description:
          removable === 1
            ? t`1 imported conversation that nobody wrote in since is deleted with its messages and files. Conversations your team wrote in stay. Nothing changes in ${address}.`
            : t`${count} imported conversations that nobody wrote in since are deleted with their messages and files. Conversations your team wrote in stay. Nothing changes in ${address}.`,
        confirm: t`Remove history`,
        run: () => remove.mutate(removable),
      }),
    remove: () =>
      confirm({
        title: t`Delete this migration?`,
        description: t`Its settings, credentials and progress are deleted. Imported conversations stay.`,
        confirm: t`Delete`,
        run: () => del.mutate(),
      }),
  }
}
