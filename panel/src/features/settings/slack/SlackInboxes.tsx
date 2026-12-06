import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PickSelect } from "@/components/PickSelect"
import { SettingsPart } from "@/components/SettingsPart"
import { PickField, SwitchField } from "@/features/settings/inputs"
import { Loaded } from "@/features/settings/Loaded"
import { useInboxSlack, useSetInboxSlack, useSlackChannels } from "@/features/settings/slack/queries"
import type { InboxSlackUpdate } from "@/lib/api"
import { useInboxes } from "@/lib/workspace"

const NONE = "none"

function InboxChannels({ id }: { id: string }) {
  const { t } = useLingui()
  const settings = useInboxSlack(id, true)
  const channels = useSlackChannels(true)
  const set = useSetInboxSlack(id)
  const options = [
    [NONE, t`None`] as const,
    ...(channels.data ?? []).map((c) => [c.id, c.private ? t`${c.name} (private)` : `#${c.name}`] as const),
  ]
  return (
    <>
      <Loaded query={settings}>
        {(s) => {
          const save = (body: InboxSlackUpdate) =>
            set.mutate({
              new_conversations_channel_id: s.new_conversations_channel_id ?? null,
              mentions_channel_id: s.mentions_channel_id ?? null,
              include_content: s.include_content,
              sla_channel_id: s.sla_channel_id ?? null,
              sla_warnings: s.sla_warnings,
              ...body,
            })
          const channel = (v: string) => (v === NONE ? null : v)
          return (
            <>
              <PickField
                id="slack-new"
                label={<Trans>New conversations</Trans>}
                value={s.new_conversations_channel_id ?? NONE}
                options={options}
                disabled={set.isPending}
                onChange={(v) => save({ new_conversations_channel_id: channel(v) })}
              />
              <PickField
                id="slack-mentions"
                label={<Trans>Mentions</Trans>}
                value={s.mentions_channel_id ?? NONE}
                options={options}
                disabled={set.isPending}
                onChange={(v) => save({ mentions_channel_id: channel(v) })}
              />
              <PickField
                id="slack-sla"
                label={<Trans>SLA breaches</Trans>}
                value={s.sla_channel_id ?? NONE}
                options={options}
                disabled={set.isPending}
                onChange={(v) => save({ sla_channel_id: channel(v) })}
              />
              {s.sla_channel_id && (
                <SwitchField
                  id="slack-sla-warnings"
                  label={<Trans>Also post warnings</Trans>}
                  checked={s.sla_warnings}
                  disabled={set.isPending}
                  onChange={(on) => save({ sla_warnings: on })}
                />
              )}
              <SwitchField
                id="slack-content"
                label={<Trans>Include the start of the message</Trans>}
                hint={
                  <Trans>
                    Off, a post carries only the subject, the contact's name and a link. On, it also carries the first
                    300 characters of the message or note, which then leave Yuva for Slack.
                  </Trans>
                }
                checked={s.include_content}
                disabled={set.isPending}
                onChange={(on) => save({ include_content: on })}
              />
            </>
          )
        }}
      </Loaded>
      <ErrorAlert error={channels.error ?? set.error} />
    </>
  )
}

export function SlackInboxes() {
  const { t } = useLingui()
  const inboxes = useInboxes().data ?? []
  const [picked, setPicked] = useState("")
  const id = picked || inboxes[0]?.id
  if (!id) return null
  return (
    <SettingsPart
      title={<Trans>Inboxes</Trans>}
      text={
        <Trans>
          Only channels the Yuva bot is a member of are listed. In Slack, invite it with /invite and the bot's name.
        </Trans>
      }
    >
      {inboxes.length > 1 && (
        <PickSelect label={t`Inbox`} value={id} options={inboxes.map((i) => [i.id, i.name])} onChange={setPicked} />
      )}
      <InboxChannels key={id} id={id} />
    </SettingsPart>
  )
}
