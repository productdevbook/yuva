import { useLingui } from "@lingui/react/macro"

import { byPosition } from "@/features/fields/value"
import type { InboxAddress } from "@/features/inbox/address"
import { useSentBroadcasts, useSites } from "@/features/inbox/filters/queries"
import { AI_REASONS, AI_STATES, useAiStateText, useReasonText } from "@/features/settings/ai/reasons"
import { useAi } from "@/features/settings/ai/useAi"
import type { SlaState } from "@/lib/api"
import { useFeedbackCategories } from "@/lib/categories"
import { PRIORITIES, useEnumText } from "@/lib/enums"
import { useSourceText } from "@/lib/source"
import { useSlaText } from "@/lib/useSla"
import { useCustomFields, useLabels, useMembers, useMyTeams, useTeams } from "@/lib/workspace"

const SLA_STATES: SlaState[] = ["breached", "due_soon", "on_track", "paused", "met"]
const CHANNELS = ["email", "chat", "app"] as const

export type Choice = {
  key: string
  label: string
  options: [string, string][]
  several?: boolean
  input?: "text" | "number" | "date"
}

export function useChoices(address: InboxAddress): Choice[] {
  const { t } = useLingui()
  const sourceText = useSourceText()
  const slaText = useSlaText()
  const text = useEnumText()
  const aiText = useAiStateText()
  const reasonText = useReasonText()
  const ai = !!useAi().data?.connection || address.params.has("ai_state") || address.params.has("ai_reason")
  const members = useMembers().data ?? []
  const labels = useLabels().data ?? []
  const teams = useTeams().data ?? []
  const inMyTeam = useMyTeams().length > 0
  const sites = useSites(address.product)
  const broadcasts = useSentBroadcasts(address.product)
  const categories = useFeedbackCategories(address.product || undefined).list
  const fields = useCustomFields("conversation").data ?? []
  const feedback = address.kind === "feedback"
  const article = address.params.get("help_article_id")
  const choices: Choice[] = [
    {
      key: "kind",
      label: t`Kind`,
      options: [
        ["chat", t`Support`],
        ["mail", t`Team mail`],
        ["feedback", t`Feedback`],
      ],
    },
    {
      key: "assignee",
      label: t`Assignee`,
      options:
        members.length > 1 || address.params.has("assignee")
          ? [
              ["me", t`Mine`],
              ["unassigned", t`Unassigned`],
            ]
          : [],
    },
    { key: "unread", label: t`Read`, options: [["1", t`Unread only`]] },
    { key: "priority", label: t`Priority`, several: true, options: PRIORITIES.map((p) => [p, text.priority[p]]) },
    { key: "label_id", label: t`Label`, options: labels.map((l) => [l.id, l.name]) },
    { key: "team_id", label: t`Team`, options: teams.map((x) => [x.id, x.name]) },
    { key: "team", label: t`My teams`, options: inMyTeam ? [["mine", t`My teams`]] : [] },
    { key: "category", label: t`Category`, options: feedback ? categories.map((c) => [c.key, c.name]) : [] },
    { key: "channel_kind", label: t`Channel`, options: feedback ? [] : CHANNELS.map((k) => [k, sourceText[k]]) },
    { key: "site", label: t`Site`, options: sites },
    {
      key: "origin",
      label: t`Origin`,
      options: [
        ["support", t`Support only`],
        ["outbound", t`Replies to mail we sent`],
      ],
    },
    {
      key: "automatic",
      label: t`Automatic mail`,
      options:
        address.view === "automatic"
          ? []
          : [
              ["true", t`Only automatic mail`],
              ["false", t`Without automatic mail`],
            ],
    },
    { key: "broadcast_id", label: t`Broadcast`, options: broadcasts },
    { key: "help_article_id", label: t`Article`, options: article ? [[article, t`About one article`]] : [] },
    { key: "sla_state", label: t`SLA`, options: SLA_STATES.map((s) => [s, slaText[s]]) },
    {
      key: "ai_state",
      label: t`AI agent`,
      several: true,
      options: ai && address.view !== "ai" ? AI_STATES.map((s) => [s, aiText[s]]) : [],
    },
    {
      key: "ai_reason",
      label: t`Handover reason`,
      several: true,
      options: ai && address.view !== "ai" ? AI_REASONS.map((r) => [r, reasonText(r) ?? r]) : [],
    },
    ...fields.toSorted(byPosition).map((f): Choice => ({
      key: `field.${f.key}`,
      label: f.name,
      input: f.type === "checkbox" || f.type === "select" ? undefined : f.type,
      options:
        f.type === "checkbox"
          ? [
              ["true", t`Yes`],
              ["false", t`No`],
            ]
          : f.options.map((o) => [o, o]),
    })),
    {
      key: "order",
      label: t`Ordering`,
      options: [
        ["oldest", t`Waiting longest`],
        ["due", t`Due first`],
        ["priority", t`Highest priority first`],
        ["recent", t`Latest activity`],
      ],
    },
  ]
  return choices.filter((c) => c.options.length > 0 || c.input || address.params.has(c.key))
}
