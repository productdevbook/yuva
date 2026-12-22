import { Trans, useLingui } from "@lingui/react/macro"
import { useEffect, useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { SearchField } from "@/components/SearchField"
import { CheckList, Optional, RadioList } from "@/components/SettingsBlocks"
import { onSaveKeys } from "@/components/SettingsCard"
import { SubmitRow } from "@/components/SubmitRow"
import { Skeleton } from "@/components/ui/skeleton"
import { useMessages } from "@/features/conversation/queries"
import { useHelpCenters } from "@/features/help/centerQueries"
import { articleTitle } from "@/features/help/text"
import { toldOfArticle } from "@/features/settings/ai/changes"
import { useAiDocuments, useAiQuestionMutations, useInboxAi, useCenterArticles } from "@/features/settings/ai/queries"
import {
  isArticle,
  newQuestion,
  QUESTION_MAX,
  questionFields,
  questionUpdate,
  sourceKey,
  sourceMessage,
  SOURCES_MAX,
  type Origin,
  type QuestionFields,
} from "@/features/settings/ai/savedQuestions"
import { useAiError, useExpectText } from "@/features/settings/ai/text"
import { AreaField } from "@/features/settings/inputs"
import { ApiError, type AiQuestion, type AiQuestionExpect, type AiRunSource } from "@/lib/api"
import { toast } from "@/lib/toast"

const SEARCH_FROM = 6

const SOURCE_GONE = new ApiError(409, { code: "ai_question_source_gone" })

function useCustomerMessage(origin: Origin | undefined) {
  const { data, error, hasNextPage, isFetchingNextPage, fetchNextPage, refetch } = useMessages(origin?.conversationId)
  const [pinned, setPinned] = useState(origin?.run?.messageId)
  const all = data?.pages.flatMap((p) => p.items) ?? []
  const { message, gone } = sourceMessage(all, pinned, !data || hasNextPage)
  if (message && !pinned) setPinned(message.id)
  const hunting = !!origin && !message && !gone && !error
  useEffect(() => {
    if (hunting && data && !isFetchingNextPage) void fetchNextPage()
  }, [hunting, data, isFetchingNextPage, fetchNextPage])
  return {
    message,
    gone: !!origin && gone,
    hunting,
    error: origin && !message && !gone ? error : null,
    retry: () => void (data ? fetchNextPage() : refetch()),
  }
}

function Sources({
  inboxId,
  known,
  value,
  disabled,
  onChange,
}: {
  inboxId: string
  known: AiRunSource[]
  value: string[]
  disabled: boolean
  onChange: (value: string[]) => void
}) {
  const { t } = useLingui()
  const [typed, setTyped] = useState("")
  const agent = useInboxAi(inboxId)
  const centers = useHelpCenters()
  const center = centers.data?.find((c) => c.inbox_id === inboxId)
  const reads = !!agent.data?.use_help_center
  const documents = useAiDocuments(inboxId)
  const articles = useCenterArticles(center?.id ?? "", reads)
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = articles
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage && !isFetchNextPageError) void fetchNextPage()
  }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage])

  const failed = [agent, centers, documents, articles].find((q) => q.error)
  if (failed) return <ErrorAlert error={failed.error} onRetry={() => void failed.refetch()} />
  if (!agent.data || !centers.data || !documents.data || (center && reads && !articles.data))
    return <Skeleton className="h-24 w-full" />

  const titles = new Map<string, string>()
  for (const s of known) if (s.title) titles.set(sourceKey(s), s.title)
  for (const d of documents.data) if (d.audience === "customers") titles.set(`document:${d.id}`, d.title)
  if (center && reads)
    for (const a of articles.data?.pages.flatMap((p) => p.items) ?? []) {
      if (toldOfArticle(a) !== "customers") continue
      const locales = a.translations.filter((x) => x.published_at).map((x) => x.locale)
      if (locales.length === 0) continue
      const first = locales.includes(center.default_locale) ? center.default_locale : locales[0]
      titles.set(`article:${a.id}`, articleTitle(a, first) || t`Untitled`)
    }
  if (titles.size === 0) return null
  const q = typed.trim().toLocaleLowerCase()
  const full = (key: string) => value.filter((v) => isArticle(v) === isArticle(key)).length >= SOURCES_MAX
  return (
    <div className="flex flex-col gap-2">
      <p className="flex items-center gap-1.5 text-sm font-medium">
        <Trans>Expected sources</Trans>
        <Optional />
      </p>
      <p className="text-[13px] text-muted-foreground">
        <Trans>The answer should use at least one of them.</Trans>
      </p>
      {titles.size > SEARCH_FROM && <SearchField label={t`Search`} value={typed} onChange={setTyped} />}
      <div className="max-h-48 overflow-y-auto p-0.5">
        <CheckList
          id="question-sources"
          label={t`Expected sources`}
          value={value}
          disabled={disabled}
          options={[...titles]
            .filter(([, title]) => title.toLocaleLowerCase().includes(q))
            .map(([key, title]) => ({
              value: key,
              title: <span dir="auto">{title}</span>,
              disabled: !value.includes(key) && full(key),
            }))}
          onChange={onChange}
        />
      </div>
    </div>
  )
}

export function QuestionInputs({
  inboxId,
  known = [],
  masked,
  values,
  text,
  busy,
  onChange,
}: {
  inboxId: string
  known?: AiRunSource[]
  masked: boolean
  values: QuestionFields
  text: "shown" | "loading" | "none"
  busy: boolean
  onChange: (change: Partial<QuestionFields>) => void
}) {
  const { t } = useLingui()
  const expectText = useExpectText()
  return (
    <>
      {text === "loading" && <Skeleton className="h-24 w-full" />}
      {text === "shown" && (
        <AreaField
          id="question-text"
          label={<Trans>Question</Trans>}
          hint={masked && <Trans>E-mail addresses, card numbers and IBANs are replaced when it is saved.</Trans>}
          rows={4}
          className="max-h-60"
          dir="auto"
          autoFocus
          maxLength={QUESTION_MAX}
          readOnly={busy}
          value={values.question}
          onChange={(question) => onChange({ question })}
        />
      )}
      <div className="flex flex-col gap-1.5">
        <p className="text-sm font-medium">
          <Trans>Expected result</Trans>
        </p>
        <RadioList
          id="question-expect"
          label={t`Expected result`}
          value={values.expect}
          disabled={busy}
          options={(["answer", "hand_over"] as const).map((v) => ({ value: v, title: expectText[v] }))}
          onChange={(expect) => onChange({ expect })}
        />
      </div>
      {values.expect === "answer" && (
        <Sources
          inboxId={inboxId}
          known={known}
          value={values.sources}
          disabled={busy}
          onChange={(sources) => onChange({ sources })}
        />
      )}
    </>
  )
}

export function QuestionDialog({
  inboxId,
  saved,
  origin,
  question = "",
  expect = "answer",
  locale,
  onClose,
}: {
  inboxId: string
  saved?: AiQuestion
  origin?: Origin
  question?: string
  expect?: AiQuestionExpect
  locale?: string
  onClose: () => void
}) {
  const { t } = useLingui()
  const errorText = useAiError()
  const { create, update } = useAiQuestionMutations(inboxId)
  const said = useCustomerMessage(origin)
  const [draft, setDraft] = useState<Partial<QuestionFields>>({})
  const base = saved ? questionFields(saved) : { question: said.message?.text ?? question, expect, sources: [] }
  const values = { ...base, ...draft }
  const run = saved ? update : create
  const gone = said.gone || (run.error instanceof ApiError && run.error.code === SOURCE_GONE.code)
  const ready = !!values.question.trim() && !gone && (!origin || !!said.message)
  const submit = () => {
    if (!ready || run.isPending) return
    const onSuccess = () => {
      toast(t`Saved.`)
      onClose()
    }
    if (saved) update.mutate({ id: saved.id, body: questionUpdate(saved, values) }, { onSuccess })
    else create.mutate(newQuestion(values, { origin, given: said.message, locale }), { onSuccess })
  }
  return (
    <PanelDialog
      title={saved ? <Trans>Question</Trans> : <Trans>Save question</Trans>}
      onClose={onClose}
      className="max-h-[calc(100svh-2rem)] overflow-y-auto sm:max-w-lg"
    >
      <form
        className="flex min-w-0 flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
        onKeyDown={(e) => onSaveKeys(e, { save: submit })}
      >
        <ErrorAlert error={said.error} onRetry={said.retry} />
        <QuestionInputs
          inboxId={inboxId}
          known={saved?.expected_sources}
          masked={!!(origin || saved?.message_id)}
          values={values}
          text={said.hunting ? "loading" : gone || said.error ? "none" : "shown"}
          busy={run.isPending}
          onChange={(change) => setDraft((d) => ({ ...d, ...change }))}
        />
        <ErrorAlert error={errorText(gone ? SOURCE_GONE : run.error)} />
        <SubmitRow submit={<Trans>Save</Trans>} busy={run.isPending} ready={ready} onCancel={onClose} />
      </form>
    </PanelDialog>
  )
}
