import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { Link } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { CheckLine } from "@/components/SettingsBlocks"
import { PreviewBox } from "@/components/SettingsCard"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { LinkForm } from "@/features/linking/LinkForm"
import { answerModel, channelInput, questionResults, type ChannelModes } from "@/features/settings/ai/changes"
import { useAiQuestions, useSaveChannels, useSaveInboxAi } from "@/features/settings/ai/queries"
import { useAi } from "@/features/settings/ai/useAi"
import { useAiError } from "@/features/settings/ai/text"
import type { AiInbox, ChannelKind, Inbox } from "@/lib/api"
import { useLanguageName } from "@/lib/format"

function Part({ title, children }: { title: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-2 text-sm">
      <h3 className="font-medium">{title}</h3>
      {children}
    </section>
  )
}

export function useLanguageList() {
  const { i18n } = useLingui()
  const name = useLanguageName()
  return (tags: string[]) =>
    new Intl.ListFormat(i18n.locale, { type: "conjunction" }).format(
      tags.map(name).toSorted((a, b) => a.localeCompare(b, i18n.locale))
    )
}

export function useAnswerModel(agent: AiInbox) {
  const ai = useAi().data
  return ai && answerModel(ai, agent.model)
}

function CustomersSee({ inbox, agent, kind }: { inbox: Inbox; agent: AiInbox; kind: ChannelKind }) {
  const { name } = inbox
  return (
    <Part title={<Trans>What customers will see</Trans>}>
      <PreviewBox>
        <p className="mb-1 flex items-center gap-2 font-medium">
          <bdi className="min-w-0 truncate">{agent.name}</bdi>
          <Badge variant="outline">
            <Trans>AI</Trans>
          </Badge>
        </p>
        <p dir="auto">
          <Trans>I’m the AI agent of {name}. You can ask for a person at any time.</Trans>
        </p>
      </PreviewBox>
      <p className="text-[13px] text-muted-foreground">
        <Trans>
          The first answer starts with this sentence. When the agent is unsure or the customer asks for a person, it
          hands the conversation over and the team is notified.
        </Trans>
        {agent.ask_consent && kind !== "email" && (
          <>
            {" "}
            <Trans>Customers are asked to agree first.</Trans>
          </>
        )}
      </p>
    </Part>
  )
}

function MailAnswered({ agent }: { agent: AiInbox }) {
  return (
    <Part title={<Trans>Which mail it answers</Trans>}>
      {agent.ask_consent ? (
        <p>
          <Trans>
            Here customers must agree first, and nobody can do that by e-mail. So the agent answers no mail and writes
            no drafts for it.
          </Trans>
        </p>
      ) : (
        <>
          <p>
            <Trans>
              The agent answers a mail by itself only when the sender is proven and the mail is to this address alone.
              Everything else becomes a draft.
            </Trans>
          </p>
          <p>
            <Trans>One person gets at most one automatic mail an hour, and each mail says that an AI wrote it.</Trans>
          </p>
        </>
      )}
    </Part>
  )
}

export function Answers(props: { inbox: Inbox; agent: AiInbox; kind: ChannelKind }) {
  return (
    <>
      <CustomersSee {...props} />
      {props.kind === "email" && <MailAnswered agent={props.agent} />}
    </>
  )
}

export function Languages({
  agent,
  others,
  onOthers,
}: {
  agent: AiInbox
  others: boolean
  onOthers: (on: boolean) => void
}) {
  const { t } = useLingui()
  const list = useLanguageList()
  const ai = useAi()
  const model = useAnswerModel(agent)
  if (!model)
    return ai.data ? (
      <p className="text-sm">
        <Trans>Connect Claude or OpenAI first.</Trans>
      </p>
    ) : ai.error ? (
      <ErrorAlert error={ai.error} onRetry={() => void ai.refetch()} />
    ) : (
      <Skeleton className="h-20 w-full" />
    )
  const { id } = model
  const passed = list(model.passed_languages)
  const failed = list(model.failed_languages)
  return (
    <Part title={<Trans>Languages</Trans>}>
      <p>
        {passed ? (
          <Trans>
            Passed our test with {id}: {passed}. In other languages the agent writes a draft and hands over to the team.
          </Trans>
        ) : (
          <Trans>
            No language has passed our test with {id} yet. Unless you allow other languages, the agent writes a draft
            and hands every conversation over to the team.
          </Trans>
        )}
      </p>
      {failed && (
        <p>
          <Trans>These did not pass and always go to the team: {failed}.</Trans>
        </p>
      )}
      <CheckLine
        id="agent-other-languages"
        title={t`Answer in other languages too`}
        hint={
          <>
            <Trans>We have not tested how well this model answers in them.</Trans>{" "}
            <Trans>This choice holds for every automatic channel of this inbox.</Trans>
          </>
        }
        checked={others}
        onChange={onOthers}
      />
    </Part>
  )
}

function Tested({ inboxId }: { inboxId: string }) {
  const { i18n } = useLingui()
  const questions = useAiQuestions(inboxId)
  const { ran, good, waiting } = questionResults(questions.data ?? [])
  const number = (n: number) => i18n.number(n)
  const [all, right, rest] = [number(ran), number(good), number(waiting)]
  return (
    <Part title={<Trans>Saved questions</Trans>}>
      {questions.error ? (
        <ErrorAlert error={questions.error} onRetry={() => void questions.refetch()} />
      ) : questions.isPending ? (
        <Skeleton className="h-5 w-48" />
      ) : ran === 0 ? (
        <p>
          <Trans>You have not tested this agent.</Trans>{" "}
          <Link
            to={`/settings/ai/${inboxId}?tab=try`}
            className="font-medium whitespace-nowrap text-primary hover:underline"
          >
            <Trans>Try it</Trans>
          </Link>
        </p>
      ) : (
        <p>
          <span className={good < ran ? "font-medium text-warn" : "font-medium text-good"}>
            <Trans>
              As expected: {right} of {all}
            </Trans>
          </span>
          {waiting > 0 && (
            <span className="text-muted-foreground">
              {" · "}
              <Trans>Without an answer yet: {rest}</Trans>
            </span>
          )}
        </p>
      )}
    </Part>
  )
}

export type TurnOn = {
  channelId: string
  name: string
  kind: ChannelKind
  slot: keyof ChannelModes
  field: string
}

export function AutomaticDialog({
  inbox,
  agent,
  turnOn,
  onDone,
  onClose,
}: {
  inbox: Inbox
  agent: AiInbox
  turnOn?: TurnOn
  onDone: () => void
  onClose: () => void
}) {
  const errorText = useAiError()
  const languages = useSaveInboxAi(inbox.id)
  const channels = useSaveChannels(inbox.id)
  const model = useAnswerModel(agent)
  const [others, setOthers] = useState(agent.other_languages)
  const channel = turnOn?.name
  const changed = others !== agent.other_languages
  const saving = languages.isPending || channels.isPending
  const save = async () => {
    channels.reset()
    if (!turnOn) return languages.mutateAsync({ other_languages: others })
    const { channelId, slot } = turnOn
    const input = channelInput(agent.channels, channelId, { [slot]: "automatic" })
    return channels.mutateAsync([[channelId, { ...input, other_languages: others }]])
  }
  return (
    <LinkForm
      title={
        turnOn ? <Trans>Turn on automatic answers in {channel}?</Trans> : <Trans>Languages of automatic answers</Trans>
      }
      description={
        turnOn && <Trans>The agent then answers customers by itself, without a member reading the text first.</Trans>
      }
      submit={turnOn ? <Trans>Turn on</Trans> : <Trans>Save</Trans>}
      busy={saving}
      locked={saving}
      ready={!!model && (!!turnOn || changed)}
      error={errorText(languages.error ?? channels.error)}
      onSubmit={() => void save().then(onDone, () => undefined)}
      onClose={onClose}
      finalFocus={turnOn && (() => document.getElementById(turnOn.field) ?? true)}
    >
      {turnOn && <Answers inbox={inbox} agent={agent} kind={turnOn.kind} />}
      <Languages agent={agent} others={others} onOthers={setOthers} />
      {turnOn && <Tested inboxId={inbox.id} />}
    </LinkForm>
  )
}
