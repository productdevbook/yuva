import { Trans } from "@lingui/react/macro"
import { CalendarClockIcon, TriangleAlertIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { useFailureText } from "@/features/changelog/text"
import { Callout } from "@/features/public/Callout"
import { host } from "@/features/public/kinds"
import type { Changelog, ChangelogEntry } from "@/lib/api"

export function EntryNotices({
  changelog,
  entry,
  may,
  at,
  onSchedule,
  onPublish,
}: {
  changelog: Changelog
  entry: ChangelogEntry
  may: boolean
  at: string
  onSchedule: () => void
  onPublish: () => void
}) {
  const failure = useFailureText()
  const scheduled = entry.state === "scheduled"
  const where = host(changelog.url)
  return (
    <>
      {!may && scheduled && (
        <Callout tone="plain" icon={<CalendarClockIcon />} title={<Trans>This post is scheduled.</Trans>}>
          <Trans>A member who may publish changes it.</Trans>
        </Callout>
      )}
      {entry.schedule_failed && (
        <Callout
          tone="late"
          icon={<TriangleAlertIcon />}
          title={<Trans>Publishing on schedule failed</Trans>}
          actions={
            may && (
              <>
                <Button variant="outline" size="sm" onClick={onSchedule}>
                  <Trans>Schedule again</Trans>
                </Button>
                <Button size="sm" onClick={onPublish}>
                  <Trans>Publish now</Trans>
                </Button>
              </>
            )
          }
        >
          {failure[entry.schedule_failed.reason]} <Trans>It is still a draft and nobody has seen it.</Trans>
        </Callout>
      )}
      {may && scheduled && at && (
        <Callout tone="plain" icon={<CalendarClockIcon />} title={<Trans>Goes public by itself on {at}.</Trans>}>
          <Trans>Readers see it on {where}, and as new in web chat and the apps.</Trans>
        </Callout>
      )}
    </>
  )
}
