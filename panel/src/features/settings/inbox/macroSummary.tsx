import { plural } from "@lingui/core/macro"
import { Trans, useLingui } from "@lingui/react/macro"

import { LabelPill } from "@/components/LabelPill"
import type { Macro } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { formatSpan } from "@/lib/format"
import { memberName, useLabels, useMembers } from "@/lib/workspace"

export function useMacroSummary() {
  const { t, i18n } = useLingui()
  const text = useEnumText()
  const labels = useLabels().data ?? []
  const members = useMembers().data ?? []
  const pills = (ids: string[] | undefined) =>
    (ids ?? [])
      .map((id) => labels.find((l) => l.id === id))
      .filter((l) => l !== undefined)
      .map((l) => <LabelPill key={l.id} name={l.name} color={l.color} />)
  return (m: Pick<Macro, "body" | "actions" | "files">): React.ReactNode[] => {
    const a = m.actions
    const parts: React.ReactNode[] = [m.body ? t`Reply` : t`Actions only`]
    if (m.files.length > 0) parts.push(plural(m.files.length, { one: "# attachment", other: "# attachments" }))
    const add = pills(a.add_labels)
    if (add.length > 0)
      parts.push(
        <span key="add" className="inline-flex flex-wrap items-center gap-1">
          <Trans>add {add}</Trans>
        </span>
      )
    const drop = pills(a.remove_labels)
    if (drop.length > 0)
      parts.push(
        <span key="drop" className="inline-flex flex-wrap items-center gap-1">
          <Trans>remove {drop}</Trans>
        </span>
      )
    if (a.snooze_minutes !== undefined) {
      const span = formatSpan(a.snooze_minutes * 60, i18n.locale)
      parts.push(t`snooze ${span}`)
    } else if (a.status) {
      const status = text.status[a.status]
      parts.push(t`Status: ${status}`)
    }
    if (a.priority) {
      const priority = text.priority[a.priority]
      parts.push(t`Priority: ${priority}`)
    }
    if (a.assignee_id === null) parts.push(t`unassign`)
    else if (a.assignee_id) {
      const m = members.find((x) => x.id === a.assignee_id)
      const who = m ? memberName(m) : t`a former member`
      parts.push(t`assign to ${who}`)
    }
    return parts
  }
}

export function Summary({ parts }: { parts: React.ReactNode[] }) {
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-0.5 text-[13px] text-muted-foreground">
      {parts.map((p, n) => (
        <span key={n} className="inline-flex items-center gap-1">
          {n > 0 && <span aria-hidden>·</span>}
          {p}
        </span>
      ))}
    </span>
  )
}
