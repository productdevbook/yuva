import { useLingui } from "@lingui/react/macro"
import { XIcon } from "lucide-react"

import { Choices } from "@/components/Choices"
import { ErrorAlert } from "@/components/ErrorAlert"
import { IconButton } from "@/components/IconButton"
import { PickSelect } from "@/components/PickSelect"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { TagChip } from "@/features/contact/TagChips"
import { ManyField } from "@/features/settings/inputs"
import { useWebhooks } from "@/features/settings/queries"
import { MAX_TAGS, type ActionDraft } from "@/features/settings/rules/draft"
import { CONTACT_TAG_ACTIONS, useAutomationText } from "@/features/settings/rules/text"
import type { AutomationAction } from "@/lib/api"
import { PRIORITIES, useEnumText } from "@/lib/enums"
import { useSession } from "@/lib/session"
import {
  memberName,
  useCannedReplies,
  useContactTags,
  useInboxMembers,
  useLabels,
  useMembers,
  useTeams,
} from "@/lib/workspace"

const STATUSES = ["open", "pending", "closed"] as const

type Pick = "member_id" | "team_id" | "canned_reply_id" | "webhook_id"

export function ActionRow({
  a,
  inboxId,
  personal,
  onChange,
  onRemove,
}: {
  a: ActionDraft
  inboxId: string
  personal: boolean
  onChange: (next: ActionDraft) => void
  onRemove: () => void
}) {
  const { t } = useLingui()
  const { canManage } = useSession()
  const text = useAutomationText()
  const enums = useEnumText()
  const labels = useLabels().data ?? []
  const tags = useContactTags(CONTACT_TAG_ACTIONS.includes(a.type))
  const all = useMembers().data ?? []
  const readers = useInboxMembers(inboxId || undefined).data
  const members = ((inboxId && readers) || all).map((m): [string, string] => [m.id, memberName(m)])
  const teams = useTeams().data ?? []
  const replies = useCannedReplies().data ?? []
  const hooks = useWebhooks(undefined, canManage && a.type === "send_webhook").data ?? []
  const pick = (key: Pick, label: string, placeholder: string, options: [string, string][]) => (
    <PickSelect
      label={label}
      placeholder={placeholder}
      value={a[key] ?? ""}
      options={options}
      onChange={(value) => onChange({ ...a, [key]: value })}
    />
  )
  const many = (key: "label_ids" | "member_ids", options: [string, string][]) => (
    <ManyField
      id={`action-${a.id}`}
      label={<span className="sr-only">{text.action[a.type]}</span>}
      hint={options.length === 0 && t`Nothing to pick from yet.`}
      value={a[key] ?? []}
      options={options}
      onChange={(value) => onChange({ ...a, [key]: value })}
    />
  )
  const tagPick = () => {
    const picked = a.tag_ids ?? []
    const known = picked.filter((id) => tags.data?.some((x) => x.id === id))
    if (tags.isPending) return <Skeleton className="h-8 w-full" />
    if (!tags.data) return <ErrorAlert error={tags.error} onRetry={() => void tags.refetch()} />
    return (
      <ManyField
        id={`action-${a.id}`}
        label={<span className="sr-only">{text.action[a.type]}</span>}
        hint={tags.data.length === 0 && t`No tags yet`}
        error={known.length < picked.length && t`A people tag was deleted`}
        value={known}
        options={tags.data.map((x) => [x.id, <TagChip key={x.id} tag={x} />])}
        onChange={(tag_ids) => tag_ids.length <= MAX_TAGS && onChange({ ...a, tag_ids })}
      />
    )
  }
  const body = (type: AutomationAction["type"]): React.ReactNode => {
    switch (type) {
      case "add_labels":
      case "remove_labels":
        return many(
          "label_ids",
          labels.map((l) => [l.id, l.name])
        )
      case "add_contact_tags":
      case "remove_contact_tags":
        return tagPick()
      case "assign_member":
      case "forward_to_member":
        return pick("member_id", t`Member`, t`Pick a member`, members)
      case "assign_team":
        return pick(
          "team_id",
          t`Team`,
          t`Pick a team`,
          teams.map((x) => [x.id, x.name])
        )
      case "send_reply":
        return pick(
          "canned_reply_id",
          t`Canned reply`,
          t`Pick a canned reply`,
          replies.map((r) => [r.id, r.title])
        )
      case "send_webhook":
        return pick(
          "webhook_id",
          t`Webhook endpoint`,
          t`Pick an endpoint`,
          hooks.map((h) => [h.id, h.description || new URL(h.url).host])
        )
      case "set_priority":
        return (
          <Choices
            size="sm"
            label={t`Priority`}
            value={a.priority ?? "normal"}
            options={PRIORITIES.map((p) => [p, enums.priority[p]] as const)}
            onChange={(priority) => onChange({ ...a, priority })}
          />
        )
      case "set_status":
        return (
          <Choices
            size="sm"
            label={t`Status`}
            value={a.status ?? "closed"}
            options={STATUSES.map((s) => [s, enums.status[s]] as const)}
            onChange={(status) => onChange({ ...a, status })}
          />
        )
      case "snooze":
        return (
          <label className="flex items-center gap-2">
            <Input
              type="number"
              min={1}
              max={525600}
              className="w-28"
              value={a.snooze_minutes ?? ""}
              onChange={(e) =>
                onChange({ ...a, snooze_minutes: e.target.value === "" ? undefined : Number(e.target.value) })
              }
            />
            {t`minutes`}
          </label>
        )
      case "add_note":
        return (
          <Textarea
            aria-label={t`Note`}
            placeholder={t`Only the team sees this`}
            rows={3}
            maxLength={10000}
            value={a.body ?? ""}
            onChange={(e) => onChange({ ...a, body: e.target.value })}
          />
        )
      case "star":
        return personal ? t`Stars the mail for you.` : many("member_ids", members)
      case "archive":
        return t`Moves the mail to the Archive.`
      case "trash":
        return t`Moves the mail to the Trash. Runs after the other actions.`
      case "assign_pool":
        return t`After the other rules have run, the conversation goes to the team's pool, or the product's when it has no team.`
      default:
        return null
    }
  }
  return (
    <li className="flex flex-col gap-2 border-b pb-3 text-sm">
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate font-medium">{text.action[a.type]}</span>
        <IconButton type="button" label={t`Remove action`} onClick={onRemove}>
          <XIcon />
        </IconButton>
      </div>
      <div className="text-muted-foreground">{body(a.type)}</div>
    </li>
  )
}
