import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { SaveCard } from "@/components/SettingsCard"
import { FieldGroup } from "@/components/ui/field"
import { changedFields, changedSince, channelModes } from "@/features/settings/ai/changes"
import { useAi, useSaveChannels } from "@/features/settings/ai/queries"
import { useAiError } from "@/features/settings/ai/text"
import { PickField } from "@/features/settings/inputs"
import type { AiInbox, AiMode, Inbox } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { useChannelMap } from "@/lib/workspace"

type Modes = ReturnType<typeof channelModes>

export function useModes() {
  const { t } = useLingui()
  return { off: t`Off`, drafts: t`Drafts`, automatic: t`Automatic` } satisfies Record<AiMode, string>
}

export function useInboxChannels(inboxId: string) {
  return [...useChannelMap().values()].filter((ch) => ch.inbox_id === inboxId)
}

export function ChannelsCard({ inbox, agent }: { inbox: Inbox; agent: AiInbox }) {
  const { t } = useLingui()
  const text = useEnumText()
  const errorText = useAiError()
  const ai = useAi().data
  const modes = useModes()
  const channels = useInboxChannels(inbox.id)
  const save = useSaveChannels(inbox.id)
  const [draft, setDraft] = useState<Record<string, Partial<Modes>>>({})
  const stored = (id: string) => channelModes(agent.channels, id)
  const changes = channels.flatMap(({ id }): [string, Modes][] => {
    const next = { ...stored(id), ...draft[id] }
    return Object.keys(changedFields(stored(id), next)).length > 0 ? [[id, next]] : []
  })
  const unconnected = !!ai && !ai.connection
  const { enabled, closures } = inbox.business_hours
  const options = (current: AiMode) =>
    (Object.entries(modes) as [AiMode, string][]).filter(([mode]) => mode !== "automatic" || mode === current)
  return (
    <SaveCard
      changed={changes.length > 0}
      saving={save.isPending}
      error={errorText(save.error)}
      onSave={() =>
        save.mutate(changes, {
          onSuccess: () =>
            setDraft((now) =>
              Object.fromEntries(Object.keys(now).map((id) => [id, changedSince(stored(id), draft[id] ?? {}, now[id])]))
            ),
        })
      }
      onCancel={() => {
        save.reset()
        setDraft({})
      }}
      title={<Trans>Channels</Trans>}
      text={
        <>
          <Trans>
            With drafts on, the agent writes an answer to each customer message that waits. A member reads it and sends
            it; customers see nothing of the agent.
          </Trans>{" "}
          <Trans>
            The text of the conversation goes to the provider you connected, and each draft costs money on your account
            there.
          </Trans>
        </>
      }
      note={
        unconnected ? (
          <Trans>Connect Claude or OpenAI first.</Trans>
        ) : (
          !enabled && !closures?.length && <Trans>This inbox has no business hours, so it counts as always open.</Trans>
        )
      }
    >
      {channels.length === 0 && (
        <p className="text-sm text-muted-foreground">
          <Trans>No channels yet.</Trans>
        </p>
      )}
      {channels.map((ch) => {
        const value = { ...stored(ch.id), ...draft[ch.id] }
        const set = (change: Partial<Modes>) => setDraft((all) => ({ ...all, [ch.id]: { ...all[ch.id], ...change } }))
        return (
          <fieldset key={ch.id} className="flex min-w-0 flex-col gap-2 border-t pt-3 first:border-t-0 first:pt-0">
            <legend className="sr-only">{ch.name}</legend>
            <p aria-hidden className="truncate text-sm font-medium">
              <bdi>{ch.name}</bdi>
              <span className="font-normal text-muted-foreground"> · {text.channel[ch.kind]}</span>
            </p>
            <FieldGroup className="grid gap-3 sm:grid-cols-2">
              <PickField
                id={`agent-open-${ch.id}`}
                label={t`In business hours`}
                value={value.mode}
                options={options(value.mode)}
                onChange={(mode) => set({ mode })}
                disabled={unconnected}
              />
              <PickField
                id={`agent-closed-${ch.id}`}
                label={t`When closed`}
                value={value.closed_mode}
                options={options(value.closed_mode)}
                onChange={(closed_mode) => set({ closed_mode })}
                disabled={unconnected}
              />
            </FieldGroup>
          </fieldset>
        )
      })}
    </SaveCard>
  )
}
