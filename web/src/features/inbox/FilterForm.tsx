import { Trans, useLingui } from "@lingui/react/macro"
import { useMemo } from "react"
import { useNavigate } from "react-router"

import { hostOf, useSlaText, useSourceText } from "@/components/common"
import { useFeedbackCategories } from "@/components/common/feedbackCategories"
import { FilterChips, FilterField, type ActiveFilter } from "@/components/shell/FilterChips"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Switch } from "@/components/ui/switch"
import { useBroadcasts } from "@/features/broadcasts/broadcastQueries"
import { useDocsSites } from "@/features/docs/queries"
import { useConversationFieldList } from "@/features/fields/ConversationFields"
import { FieldFilterSection, fieldFilterText } from "@/features/fields/FieldFilter"
import type { InboxAddress } from "@/features/inbox/address"
import type { SlaState } from "@/lib/api"
import { useChannelMap, useLabels, useMembers, useMyTeams, useTeams } from "@/lib/workspace"

const SLA_STATES: SlaState[] = ["breached", "due_soon", "on_track", "paused", "met"]
const CHANNELS = ["email", "chat", "app"] as const

type Choice = { key: string; label: string; any: string; options: [string, string][] }

function useSites(inboxId: string): [string, string][] {
  const docs = useDocsSites(inboxId, 90).data?.items
  const channels = useChannelMap()
  return useMemo(() => {
    const names = new Map<string, string>()
    for (const s of docs ?? []) names.set(s.origin, hostOf(s.origin))
    for (const ch of channels.values()) {
      if (ch.kind !== "chat" || (inboxId && ch.inbox_id !== inboxId)) continue
      for (const origin of ch.chat?.allowed_origins ?? []) names.set(origin, hostOf(origin))
    }
    return [...names].sort((a, b) => a[1].localeCompare(b[1]))
  }, [docs, channels, inboxId])
}

function useChoices(address: InboxAddress): Choice[] {
  const { t } = useLingui()
  const sourceText = useSourceText()
  const slaText = useSlaText()
  const members = useMembers().data ?? []
  const labels = useLabels().data ?? []
  const teams = useTeams().data ?? []
  const inMyTeam = useMyTeams().length > 0
  const sites = useSites(address.product)
  const categories = useFeedbackCategories(address.product || undefined).list
  const broadcastId = address.params.get("broadcast_id")
  const sent = useBroadcasts(address.product, ["sending", "active", "paused", "sent", "cancelled"]).data
  const broadcasts = (sent?.pages.flatMap((p) => p.items) ?? []).map((b): [string, string] => [b.id, b.name])
  if (broadcastId && !broadcasts.some(([id]) => id === broadcastId)) broadcasts.push([broadcastId, t`Broadcast`])
  const feedback = address.kind === "feedback"
  const choices: Choice[] = [
    {
      key: "kind",
      label: t`Kind`,
      any: t`Every type`,
      options: [
        ["chat", t`Support`],
        ["mail", t`Team mail`],
        ["feedback", t`Feedback`],
      ],
    },
    {
      key: "assignee",
      label: t`Assignee`,
      any: t`Everyone`,
      options:
        members.length > 1
          ? [
              ["me", t`Mine`],
              ["unassigned", t`Unassigned`],
            ]
          : [],
    },
    { key: "label_id", label: t`Label`, any: t`Any label`, options: labels.map((l) => [l.id, l.name]) },
    { key: "team_id", label: t`Team`, any: t`Any team`, options: teams.map((x) => [x.id, x.name]) },
    { key: "team", label: t`My teams`, any: t`Everyone`, options: inMyTeam ? [["mine", t`My teams`]] : [] },
    {
      key: "category",
      label: t`Category`,
      any: t`All`,
      options: feedback ? categories.map((c) => [c.key, c.name]) : [],
    },
    {
      key: "channel_kind",
      label: t`Channel`,
      any: t`All`,
      options: feedback ? [] : CHANNELS.map((k) => [k, sourceText[k]]),
    },
    { key: "site", label: t`Site`, any: t`Every site`, options: sites },
    {
      key: "origin",
      label: t`Origin`,
      any: t`Any conversation`,
      options: [
        ["support", t`Support only`],
        ["outbound", t`Replies to mail we sent`],
      ],
    },
    { key: "broadcast_id", label: t`Broadcast`, any: t`Any conversation`, options: broadcasts },
    { key: "sla_state", label: t`SLA`, any: t`Any state`, options: SLA_STATES.map((s) => [s, slaText[s]]) },
    {
      key: "order",
      label: t`Ordering`,
      any: t`Newest first`,
      options: [
        ["oldest", t`Waiting longest`],
        ["due", t`Due first`],
      ],
    },
  ]
  return choices.filter((c) => c.options.length > 0 || address.params.has(c.key))
}

export function FilterForm({
  address,
  onChange,
}: {
  address: InboxAddress
  onChange: (key: string, value: string) => void
}) {
  const choices = useChoices(address)
  const fields = useConversationFieldList()
  const { params } = address
  const field = [...params].find(([key]) => key.startsWith("field."))
  const fieldKey = field?.[0].slice("field.".length)
  const navigate = useNavigate()
  return (
    <div className="flex max-h-vh-70 flex-col gap-2 overflow-y-auto p-1" data-testid="inbox-filter">
      {choices.map((c) => (
        <FilterField key={c.key} label={c.label}>
          {(id) => (
            <NativeSelect
              id={id}
              size="sm"
              className="w-48"
              value={params.get(c.key) ?? ""}
              onChange={(e) => onChange(c.key, e.target.value)}
              data-testid={`filter-${c.key}`}
            >
              <NativeSelectOption value="">{c.any}</NativeSelectOption>
              {c.options.map(([value, label]) => (
                <NativeSelectOption key={value} value={value}>
                  {label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}
        </FilterField>
      ))}
      <FilterField label={<Trans>Unread only</Trans>}>
        {(id) => (
          <Switch
            id={id}
            checked={address.unread}
            onCheckedChange={(on) => onChange("unread", on ? "1" : "")}
            data-testid="filter-unread"
          />
        )}
      </FilterField>
      <FieldFilterSection
        fields={fields}
        value={field && fieldKey ? { key: fieldKey, value: field[1] } : undefined}
        onChange={(next) =>
          navigate(
            address.href({
              ...(field ? { [field[0]]: undefined } : {}),
              ...(next ? { [`field.${next.key}`]: next.value } : {}),
            })
          )
        }
      />
    </div>
  )
}

export function ActiveFilters({ address }: { address: InboxAddress }) {
  const { t } = useLingui()
  const navigate = useNavigate()
  const choices = useChoices(address)
  const fields = useConversationFieldList()
  const { params, href } = address
  const chips: ActiveFilter[] = []
  for (const c of choices) {
    const value = params.get(c.key)
    if (!value) continue
    chips.push({
      key: c.key,
      label: c.label,
      value: c.options.find(([v]) => v === value)?.[1] ?? value,
      onRemove: () => navigate(href({ [c.key]: undefined })),
    })
  }
  if (address.unread)
    chips.push({
      key: "unread",
      label: t`Read`,
      value: t`Unread only`,
      onRemove: () => navigate(href({ unread: undefined })),
    })
  for (const [key, value] of params) {
    const field = key.startsWith("field.") && fields.find((f) => `field.${f.key}` === key)
    if (field)
      chips.push({
        key,
        label: t`Field`,
        value: fieldFilterText(field, value, t`Yes`, t`No`),
        onRemove: () => navigate(href({ [key]: undefined })),
      })
  }
  return (
    <FilterChips filters={chips} onClear={() => navigate(href({ ...address.cleared, q: address.q || undefined }))} />
  )
}
