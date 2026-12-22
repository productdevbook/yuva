import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { CheckLine, KeyValues, Optional, RadioList } from "@/components/SettingsBlocks"
import { Card, CardPreview, PreviewBox, SaveCard } from "@/components/SettingsCard"
import { agentChanges, changedFields, changedSince, channelModes } from "@/features/settings/ai/changes"
import { ChannelsCard, useInboxChannels, useModes } from "@/features/settings/ai/ChannelsCard"
import { conversationsCost, measuredCost } from "@/features/settings/ai/cost"
import { useSaveInboxAi } from "@/features/settings/ai/queries"
import { useAi } from "@/features/settings/ai/useAi"
import { useAiError, useMoney } from "@/features/settings/ai/text"
import { AreaField, TextField } from "@/features/settings/inputs"
import { greetingsInvalid } from "@/features/settings/products/greetings"
import { TextLanguages } from "@/features/settings/products/TextLanguages"
import type { AiInbox, AiInboxUpdate, AiModelChoice, Inbox } from "@/lib/api"
import { useLanguageName } from "@/lib/format"

type Draft = Partial<Pick<AiInbox, keyof AiInboxUpdate & keyof AiInbox>>
type Props = { inbox: Inbox; agent: AiInbox }

function useCard(agent: AiInbox) {
  const [draft, setDraft] = useState<Draft>({})
  const save = useSaveInboxAi(agent.inbox_id)
  const errorText = useAiError()
  const values = { ...agent, ...draft }
  const changes = agentChanges(agent, values)
  return {
    values,
    set: (change: Draft) => setDraft(changedFields<Draft>(agent, { ...values, ...change })),
    card: {
      changed: Object.keys(changes).length > 0,
      onSave: () =>
        save.mutate(changes, { onSuccess: () => setDraft((now) => changedSince<Draft>(agent, draft, now)) }),
      saving: save.isPending,
      error: errorText(save.error),
      onCancel: () => {
        save.reset()
        setDraft({})
      },
    },
  }
}

export function useModelOptions(inbox: Inbox, agent: AiInbox) {
  const { t, i18n } = useLingui()
  const { exact, range } = useMoney()
  const ai = useAi().data
  const connection = ai?.connection
  const models = ai?.providers.find((p) => p.provider === connection?.provider)?.models
  const option = (value: AiModelChoice, title: string) => {
    const model = models?.find((m) => m.choice === value)?.id ?? ""
    const cost = ai && conversationsCost(ai, agent, value, inbox.default_locale)
    const [low, high] = cost ? range(cost) : []
    const measured = measuredCost(agent, model)
    const average = measured && exact(measured.cost)
    const answers = measured && i18n.number(measured.answers)
    const usable = !connection || connection.models.includes(value)
    const about = !usable
      ? t`This key has no access to ${model}.`
      : measured
        ? t`${average} for 1,000 conversations, measured over ${answers} answers here`
        : low && t`about ${low} to ${high} for 1,000 conversations`
    return { value, title, hint: usable ? [model, about].filter(Boolean).join(" · ") : about, disabled: !usable }
  }
  return [option("economy", t`Economy`), option("stronger", t`Stronger`)]
}

function NameCard({ inbox, agent }: Props) {
  const { t } = useLingui()
  const { values, set, card } = useCard(agent)
  const options = useModelOptions(inbox, agent)
  const name = values.name.trim()
  return (
    <SaveCard
      {...card}
      title={<Trans>Name and model</Trans>}
      note={
        agent.measured?.length ? (
          <Trans>
            Costs are for three answers a conversation. Without a measured average they are estimated from the size of
            this inbox’s knowledge and its language.
          </Trans>
        ) : (
          <Trans>
            Costs are estimated for three answers a conversation, from the size of this inbox’s knowledge and its
            language.
          </Trans>
        )
      }
      ready={!!name}
    >
      <TextField
        id="agent-name"
        label={<Trans>Name</Trans>}
        hint={<Trans>Customers see it beside the agent’s messages, marked as AI.</Trans>}
        error={!name && <Trans>Enter a name.</Trans>}
        maxLength={40}
        value={values.name}
        onChange={(v) => set({ name: v })}
      />
      <RadioList
        id="agent-model"
        label={t`Model`}
        value={values.model}
        options={options}
        onChange={(model) => set({ model })}
      />
    </SaveCard>
  )
}

function InstructionsCard({ agent }: { agent: AiInbox }) {
  const { t } = useLingui()
  const { values, set, card } = useCard(agent)
  return (
    <SaveCard
      {...card}
      title={<Trans>Instructions</Trans>}
      text={<Trans>How the agent should sound, and which topics it always hands over to the team.</Trans>}
      note={<Trans>Do not write secrets here: a customer could get the agent to repeat them.</Trans>}
    >
      <AreaField
        id="agent-instructions"
        label={
          <span className="sr-only">
            <Trans>Instructions</Trans>
          </span>
        }
        rows={5}
        dir="auto"
        maxLength={4000}
        placeholder={t`Be friendly and brief. Hand over every question about refunds.`}
        value={values.instructions}
        onChange={(v) => set({ instructions: v })}
      />
    </SaveCard>
  )
}

function HandoverCard({ agent }: { agent: AiInbox }) {
  const { t } = useLingui()
  const { values, set, card } = useCard(agent)
  const text = values.handover_text.trim()
  const texts = values.handover_translations
  const builtIn = t`I’ve passed this to the team. A person will answer here.`
  return (
    <SaveCard
      {...card}
      title={<Trans>Handover text</Trans>}
      text={<Trans>What a customer reads when the agent passes the conversation to the team.</Trans>}
      ready={!greetingsInvalid(texts)}
      preview={
        <CardPreview label={<Trans>The customer reads</Trans>}>
          <PreviewBox>
            <p className="whitespace-pre-wrap" dir="auto">
              {text || builtIn}
            </p>
          </PreviewBox>
        </CardPreview>
      }
    >
      <AreaField
        id="agent-handover"
        label={<Trans>Text</Trans>}
        hint={<Trans>Left empty, Yuva’s own text is used, in the customer’s language.</Trans>}
        rows={2}
        dir="auto"
        maxLength={500}
        value={values.handover_text}
        onChange={(v) => set({ handover_text: v })}
      />
      <TextLanguages
        id="agent-handover"
        title={<Trans>By language</Trans>}
        hint={<Trans>Customers whose language is not listed read the text above.</Trans>}
        label={t`Handover text`}
        missing={<Trans>Write a text or remove this language.</Trans>}
        texts={texts}
        onChange={(v) => set({ handover_translations: v })}
      />
    </SaveCard>
  )
}

function validUrl(url: string) {
  return url.startsWith("https://") && URL.canParse(url)
}

function PrivacyCard({ agent }: { agent: AiInbox }) {
  const { values, set, card } = useCard(agent)
  const [left, setLeft] = useState(false)
  const url = values.privacy_url?.trim() ?? ""
  const valid = !url || validUrl(url)
  return (
    <SaveCard {...card} title={<Trans>Privacy</Trans>} ready={valid}>
      <TextField
        id="agent-privacy"
        type="url"
        dir="ltr"
        label={
          <>
            <Trans>Link to your privacy page</Trans> <Optional />
          </>
        }
        error={left && !valid && <Trans>The address must start with https.</Trans>}
        placeholder="https://"
        maxLength={2000}
        value={values.privacy_url ?? ""}
        onBlur={() => setLeft(true)}
        onChange={(v) => set({ privacy_url: v })}
      />
      <CheckLine
        id="agent-consent"
        title={<Trans>Ask customers first</Trans>}
        hint={<Trans>Nothing of a conversation goes to the provider until its customer has agreed.</Trans>}
        checked={values.ask_consent}
        onChange={(on) => set({ ask_consent: on })}
      />
    </SaveCard>
  )
}

export function AgentCards(props: Props) {
  const { agent } = props
  return (
    <>
      <NameCard {...props} />
      <InstructionsCard agent={agent} />
      <ChannelsCard {...props} />
      <HandoverCard agent={agent} />
      <PrivacyCard agent={agent} />
    </>
  )
}

export function AgentFacts({ agent }: { agent: AiInbox }) {
  const { t } = useLingui()
  const language = useLanguageName()
  const modes = useModes()
  const channels = useInboxChannels(agent.inbox_id)
  const modesOf = (id: string) => {
    const { mode, closed_mode } = channelModes(agent.channels, id)
    const [open, closed] = [modes[mode], modes[closed_mode]]
    return mode === closed_mode ? open : `${t`In business hours`}: ${open} · ${t`When closed`}: ${closed}`
  }
  const long = (text: string) => (
    <span className="whitespace-pre-wrap" dir="auto">
      {text || "–"}
    </span>
  )
  return (
    <Card
      title={<Trans>Settings</Trans>}
      foot={
        <p>
          <Trans>Owners and admins change this setting.</Trans>
        </p>
      }
    >
      <KeyValues
        rows={[
          [t`Name`, agent.name],
          [t`Model`, agent.model === "economy" ? t`Economy` : t`Stronger`],
          [t`Instructions`, long(agent.instructions)],
          ...channels.map((ch): [React.ReactNode, React.ReactNode] => [
            <bdi key={ch.id}>{ch.name}</bdi>,
            modesOf(ch.id),
          ]),
          [t`Answer in other languages too`, agent.other_languages ? t`Yes` : t`No`],
          [t`Handover text`, long(agent.handover_text)],
          ...Object.entries(agent.handover_translations).map(([lang, text]): [string, React.ReactNode] => [
            language(lang),
            long(text),
          ]),
          [t`Link to your privacy page`, agent.privacy_url ?? "–"],
          [t`Ask customers first`, agent.ask_consent ? t`Yes` : t`No`],
        ]}
      />
    </Card>
  )
}
