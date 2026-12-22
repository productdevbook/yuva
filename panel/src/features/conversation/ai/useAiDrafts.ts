import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useState } from "react"

import {
  expectsRun,
  isAnswering,
  isOlder,
  RUN_MS,
  runOf,
  runWithoutDraft,
  waitingMessage,
} from "@/features/conversation/ai/runs"
import { drafts } from "@/features/settings/ai/changes"
import { inboxAi } from "@/features/settings/ai/queries"
import { useAi } from "@/features/settings/ai/useAi"
import { api, unwrap, type AiRun, type Conversation, type Inbox, type Message } from "@/lib/api"
import { useErrorText } from "@/lib/errors"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"
import { isSupport } from "@/lib/workspace"

const NONE: AiRun[] = []

type Asked = { scene: string; run: string | null | undefined; draft?: string }

export function useAiDrafts({
  c,
  inbox,
  editable,
  shown,
  suggestion,
}: {
  c: Conversation
  inbox?: Inbox
  editable: boolean
  shown: Message[]
  suggestion?: Message
}) {
  const qc = useQueryClient()
  const { workspaceId: ws, canManage } = useSession()
  const errorText = useErrorText()
  const [requested, setRequested] = useState<(Asked & { id: string }) | null>(null)
  const [late, setLate] = useState(false)
  const [why, setWhy] = useState<string | null>(null)
  const [saving, setSaving] = useState<AiRun | null>(null)
  const path = { conversationId: c.id }
  const key = keys.aiRuns(ws, c.id)
  const agent = useQuery({
    ...inboxAi(ws, c.inbox_id),
    enabled: !!inbox && isSupport(inbox),
    staleTime: 5 * 60_000,
  }).data
  const ready = !!agent?.set_up
  const ai = useAi(false, ready).data
  const waiting = editable && !c.spam ? waitingMessage(shown) : undefined
  const older = isOlder(suggestion, waiting)
  const scene = `${suggestion?.id}:${waiting?.id}`
  const drafting = !!c.channel_id && !!agent && drafts(agent.channels, c.channel_id)
  const stored = useQuery({
    queryKey: key,
    queryFn: () =>
      unwrap(api.GET("/v1/conversations/{conversationId}/ai-runs", { params: { path, query: { limit: 100 } } })).then(
        (r) => r.items
      ),
    enabled: ready,
    refetchInterval: (q) => {
      const known = q.state.data ?? NONE
      const asked = !!requested && !late && !known.some((r) => r.id === requested.id)
      const own = drafting && (!suggestion || older) && expectsRun(known.filter(isAnswering), waiting)
      return asked ? 2_000 : own && 5_000
    },
  }).data
  const runs = stored ?? NONE
  const answering = runs.filter(isAnswering)
  const newest = stored && (answering[0]?.id ?? null)

  const done = !!requested && runs.some((r) => r.id === requested.id)
  const overtaken =
    !!requested &&
    ((requested.run !== undefined && newest !== requested.run) || (!!suggestion && suggestion.id !== requested.draft))
  const ended = done || overtaken
  useEffect(() => {
    if (!requested || done) return
    const timer = setTimeout(() => setLate(true), RUN_MS)
    return () => clearTimeout(timer)
  }, [requested, done])

  const request = useMutation({
    mutationFn: (_asked: Asked) =>
      unwrap(api.POST("/v1/conversations/{conversationId}/ai-draft", { params: { path } })),
    onSuccess: ({ run_id }, asked) => setRequested({ ...asked, id: run_id }),
  })
  const verdict = useMutation({
    mutationFn: (run: AiRun) =>
      unwrap(
        api.PUT("/v1/ai/runs/{runId}/verdict", {
          params: { path: { runId: run.id } },
          body: { verdict: run.verdict === "wrong" ? "right" : "wrong" },
        })
      ),
    onSuccess: (saved) => qc.setQueryData<AiRun[]>(key, (all) => all?.map((r) => (r.id === saved.id ? saved : r))),
    onError: (e) => toast(errorText(e)),
  })

  const writing = request.isPending || (!!requested && !ended && !late)
  const stopped = ai?.connection?.state === "failing" || ai?.spending?.state === "spent"
  const explained = [suggestion, ...shown.toReversed()].filter((m) => runOf(runs, m?.id))
  const canSave = (run: AiRun) => canManage && editable && !c.spam && run.verdict === "wrong"
  return {
    offered:
      editable && !c.spam && ready && !!ai?.connection && shown.some((m) => m.direction === "in" && !!m.body.trim()),
    request: () => {
      if (writing) return
      setLate(false)
      request.mutate({ scene, run: newest, draft: suggestion?.id })
    },
    writing,
    error: request.variables?.scene === scene ? request.error : null,
    late: late && !ended && requested?.scene === scene,
    undrafted: runWithoutDraft({
      runs: runs.filter((r) => r.purpose === "draft"),
      shown,
      waiting,
      draft: suggestion,
      requested: requested?.id,
    }),
    stopped: stopped && !!waiting && (!suggestion || older),
    spent: ai?.spending?.state === "spent",
    isOlder: (m: Message) => isOlder(m, waiting),
    runs,
    runOf: (m: Message) => runOf(runs, m.id),
    target: (focused?: string) => explained.find((m) => m?.id === focused) ?? explained[0],
    why,
    toggleWhy: (messageId: string) => setWhy((id) => (id === messageId ? null : messageId)),
    canSave,
    savable: (focused?: string) => {
      const wrong = explained.flatMap((m) => runOf(runs, m?.id) ?? []).filter(canSave)
      return wrong.find((r) => r.reply_message_id === focused) ?? wrong[0]
    },
    saving,
    setSaving,
    toggleWrong: (run: AiRun) => {
      if (!verdict.isPending) verdict.mutate(run)
    },
  }
}

export type AiDrafts = ReturnType<typeof useAiDrafts>
