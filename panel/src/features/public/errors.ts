import { useLingui } from "@lingui/react/macro"

import { ApiError } from "@/lib/api"
import { useErrorText } from "@/lib/errors"

export function usePublicError() {
  const { t } = useLingui()
  const base = useErrorText()
  return (err: unknown) => {
    if (!err) return undefined
    if (err instanceof ApiError) {
      const text: Record<string, string> = {
        slug_taken: t`Another page already uses this address, now or before.`,
        status_page_exists: t`This inbox already has a status page.`,
        help_center_exists: t`This inbox already has a help center.`,
        changelog_exists: t`This inbox already has a changelog.`,
        roadmap_board_exists: t`This inbox already has a roadmap board.`,
        locale_not_offered: t`The page does not offer this language. Add it in the settings first.`,
        version_conflict: t`Someone saved this text in the meantime.`,
        last_translation: t`This is the only text left. Delete the whole item instead.`,
        no_default_translation: t`Write the entry in the main language before publishing.`,
        too_many_scheduled: t`A changelog holds at most 50 scheduled entries.`,
        entry_scheduled: t`This entry is scheduled. A member who may publish does it.`,
        import_running: t`An import is already running in this help center.`,
        source_not_connected: t`This migration is no longer signed in to Zendesk. Start a new one in Moving to Yuva.`,
        source_mismatch: t`This migration is not a Zendesk migration.`,
        help_off: t`Help centers are turned off on this server.`,
        member_session_required: t`Only owners and admins can do this.`,
        rate_limited: t`Too many requests. Wait a moment and try again.`,
        hosted_limit: t`This workspace has as many of these as the server allows. Delete old ones first.`,
      }
      if (err.code && text[err.code]) return text[err.code]
    }
    return base(err)
  }
}
