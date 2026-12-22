import { Trans } from "@lingui/react/macro"

import { ErrorAlert } from "@/components/ErrorAlert"
import { CheckLine } from "@/components/SettingsBlocks"
import { Card } from "@/components/SettingsCard"
import { useEventText } from "@/features/settings/you/events"
import { useSaveSettings } from "@/features/settings/you/notificationQueries"
import type { NotificationSettings } from "@/lib/api"

export function FollowCard({ settings }: { settings: NotificationSettings }) {
  const save = useSaveSettings()
  const { label } = useEventText().followed_activity
  return (
    <Card
      title={<Trans>Follow conversations automatically</Trans>}
      text={<Trans>What reaches you from them is set under “{label}”.</Trans>}
      foot={
        <p>
          <Trans>Applies at once; earlier conversations stay as they are.</Trans>
        </p>
      }
    >
      <CheckLine
        id="follow-on-reply"
        title={<Trans>When I reply or write a note</Trans>}
        checked={settings.follow_on_reply}
        onChange={(on) => save.mutate({ follow_on_reply: on })}
      />
      <CheckLine
        id="follow-on-mention"
        title={<Trans>When someone mentions me in a note</Trans>}
        checked={settings.follow_on_mention}
        onChange={(on) => save.mutate({ follow_on_mention: on })}
      />
      <ErrorAlert error={save.error} />
    </Card>
  )
}
