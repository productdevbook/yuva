import { Trans, useLingui } from "@lingui/react/macro"

import { Side } from "@/components/Side"
import { Checkbox } from "@/components/ui/checkbox"
import { useMigrationNotify } from "@/features/migrations/queries"
import { ApiError, type Migration } from "@/lib/api"
import { useErrorText } from "@/lib/errors"
import { useSession } from "@/lib/session"

const ENDED: Migration["state"][] = ["completed", "cancelled", "removing", "removed"]

export function NotifyMe({ m }: { m: Migration }) {
  const { t } = useLingui()
  const errorText = useErrorText()
  const me = useSession().membership.member_id
  const notify = useMigrationNotify(m.id)
  if (ENDED.includes(m.state) || !m.notify_member_ids) return null
  const on = m.notify_member_ids.includes(me)
  const error = notify.error
  const code = error instanceof ApiError ? error.code : undefined
  const message =
    code === "notify_address_is_source"
      ? t`Your address is the mailbox being copied; the mail would land there.`
      : code === "migration_state"
        ? t`This import has ended, so there is nothing left to tell you.`
        : code === "member_session_required"
          ? t`Only a member signed in as themselves can choose this; API keys and connected apps cannot.`
          : error
            ? errorText(error)
            : ""
  return (
    <Side title={<Trans>Tell me</Trans>}>
      <label className="flex items-start gap-2.5">
        <Checkbox
          className="mt-0.5"
          checked={on}
          disabled={notify.isPending}
          onCheckedChange={(next) => notify.mutate(next === true)}
        />
        <span className="flex flex-col gap-0.5">
          <Trans>E-mail me when the copy ends or needs attention</Trans>
          <span className="text-xs text-muted-foreground">
            <Trans>Sent to your sign-in address. Each owner and admin chooses for themselves.</Trans>
          </span>
        </span>
      </label>
      {message && (
        <p role="alert" className="text-late">
          {message}
        </p>
      )}
    </Side>
  )
}
