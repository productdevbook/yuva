import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { SaveCard } from "@/components/SettingsCard"
import { Button } from "@/components/ui/button"
import { FieldGroup } from "@/components/ui/field"
import { AutomaticDialog, useAnswerModel, useLanguageList, type TurnOn } from "@/features/settings/ai/AutomaticDialog"
import {
  answersItself,
  changedFields,
  changedSince,
  channelInput,
  channelModes,
  type ChannelModes,
} from "@/features/settings/ai/changes"
import { useSaveChannels } from "@/features/settings/ai/queries"
import { useAi } from "@/features/settings/ai/useAi"
import { useAiError } from "@/features/settings/ai/text"
import { PickField } from "@/features/settings/inputs"
import type { AiChannelInput, AiInbox, AiMode, ChannelKind, Inbox } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { useChannelMap } from "@/lib/workspace"

export function useModes() {
  const { t } = useLingui()
  return { off: t`Off`, drafts: t`Drafts`, automatic: t`Automatic` } satisfies Record<AiMode, string>
}

export function useInboxChannels(inboxId: string) {
  return [...useChannelMap().values()].filter((ch) => ch.inbox_id === inboxId)
}

const FIELDS = { mode: "agent-open", closed_mode: "agent-closed" }

function AnswerLanguages({ agent, onChange }: { agent: AiInbox; onChange: () => void }) {
  const { t } = useLingui()
  const list = useLanguageList()
  const model = useAnswerModel(agent)
  if (!model) return null
  const languages = [list(model.passed_languages), agent.other_languages && t`Answer in other languages too`]
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t pt-3 text-sm">
      <div className="min-w-0 flex-1 basis-48">
        <p className="font-medium">
          <Trans>Languages of automatic answers</Trans>
        </p>
        <p className="text-[13px] text-muted-foreground">{languages.filter(Boolean).join(" · ") || "–"}</p>
      </div>
      <Button type="button" variant="outline" size="sm" onClick={onChange}>
        <Trans>Change languages</Trans>
      </Button>
    </div>
  )
}

export function ChannelsCard({ inbox, agent }: { inbox: Inbox; agent: AiInbox }) {
  const { t } = useLingui()
  const text = useEnumText()
  const errorText = useAiError()
  const ai = useAi().data
  const modes = useModes()
  const channels = useInboxChannels(inbox.id)
  const save = useSaveChannels(inbox.id)
  const [draft, setDraft] = useState<Record<string, Partial<ChannelModes>>>({})
  const [dialog, setDialog] = useState<TurnOn | "languages" | null>(null)
  const stored = (id: string) => channelModes(agent.channels, id)
  const changes = channels.flatMap(({ id }): [string, AiChannelInput][] => {
    const change = changedFields(stored(id), { ...stored(id), ...draft[id] })
    return Object.keys(change).length > 0 ? [[id, channelInput(agent.channels, id, change)]] : []
  })
  const unconnected = !!ai && !ai.connection
  const { enabled, closures } = inbox.business_hours
  const options = (kind: ChannelKind, current: AiMode) =>
    (Object.entries(modes) as [AiMode, string][]).filter(
      ([mode]) => mode !== "automatic" || kind !== "email" || mode === current
    )
  const turnedOn = ({ channelId, slot }: TurnOn) => {
    setDialog(null)
    setDraft(({ [channelId]: { [slot]: _, ...rest } = {}, ...others }) => ({ ...others, [channelId]: rest }))
  }
  return (
    <>
      <SaveCard
        changed={changes.length > 0}
        saving={save.isPending}
        error={errorText(save.error)}
        onSave={() =>
          save.mutate(changes, {
            onSuccess: () =>
              setDraft((now) =>
                Object.fromEntries(
                  Object.keys(now).map((id) => [id, changedSince(stored(id), draft[id] ?? {}, now[id])])
                )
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
              With drafts on, the agent writes an answer to each customer message that waits. A member reads it and
              sends it; customers see nothing of the agent.
            </Trans>{" "}
            <Trans>
              On automatic, it answers by itself and hands over to the team when it is unsure or the customer asks for a
              person.
            </Trans>{" "}
            <Trans>
              The text of the conversation goes to the provider you connected, and each draft or answer costs money on
              your account there.
            </Trans>
          </>
        }
        note={
          unconnected ? (
            <Trans>Connect Claude or OpenAI first.</Trans>
          ) : (
            !enabled &&
            !closures?.length && <Trans>This inbox has no business hours, so it counts as always open.</Trans>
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
          const set = (slot: TurnOn["slot"], mode: AiMode) => {
            const field = `${FIELDS[slot]}-${ch.id}`
            if (mode === "automatic" && stored(ch.id)[slot] !== mode)
              setDialog({ channelId: ch.id, name: ch.name, slot, field })
            else setDraft({ ...draft, [ch.id]: changedFields<ChannelModes>(stored(ch.id), { ...value, [slot]: mode }) })
          }
          return (
            <fieldset key={ch.id} className="flex min-w-0 flex-col gap-2 border-t pt-3 first:border-t-0 first:pt-0">
              <legend className="sr-only">{ch.name}</legend>
              <p aria-hidden className="truncate text-sm font-medium">
                <bdi>{ch.name}</bdi>
                <span className="font-normal text-muted-foreground"> · {text.channel[ch.kind]}</span>
              </p>
              <FieldGroup className="grid gap-3 sm:grid-cols-2">
                <PickField
                  id={`${FIELDS.mode}-${ch.id}`}
                  label={t`In business hours`}
                  value={value.mode}
                  options={options(ch.kind, value.mode)}
                  onChange={(mode) => set("mode", mode)}
                  disabled={unconnected}
                />
                <PickField
                  id={`${FIELDS.closed_mode}-${ch.id}`}
                  label={t`When closed`}
                  value={value.closed_mode}
                  options={options(ch.kind, value.closed_mode)}
                  onChange={(mode) => set("closed_mode", mode)}
                  disabled={unconnected}
                />
              </FieldGroup>
            </fieldset>
          )
        })}
        {!unconnected && channels.some((ch) => answersItself(agent.channels, ch.id)) && (
          <AnswerLanguages agent={agent} onChange={() => setDialog("languages")} />
        )}
      </SaveCard>
      {dialog && (
        <AutomaticDialog
          inbox={inbox}
          agent={agent}
          turnOn={dialog === "languages" ? undefined : dialog}
          onDone={() => (dialog === "languages" ? setDialog(null) : turnedOn(dialog))}
          onClose={() => setDialog(null)}
        />
      )}
    </>
  )
}
