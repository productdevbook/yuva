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
import { useAiDocuments, useAiQuestionMutations, useInboxAi, usePublicArticles } from "@/features/settings/ai/queries"
import {
  customerText,
  isArticle,
  newQuestion,
  QUESTION_MAX,
  questionFields,
  questionUpdate,
  sourceKey,
  SOURCES_MAX,
  type Origin,
  type QuestionFields,
} from "@/features/settings/ai/savedQuestions"
import { useAiError, useExpectText } from "@/features/settings/ai/text"
import { AreaField } from "@/features/settings/inputs"
import type { AiQuestion, AiQuestionExpect, AiRunSource } from "@/lib/api"
import { toast } from "@/lib/toast"

const SEARCH_FROM = 6

function useCustomerText(origin: Origin | undefined) {
  const messages = useMessages(origin?.conversationId)
  const { data, error, hasNextPage, isFetchingNextPage, fetchNextPage, refetch } = messages
  const text = customerText(data?.pages.flatMap((p) => p.items) ?? [], origin?.run?.messageId)
  const hunting = !!origin && text === undefined && !error && (!data || hasNextPage)
  useEffect(() => {
    if (hunting && data && !isFetchingNextPage) void fetchNextPage()
  }, [hunting, data, isFetchingNextPage, fetchNextPage])
  return {
    text,
    hunting,
    error: origin && text === undefined ? error : null,
    retry: () => void (data ? fetchNextPage() : refetch()),
  }
}

function Sources({
  inboxId,
  known,
  value,
  onChange,
}: {
  inboxId: string
  known: AiRunSource[]
  value: string[]
  onChange: (value: string[]) => void
}) {
  const { t } = useLingui()
  const [typed, setTyped] = useState("")
  const agent = useInboxAi(inboxId)
  const centers = useHelpCenters()
  const center = centers.data?.find((c) => c.inbox_id === inboxId)
  const reads = !!agent.data?.use_help_center
  const documents = useAiDocuments(inboxId)
  const articles = usePublicArticles(center?.id ?? "", reads)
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
  const expectText = useExpectText()
  const { create, update } = useAiQuestionMutations(inboxId)
  const said = useCustomerText(origin)
  const [draft, setDraft] = useState<Partial<QuestionFields>>({})
  const base = saved ? questionFields(saved) : { question: said.text ?? question, expect, sources: [] }
  const values = { ...base, ...draft }
  const set = (change: Partial<QuestionFields>) => setDraft((d) => ({ ...d, ...change }))
  const run = saved ? update : create
  const ready = !!values.question.trim() && !said.hunting
  const submit = () => {
    if (!ready || run.isPending) return
    const onSuccess = () => {
      toast(t`Saved.`)
      onClose()
    }
    if (saved) update.mutate({ id: saved.id, body: questionUpdate(saved, values) }, { onSuccess })
    else create.mutate(newQuestion(values, { origin, given: said.text, locale }), { onSuccess })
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
        {said.hunting ? (
          <Skeleton className="h-24 w-full" />
        ) : (
          <AreaField
            id="question-text"
            label={<Trans>Question</Trans>}
            hint={
              (origin || saved?.message_id) && (
                <Trans>E-mail addresses, card numbers and IBANs are replaced when it is saved.</Trans>
              )
            }
            rows={4}
            className="max-h-60"
            dir="auto"
            autoFocus
            maxLength={QUESTION_MAX}
            value={values.question}
            onChange={(v) => set({ question: v })}
          />
        )}
        <ErrorAlert error={said.error} onRetry={said.retry} />
        <div className="flex flex-col gap-1.5">
          <p className="text-sm font-medium">
            <Trans>Expected result</Trans>
          </p>
          <RadioList
            id="question-expect"
            label={t`Expected result`}
            value={values.expect}
            options={(["answer", "hand_over"] as const).map((v) => ({ value: v, title: expectText[v] }))}
            onChange={(v) => set({ expect: v })}
          />
        </div>
        {values.expect === "answer" && (
          <Sources
            inboxId={inboxId}
            known={saved?.expected_sources ?? []}
            value={values.sources}
            onChange={(sources) => set({ sources })}
          />
        )}
        <ErrorAlert error={errorText(run.error)} />
        <SubmitRow submit={<Trans>Save</Trans>} busy={run.isPending} ready={ready} onCancel={onClose} />
      </form>
    </PanelDialog>
  )
}
