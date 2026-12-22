import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { Link } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { ListError } from "@/components/ListError"
import { SearchField } from "@/components/SearchField"
import { Dot, KeyValues, RadioList, Segments } from "@/components/SettingsBlocks"
import { Card, CardStack, onSaveKeys, PreviewBox } from "@/components/SettingsCard"
import { TableBox } from "@/components/TableBox"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { articleLink, useHelpCenters } from "@/features/help/centerQueries"
import { useConversations } from "@/features/inbox/queries"
import { useModelOptions } from "@/features/settings/ai/AgentCards"
import { useTryAi } from "@/features/settings/ai/queries"
import { useAi } from "@/features/settings/ai/useAi"
import { QuestionDialog } from "@/features/settings/ai/QuestionDialog"
import { textLink, useAiError, useMoney, useOutcomeText, useStepText } from "@/features/settings/ai/text"
import { useReasonText } from "@/features/settings/ai/reasons"
import { AreaField } from "@/features/settings/inputs"
import { Note } from "@/features/settings/Note"
import { useDebounced } from "@/hooks/use-debounced"
import {
  ApiError,
  type AiInbox,
  type AiPassage,
  type AiStep,
  type AiTry,
  type AiTryRequest,
  type Inbox,
} from "@/lib/api"
import { usePreviewText } from "@/lib/enums"
import { formatMs, formatShort, useLanguageName } from "@/lib/format"

const LISTED = 20

function ConversationChoice({
  inboxId,
  value,
  onChange,
}: {
  inboxId: string
  value: string
  onChange: (id: string) => void
}) {
  const { t, i18n } = useLingui()
  const previewText = usePreviewText()
  const [typed, setTyped] = useState("")
  const q = useDebounced(typed.trim(), 300)
  const found = useConversations({ inbox_id: inboxId, q: q || undefined })
  const rows = (found.data?.pages.flatMap((p) => p.items) ?? []).slice(0, LISTED)
  return (
    <div className="flex flex-col gap-2">
      <SearchField label={t`Search conversations`} value={typed} onChange={setTyped} />
      {found.error ? (
        <ListError error={found.error} onRetry={() => void found.refetch()} />
      ) : found.isPending ? (
        <Skeleton className="h-24 w-full" />
      ) : rows.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">
          <Trans>No conversations here.</Trans>
        </p>
      ) : (
        <div className="max-h-72 overflow-y-auto rounded-lg border p-3">
          <RadioList
            id="try-conversation"
            label={t`Conversation`}
            value={value}
            options={rows.map((c) => ({
              value: c.id,
              title: c.subject || previewText(c.last_message) || t`No subject`,
              hint: formatShort(c.last_activity_at, i18n.locale),
            }))}
            onChange={onChange}
          />
        </div>
      )}
    </div>
  )
}

function Passage({ passage, to }: { passage: AiPassage; to?: string }) {
  const { title, headings, text } = passage
  return (
    <details className="group border-t px-4 py-2.5 text-sm first:border-t-0 sm:px-[18px]">
      <summary className="cursor-pointer outline-none focus-visible:underline">
        <span className="font-medium" dir="auto">
          {title}
        </span>
        {headings.length > 0 && (
          <span className="ms-1.5 text-[13px] text-muted-foreground" dir="auto">
            {headings.join(" · ")}
          </span>
        )}
      </summary>
      <p className="mt-2 text-[13px] break-words whitespace-pre-wrap" dir="auto">
        {text}
      </p>
      {to && (
        <Link to={to} className="mt-1 inline-block text-[13px] font-medium text-primary">
          <Trans>Open the whole text</Trans>
        </Link>
      )}
    </details>
  )
}

function Steps({ steps }: { steps: AiStep[] }) {
  const { t, i18n } = useLingui()
  const { exact } = useMoney()
  const { stepOf, errorOf } = useStepText()
  const number = new Intl.NumberFormat(i18n.locale)
  return (
    <TableBox bare>
      <Table aria-label={t`Steps`}>
        <TableHeader>
          <TableRow>
            <TableHead>
              <Trans>Steps</Trans>
            </TableHead>
            <TableHead className="text-end">
              <Trans>Tokens in</Trans>
            </TableHead>
            <TableHead className="text-end">
              <Trans>Tokens out</Trans>
            </TableHead>
            <TableHead className="text-end">
              <Trans>Cost</Trans>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {steps.map((s, n) => {
            const cached = number.format(s.cache_read_tokens)
            return (
              <TableRow key={n}>
                <TableCell className="w-full max-w-0 min-w-32 whitespace-normal">
                  <span className="flex flex-col">
                    <span>{stepOf(s)}</span>
                    <span className="text-xs break-words text-muted-foreground">
                      {s.model} · {formatMs(s.ms, i18n.locale)}
                    </span>
                    {s.error && <span className="text-xs text-destructive">{errorOf(s.error)}</span>}
                  </span>
                </TableCell>
                <TableCell className="text-end align-top tabular-nums">
                  <span className="flex flex-col">
                    {number.format(s.input_tokens + s.cache_read_tokens + s.cache_write_tokens)}
                    {s.cache_read_tokens > 0 && (
                      <span className="text-xs text-muted-foreground">
                        <Trans>{cached} cached</Trans>
                      </span>
                    )}
                  </span>
                </TableCell>
                <TableCell className="text-end align-top tabular-nums">{number.format(s.output_tokens)}</TableCell>
                <TableCell className="text-end align-top tabular-nums">{exact(s.cost_usd)}</TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </TableBox>
  )
}

function ToConnection() {
  return (
    <Link to="/settings/ai" className="self-start text-[13px] font-medium text-primary">
      <Trans>Check the connection</Trans>
    </Link>
  )
}

function Result({ inboxId, asked, result }: { inboxId: string; asked: AiTryRequest; result: AiTry }) {
  const { t } = useLingui()
  const [saving, setSaving] = useState(false)
  const { exact } = useMoney()
  const language = useLanguageName()
  const reasonText = useReasonText()
  const center = useHelpCenters().data?.find((c) => c.inbox_id === inboxId)
  const { outcome, sources, steps } = result
  const handed = outcome === "hand_over"
  const total = exact(result.cost_usd)
  const outcomes = useOutcomeText()
  const linkOf = (p: AiPassage) =>
    p.document_id
      ? textLink(inboxId, p.document_id)
      : p.article_id && center
        ? articleLink(center.id, p.article_id, p.locale)
        : undefined
  return (
    <>
      <Card
        title={handed ? outcomes.hand_over : <Trans>The customer reads</Trans>}
        badge={!handed && <Dot tone="good">{outcomes[outcome] ?? outcome}</Dot>}
        text={handed && reasonText(result.reason)}
        foot={
          <>
            <p>
              <Trans>Save the question to ask it again after a change.</Trans>
            </p>
            <Button variant="outline" size="sm" onClick={() => setSaving(true)}>
              <Trans>Save question</Trans>
            </Button>
          </>
        }
      >
        {handed && result.reason === "provider" && <ToConnection />}
        {result.text && (
          <PreviewBox>
            <p className="break-words whitespace-pre-wrap" dir="auto" lang={result.language}>
              {result.text}
            </p>
          </PreviewBox>
        )}
        {result.refused_text && (
          <div className="flex flex-col gap-1.5">
            <p className="text-[13px] text-muted-foreground">
              <Trans>This answer was held back; the customer does not get it:</Trans>
            </p>
            <PreviewBox>
              <p className="break-words whitespace-pre-wrap" dir="auto" lang={result.language}>
                {result.refused_text}
              </p>
            </PreviewBox>
          </div>
        )}
        <KeyValues
          rows={[
            [
              t`Understood as`,
              <span key="question" dir="auto">
                {result.question}
              </span>,
            ],
            [t`Language`, language(result.language)],
          ]}
        />
      </Card>
      {saving && (
        <QuestionDialog
          inboxId={inboxId}
          origin={asked.conversation_id ? { conversationId: asked.conversation_id } : undefined}
          question={asked.question}
          expect={handed ? "hand_over" : "answer"}
          locale={result.language}
          onClose={() => setSaving(false)}
        />
      )}
      {sources.length > 0 && (
        <Card
          title={<Trans>Passages used</Trans>}
          rows={
            <div className="border-t">
              {sources.map((p, n) => (
                <Passage key={n} passage={p} to={linkOf(p)} />
              ))}
            </div>
          }
        />
      )}
      {steps.length > 0 && (
        <Card
          title={<Trans>Steps</Trans>}
          text={<Trans>{total} in all, by Yuva’s own count.</Trans>}
          rows={
            <div className="border-t">
              <Steps steps={steps} />
            </div>
          }
        />
      )}
    </>
  )
}

export function TryIt({ inbox, agent }: { inbox: Inbox; agent: AiInbox }) {
  const { t } = useLingui()
  const ai = useAi().data
  const run = useTryAi(inbox.id)
  const errorText = useAiError()
  const [kind, setKind] = useState<"question" | "conversation">("question")
  const [question, setQuestion] = useState("")
  const [conversation, setConversation] = useState("")
  const [picked, setPicked] = useState(agent.model)
  const options = useModelOptions(inbox, agent)
  const model = options.find((o) => o.value === picked)?.disabled ? "economy" : picked
  const asked = question.trim()
  const ready = kind === "question" ? !!asked : !!conversation
  const submit = () => {
    if (!ready || run.isPending) return
    run.mutate({ ...(kind === "question" ? { question: asked } : { conversation_id: conversation }), model })
  }
  const { error } = run
  const problem =
    error instanceof ApiError && error.status === 429
      ? t`Another try is running in this workspace. Wait until it ends.`
      : error instanceof ApiError && error.status === 400 && error.code === "validation_failed"
        ? t`This conversation has no message from the customer to answer.`
        : errorText(error)
  if (ai && !ai.connection)
    return (
      <Note>
        <Trans>Connect Claude or OpenAI first.</Trans>
        <Link to="/settings/ai">
          <Trans>AI agent</Trans>
        </Link>
      </Note>
    )
  return (
    <CardStack>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
        onKeyDown={(e) => onSaveKeys(e, { save: submit })}
      >
        <Card
          title={<Trans>Try it</Trans>}
          text={<Trans>See what the agent would answer a customer from what it knows now.</Trans>}
          foot={
            <>
              {run.isPending ? (
                <p role="status">
                  <Trans>The agent is working on it. This can take a minute.</Trans>
                </p>
              ) : (
                <p>
                  <Trans>Nothing is sent or stored. The cost counts towards the budget.</Trans>
                </p>
              )}
              <Button type="submit" size="sm" disabled={!ready || run.isPending}>
                {run.isPending && <Spinner data-icon="inline-start" />}
                <Trans>Try it</Trans>
              </Button>
            </>
          }
        >
          <Segments
            label={t`Question`}
            value={kind}
            options={[
              ["question", <Trans key="question">A question</Trans>],
              ["conversation", <Trans key="conversation">A conversation</Trans>],
            ]}
            onChange={setKind}
          />
          {kind === "question" ? (
            <AreaField
              id="try-question"
              label={<Trans>Question</Trans>}
              rows={3}
              dir="auto"
              maxLength={2000}
              value={question}
              onChange={setQuestion}
            />
          ) : (
            <ConversationChoice inboxId={inbox.id} value={conversation} onChange={setConversation} />
          )}
          <RadioList id="try-model" label={t`Model`} value={model} options={options} onChange={setPicked} />
          <ErrorAlert error={problem} />
          {error instanceof ApiError && error.code === "ai_paused" && <ToConnection />}
        </Card>
      </form>
      {run.data && run.variables && !run.isPending && (
        <Result inboxId={inbox.id} asked={run.variables} result={run.data} />
      )}
    </CardStack>
  )
}
