import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { ChevronRightIcon } from "lucide-react"
import { useState } from "react"
import { Link } from "@hamur/adapter-react"

import { EmptyPage } from "@/components/EmptyPage"
import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { ConfirmButton, Dot, KeyValues, Segments } from "@/components/SettingsBlocks"
import { Card, PreviewBox, SearchRows } from "@/components/SettingsCard"
import { SubmitRow } from "@/components/SubmitRow"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { articleLink, useHelpCenters } from "@/features/help/centerQueries"
import { useStillMoving } from "@/features/settings/ai/Knowledge"
import { QuestionDialog } from "@/features/settings/ai/QuestionDialog"
import { isOff } from "@/features/settings/ai/savedQuestions"
import { useAiQuestionMutations, useAiQuestions, useQuestionRun } from "@/features/settings/ai/queries"
import { textLink, useAiError, useExpectText, useMoney, useOutcomeText } from "@/features/settings/ai/text"
import { useReasonText } from "@/features/settings/ai/reasons"
import { Loaded } from "@/features/settings/Loaded"
import { ApiError, type AiQuestion, type AiQuestionRunError, type AiRunSource, type AiVerdict } from "@/lib/api"
import { formatDateTime } from "@/lib/format"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"

function useVerdictText(): Record<AiVerdict, string> {
  const { t } = useLingui()
  return {
    right: t({ message: "Right", context: "an answer of the AI agent" }),
    wrong: t({ message: "Wrong", context: "an answer of the AI agent" }),
  }
}

function useRunErrorText(): Record<AiQuestionRunError, string> {
  const { t } = useLingui()
  return {
    budget: t`Not answered in the last run: the budget is spent.`,
    provider: t`Not answered in the last run: the provider did not answer.`,
    unavailable: t`Not answered in the last run: the agent or the customer’s conversation could not be used.`,
  }
}

function Fact({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <span className="inline-flex min-w-0 flex-wrap items-center gap-x-1.5">
      <span className="font-medium">{label}</span>
      {children}
    </span>
  )
}

function Summary({ q }: { q: AiQuestion }) {
  const outcomes = useOutcomeText()
  const expectText = useExpectText()
  const verdicts = useVerdictText()
  const errors = useRunErrorText()
  const { last, previous } = q
  const sources = last?.sources.flatMap((s) => s.title ?? []).join(" · ")
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-1">
      <span className="line-clamp-2 text-sm font-medium wrap-anywhere" dir="auto">
        {q.question}
      </span>
      <span className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-muted-foreground">
        <Fact label={<Trans>Expected result</Trans>}>{expectText[q.expect]}</Fact>
        <Fact label={<Trans>Came out now</Trans>}>
          {last ? (
            <Dot tone={isOff(q) ? "late" : "good"}>{outcomes[last.outcome] ?? last.outcome}</Dot>
          ) : (
            <Trans>Not run yet</Trans>
          )}
          {last && !last.as_expected && <Trans>Not as expected</Trans>}
        </Fact>
        {previous && (
          <Fact label={<Trans>The time before</Trans>}>{outcomes[previous.outcome] ?? previous.outcome}</Fact>
        )}
        {sources && (
          <Fact label={<Trans>Sources</Trans>}>
            <bdi className="wrap-anywhere">{sources}</bdi>
          </Fact>
        )}
        {last?.verdict && <Fact label={<Trans>Your team’s verdict</Trans>}>{verdicts[last.verdict]}</Fact>}
      </span>
      {q.run_error && !q.waiting && (
        <span className="text-[13px] text-destructive">{errors[q.run_error] ?? q.run_error}</span>
      )}
    </span>
  )
}

function SourceList({ inboxId, sources }: { inboxId: string; sources: AiRunSource[] }) {
  const center = useHelpCenters().data?.find((c) => c.inbox_id === inboxId)
  if (sources.length === 0) return "–"
  const linkOf = (s: AiRunSource) =>
    s.document_id
      ? textLink(inboxId, s.document_id)
      : s.article_id && center
        ? articleLink(center.id, s.article_id)
        : undefined
  return (
    <ul className="flex flex-col gap-0.5">
      {sources.map((s, n) => {
        const to = linkOf(s)
        return (
          <li key={n} dir="auto">
            {!s.title ? (
              <span className="text-muted-foreground">
                <Trans>No longer available</Trans>
              </span>
            ) : to ? (
              <Link to={to} className="font-medium text-primary hover:underline">
                {s.title}
              </Link>
            ) : (
              s.title
            )}
          </li>
        )
      })}
    </ul>
  )
}

function Outcome({
  result,
  lang,
}: {
  result: Pick<NonNullable<AiQuestion["previous"]>, "outcome" | "reason" | "text" | "ran_at">
  lang?: string
}) {
  const { i18n } = useLingui()
  const outcomes = useOutcomeText()
  const reasonText = useReasonText()
  return (
    <div className="flex flex-col gap-1.5">
      <p>
        {outcomes[result.outcome] ?? result.outcome}
        <span className="text-muted-foreground"> · {formatDateTime(result.ran_at, i18n.locale)}</span>
      </p>
      {result.reason && <p className="text-muted-foreground">{reasonText(result.reason)}</p>}
      {result.text && (
        <PreviewBox>
          <p className="break-words whitespace-pre-wrap" dir="auto" lang={lang}>
            {result.text}
          </p>
        </PreviewBox>
      )}
    </div>
  )
}

function Detail({ q }: { q: AiQuestion }) {
  const { t } = useLingui()
  const { canManage } = useSession()
  const { exact } = useMoney()
  const expectText = useExpectText()
  const verdicts = useVerdictText()
  const errorText = useAiError()
  const { update, remove } = useAiQuestionMutations(q.inbox_id)
  const [editing, setEditing] = useState(false)
  const { last, previous } = q
  const rows: [React.ReactNode, React.ReactNode][] = [[t`Expected result`, expectText[q.expect]]]
  if (q.expected_sources.length > 0)
    rows.push([t`Expected sources`, <SourceList key="expected" inboxId={q.inbox_id} sources={q.expected_sources} />])
  if (last) {
    rows.push([t`Came out now`, <Outcome key="last" result={last} lang={last.language} />])
    rows.push([
      t`Sources`,
      <div key="sources" className="flex flex-col gap-1">
        <SourceList inboxId={q.inbox_id} sources={last.sources} />
        {last.source_as_expected !== undefined && (
          <p className={last.source_as_expected ? "text-muted-foreground" : "text-destructive"}>
            {last.source_as_expected ? (
              <Trans>An expected source was used.</Trans>
            ) : (
              <Trans>No expected source was used.</Trans>
            )}
          </p>
        )}
      </div>,
    ])
  }
  if (previous) rows.push([t`The time before`, <Outcome key="previous" result={previous} />])
  if (last?.model) rows.push([t`Model`, last.model])
  if (last?.cost_usd !== undefined) rows.push([t`Cost`, exact(last.cost_usd)])
  const judge = (verdict: AiVerdict | "") => {
    if (!last || !verdict || update.isPending) return
    update.mutate(
      { id: q.id, body: { verdict, ran_at: last.ran_at } },
      { onError: (error) => toast(errorText(error) ?? "") }
    )
  }
  const title = q.question.length > 80 ? `${q.question.slice(0, 80)}…` : q.question
  return (
    <div className="flex flex-col gap-4 border-t bg-band/60 px-4 py-3 sm:px-[18px]">
      <p className="text-sm wrap-anywhere whitespace-pre-wrap" dir="auto">
        {q.question}
      </p>
      <KeyValues rows={rows} />
      {last?.text && canManage && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[13px]">
          <span>
            <Trans>Is this answer right?</Trans>
          </span>
          <Segments<AiVerdict | "">
            label={t`Is this answer right?`}
            value={last.verdict ?? ""}
            options={[
              ["right", verdicts.right],
              ["wrong", verdicts.wrong],
            ]}
            onChange={judge}
          />
        </div>
      )}
      {canManage && (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" className="max-sm:h-10" onClick={() => setEditing(true)}>
            <Trans>Edit</Trans>
          </Button>
          <ConfirmButton
            title={<Trans>Delete “{title}”?</Trans>}
            description={<Trans>This cannot be undone.</Trans>}
            confirm={<Trans>Delete</Trans>}
            run={() => remove.mutateAsync(q.id)}
          >
            <Trans>Delete…</Trans>
          </ConfirmButton>
        </div>
      )}
      {editing && <QuestionDialog inboxId={q.inbox_id} saved={q} onClose={() => setEditing(false)} />}
    </div>
  )
}

function Row({ q, open, onToggle }: { q: AiQuestion; open: boolean; onToggle: () => void }) {
  const { t } = useLingui()
  return (
    <div role="listitem" className="border-t first:border-t-0">
      <button
        type="button"
        aria-expanded={open}
        className="flex min-h-12 w-full items-start gap-3 px-4 py-2.5 text-start outline-none hover:bg-muted/60 focus-visible:bg-muted sm:px-[18px]"
        onClick={onToggle}
      >
        <ChevronRightIcon
          className={cn(
            "mt-0.5 size-4 shrink-0 text-muted-foreground rtl:rotate-180",
            open && "rotate-90 rtl:rotate-90"
          )}
        />
        <Summary q={q} />
        {q.waiting && <Spinner aria-label={t`Waiting`} className="mt-0.5" />}
      </button>
      {open && <Detail q={q} />}
    </div>
  )
}

function StillWaiting({ count }: { count: number }) {
  return (
    <Plural value={count} one="# question is still to be answered." other="# questions are still to be answered." />
  )
}

function RunDialog({ inboxId, onClose }: { inboxId: string; onClose: () => void }) {
  const errorText = useAiError()
  const { exact } = useMoney()
  const { estimate, start } = useQuestionRun(inboxId)
  const plan = estimate.isFetching ? undefined : estimate.data
  const cost = plan && exact(plan.estimated_cost_usd)
  const busy = !!plan && plan.waiting > 0
  const { error } = start
  const submit = () => {
    if (!plan || busy || estimate.error || start.isPending) return
    start.mutate(plan.estimated_cost_usd, {
      onSuccess: onClose,
      onError: (err) => {
        if (err instanceof ApiError && err.code === "confirm_cost_mismatch") void estimate.refetch()
      },
    })
  }
  return (
    <PanelDialog title={<Trans>Run again</Trans>} onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        {estimate.isFetching ? (
          <Skeleton className="h-10 w-full" />
        ) : estimate.error ? (
          <ErrorAlert error={errorText(estimate.error)} onRetry={() => void estimate.refetch()} />
        ) : (
          plan && (
            <p className="text-sm">
              {busy ? (
                <StillWaiting count={plan.waiting} />
              ) : (
                <>
                  <Plural
                    value={plan.questions}
                    one="The agent answers # question again. Nothing is sent to customers."
                    other="The agent answers # questions again. Nothing is sent to customers."
                  />{" "}
                  <Trans>This is expected to cost about {cost} and counts towards the budget.</Trans>
                </>
              )}
            </p>
          )
        )}
        <ErrorAlert error={errorText(error)} />
        <SubmitRow
          submit={<Trans>Run again</Trans>}
          busy={start.isPending}
          ready={!!plan && !busy && !estimate.error}
          onCancel={onClose}
        />
      </form>
    </PanelDialog>
  )
}

export function Questions({ inboxId, onAdd }: { inboxId: string; onAdd: () => void }) {
  const { t } = useLingui()
  const { canManage } = useSession()
  const list = useAiQuestions(inboxId)
  const waiting = list.data?.filter((q) => q.waiting).length ?? 0
  const moving = useStillMoving(waiting)
  useAiQuestions(inboxId, moving)
  const [open, setOpen] = useState("")
  const [asking, setAsking] = useState(false)
  const some = !!list.data?.length
  return (
    <Card
      title={some && <Trans>Saved questions</Trans>}
      text={some && <Trans>Run them again after a change to see what comes out differently.</Trans>}
      rows={
        <Loaded query={list}>
          {(items) =>
            items.length === 0 ? (
              <EmptyPage
                title={<Trans>No saved questions yet</Trans>}
                text={
                  <Trans>
                    Save what customers ask, here or in Try it. Run the questions again after a change to see what comes
                    out differently.
                  </Trans>
                }
                action={
                  canManage && (
                    <Button size="sm" onClick={onAdd}>
                      <Trans>Add question</Trans>
                    </Button>
                  )
                }
              />
            ) : (
              <SearchRows items={items} text={(q) => q.question} label={t`Search`}>
                {(shown) =>
                  shown.length > 0 && (
                    <div role="list" aria-label={t`Saved questions`} className="border-t">
                      {shown.map((q) => (
                        <Row
                          key={q.id}
                          q={q}
                          open={open === q.id}
                          onToggle={() => setOpen(open === q.id ? "" : q.id)}
                        />
                      ))}
                    </div>
                  )
                }
              </SearchRows>
            )
          }
        </Loaded>
      }
      foot={
        some &&
        (canManage || waiting > 0) && (
          <>
            <p role="status">{waiting > 0 && <StillWaiting count={waiting} />}</p>
            {canManage && (
              <Button size="sm" variant="outline" disabled={moving} onClick={() => setAsking(true)}>
                {moving && <Spinner data-icon="inline-start" />}
                <Trans>Run again</Trans>
              </Button>
            )}
            {asking && <RunDialog inboxId={inboxId} onClose={() => setAsking(false)} />}
          </>
        )
      }
    />
  )
}
