import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PickSelect } from "@/components/PickSelect"
import { SaveCard } from "@/components/SettingsCard"
import { CheckLine } from "@/components/SettingsBlocks"
import { SlackPreview } from "@/features/settings/slack/SlackPreview"
import { useInboxSlack, useSetInboxSlack, useSlackChannels } from "@/features/settings/slack/queries"
import type { InboxSlackUpdate } from "@/lib/api"
import type { components } from "@/lib/schema.gen"
import { useInboxes } from "@/lib/workspace"

const NONE = "none"

type InboxSlack = components["schemas"]["InboxSlack"]

function Pick({
  id,
  label,
  hint,
  value,
  options,
  onChange,
}: {
  id: string
  label: React.ReactNode
  hint: React.ReactNode
  value: string
  options: [string, string][]
  onChange: (v: string) => void
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-[13px] font-medium">
        {label}
      </label>
      <PickSelect id={id} value={value} options={options} onChange={onChange} />
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  )
}

const fromSaved = (s: InboxSlack): InboxSlackUpdate => ({
  new_conversations_channel_id: s.new_conversations_channel_id ?? null,
  mentions_channel_id: s.mentions_channel_id ?? null,
  include_content: s.include_content,
  sla_channel_id: s.sla_channel_id ?? null,
  sla_warnings: s.sla_warnings,
})

function Form({
  id,
  product,
  saved,
  picker,
  options,
}: {
  id: string
  product: string
  saved: InboxSlack
  picker: React.ReactNode
  options: [string, string][]
}) {
  const set = useSetInboxSlack(id)
  const [draft, setDraft] = useState(() => fromSaved(saved))
  const before = fromSaved(saved)
  const changed = (Object.keys(draft) as (keyof InboxSlackUpdate)[]).some((k) => draft[k] !== before[k])
  const pick = (v: string) => (v === NONE ? null : v)
  const posts: { channel: string; kinds: ("new" | "mention" | "sla")[] }[] = []
  for (const [channel, kind] of [
    [draft.new_conversations_channel_id, "new"],
    [draft.mentions_channel_id, "mention"],
    [draft.sla_channel_id, "sla"],
  ] as const) {
    if (!channel) continue
    const name = options.find(([v]) => v === channel)?.[1] ?? channel
    const found = posts.find((p) => p.channel === name)
    if (found) found.kinds.push(kind)
    else posts.push({ channel: name, kinds: [kind] })
  }
  return (
    <SaveCard
      title={<Trans>Channels by product</Trans>}
      text={
        <Trans>
          Only channels the Yuva bot is a member of are listed. In Slack, invite it with /invite and the bot’s name.
        </Trans>
      }
      preview={<SlackPreview product={product} content={!!draft.include_content} posts={posts} />}
      changed={changed}
      saving={set.isPending}
      error={set.error}
      onSave={() => set.mutate(draft)}
    >
      {picker}
      <div className="grid gap-3 sm:grid-cols-2">
        <Pick
          id="slack-new"
          label={<Trans>New conversations</Trans>}
          hint={<Trans>When a contact’s first message arrives.</Trans>}
          value={draft.new_conversations_channel_id ?? NONE}
          options={options}
          onChange={(v) => setDraft({ ...draft, new_conversations_channel_id: pick(v) })}
        />
        <Pick
          id="slack-mentions"
          label={<Trans>Mentions</Trans>}
          hint={<Trans>When a note mentions a member.</Trans>}
          value={draft.mentions_channel_id ?? NONE}
          options={options}
          onChange={(v) => setDraft({ ...draft, mentions_channel_id: pick(v) })}
        />
      </div>
      <div className="max-w-[400px]">
        <Pick
          id="slack-sla"
          label={<Trans>Reply time breaches</Trans>}
          hint={<Trans>When a conversation misses a reply time target: which one, how late and who has it.</Trans>}
          value={draft.sla_channel_id ?? NONE}
          options={options}
          onChange={(v) => setDraft({ ...draft, sla_channel_id: pick(v) })}
        />
      </div>
      {draft.sla_channel_id && (
        <CheckLine
          id="slack-sla-warnings"
          title={<Trans>Post warnings too</Trans>}
          hint={<Trans>When a target reaches its warning, set in Reply times.</Trans>}
          checked={!!draft.sla_warnings}
          onChange={(on) => setDraft({ ...draft, sla_warnings: on })}
        />
      )}
      <CheckLine
        id="slack-content"
        title={<Trans>Add the start of the message</Trans>}
        hint={
          <Trans>
            Carries the first 300 characters of the message or note, which then leave Yuva for Slack. Off, a post
            carries only the subject, the contact’s name and a link.
          </Trans>
        }
        checked={!!draft.include_content}
        onChange={(on) => setDraft({ ...draft, include_content: on })}
      />
    </SaveCard>
  )
}

export function SlackInboxes() {
  const { t } = useLingui()
  const inboxes = useInboxes().data ?? []
  const [picked, setPicked] = useState("")
  const id = picked || inboxes[0]?.id || ""
  const settings = useInboxSlack(id, !!id)
  const channels = useSlackChannels(true)
  if (!id) return null
  const options = [
    [NONE, t`None`],
    ...(channels.data ?? []).map((c): [string, string] => [c.id, c.private ? t`#${c.name} (private)` : `#${c.name}`]),
  ] satisfies [string, string][]
  const picker = inboxes.length > 1 && (
    <div className="flex max-w-[400px] flex-col gap-1">
      <label htmlFor="slack-inbox" className="text-[13px] font-medium">
        <Trans>Product</Trans>
      </label>
      <PickSelect id="slack-inbox" value={id} options={inboxes.map((i) => [i.id, i.name])} onChange={setPicked} />
    </div>
  )
  return (
    <>
      {settings.data && (
        <Form
          key={`${id}|${settings.data.updated_at ?? ""}`}
          id={id}
          product={inboxes.find((i) => i.id === id)?.name ?? ""}
          saved={settings.data}
          picker={picker}
          options={options}
        />
      )}
      <ErrorAlert error={channels.error ?? settings.error} />
    </>
  )
}
