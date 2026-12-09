import { Trans, useLingui } from "@lingui/react/macro"

import { Side } from "@/components/Side"
import { Button } from "@/components/ui/button"
import { EntryState } from "@/features/changelog/text"
import type { ChangelogEntry } from "@/lib/api"
import { formatDateTime } from "@/lib/format"
import { memberName, useMemberMap } from "@/lib/workspace"

export function EntryPublish({
  entry,
  may,
  onSchedule,
  onUnschedule,
  onUnpublish,
}: {
  entry: ChangelogEntry
  may: boolean
  onSchedule: () => void
  onUnschedule: () => void
  onUnpublish: () => void
}) {
  const { i18n } = useLingui()
  const members = useMemberMap()
  const by = entry.scheduled_by_member_id ? members.get(entry.scheduled_by_member_id) : undefined
  const at = entry.state === "published" ? entry.published_at : entry.publish_at
  return (
    <Side title={<Trans>Publish</Trans>}>
      <span>
        <EntryState entry={entry} />
      </span>
      {at && <p className="font-medium">{formatDateTime(at, i18n.locale)}</p>}
      {entry.state === "scheduled" && by && (
        <p className="text-xs text-muted-foreground">
          <Trans>Scheduled by {memberName(by)}.</Trans>
        </p>
      )}
      {may && entry.state !== "published" && (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={onSchedule}>
            {entry.state === "scheduled" ? <Trans>Change the time</Trans> : <Trans>Schedule</Trans>}
          </Button>
          {entry.state === "scheduled" && (
            <Button variant="ghost" size="sm" className="text-late" onClick={onUnschedule}>
              <Trans>Unschedule</Trans>
            </Button>
          )}
        </div>
      )}
      {may && entry.state === "published" && (
        <Button variant="ghost" size="sm" className="-ms-2 self-start text-late" onClick={onUnpublish}>
          <Trans>Unpublish</Trans>
        </Button>
      )}
    </Side>
  )
}
