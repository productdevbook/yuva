import { Trans, useLingui } from "@lingui/react/macro"
import { ChevronRightIcon } from "lucide-react"
import { useState } from "react"

import { SearchField } from "@/components/SearchField"
import { useAiOff } from "@/features/settings/ai/useAi"
import { useApiText, WEBHOOK_EVENTS } from "@/features/settings/connections/apiText"
import { CheckLine, CheckList } from "@/components/SettingsBlocks"
import type { WebhookEventType } from "@/lib/api"
import { cn } from "@/lib/utils"

type Group = { key: string; label: string; events: WebhookEventType[] }

function useGroups(value: WebhookEventType[]): Group[] {
  const { t } = useLingui()
  const noAi = useAiOff()
  const offered = WEBHOOK_EVENTS.filter((e) => !noAi || e !== "conversation.ai_handed_over" || value.includes(e))
  const by = (test: (e: WebhookEventType) => boolean) => offered.filter(test)
  return [
    { key: "conversations", label: t`Conversations`, events: by((e) => e.startsWith("conversation.")) },
    {
      key: "messages",
      label: t`Messages and feedback`,
      events: by((e) => e.startsWith("message.") || e === "feedback.created"),
    },
    { key: "contacts", label: t`Contacts`, events: by((e) => e.startsWith("contact.")) },
    { key: "drafts", label: t`Drafts`, events: by((e) => e.startsWith("draft.")) },
    { key: "discussions", label: t`Discussions and roadmap`, events: by((e) => e.startsWith("discussion.")) },
    {
      key: "lists",
      label: t`Lists and broadcasts`,
      events: by((e) => e.startsWith("subscription.") || e.startsWith("broadcast.")),
    },
    { key: "analytics", label: t`Analytics`, events: by((e) => e.startsWith("analytics.")) },
    { key: "status", label: t`Status pages`, events: by((e) => e.startsWith("status.")) },
    { key: "help", label: t`Help center`, events: by((e) => e.startsWith("help.")) },
    { key: "changelog", label: t`What’s new`, events: by((e) => e.startsWith("changelog.")) },
    { key: "issues", label: t`Issue trackers`, events: by((e) => e.startsWith("issue_link.")) },
    { key: "teams", label: t`Teams`, events: by((e) => e.startsWith("team.")) },
  ].filter((g) => g.events.length > 0)
}

export function WebhookEvents({
  value,
  notes,
  onChange,
  onNotes,
}: {
  value: WebhookEventType[]
  notes: boolean
  onChange: (events: WebhookEventType[]) => void
  onNotes: (on: boolean) => void
}) {
  const { t } = useLingui()
  const text = useApiText()
  const groups = useGroups(value)
  const [query, setQuery] = useState("")
  const [open, setOpen] = useState<string[]>(() =>
    groups.filter((g) => g.events.some((e) => value.includes(e))).map((g) => g.key)
  )
  const q = query.trim().toLocaleLowerCase()
  const match = (e: WebhookEventType) => !q || e.includes(q) || text.event[e].toLocaleLowerCase().includes(q)
  const total = groups.reduce((n, g) => n + g.events.length, 0)
  const picked = value.length
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <SearchField label={t`Search events`} value={query} onChange={setQuery} />
        <span className="text-xs text-muted-foreground tabular-nums">
          <Trans>
            {picked} of {total} events chosen
          </Trans>
        </span>
      </div>
      <div className="flex flex-col">
        {groups.map((g) => {
          const shown = g.events.filter(match)
          if (shown.length === 0) return null
          const on = g.events.filter((e) => value.includes(e)).length
          const expanded = !!q || open.includes(g.key)
          const id = `events-${g.key}`
          return (
            <div key={g.key} className={cn("border-t first:border-t-0", expanded && on > 0 && "bg-primary/[0.03]")}>
              <button
                type="button"
                aria-expanded={expanded}
                aria-controls={id}
                className="flex min-h-10 w-full items-center gap-2 text-start text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-9"
                onClick={() => setOpen(expanded ? open.filter((k) => k !== g.key) : [...open, g.key])}
              >
                <ChevronRightIcon
                  className={cn("size-4 text-muted-foreground transition-transform", expanded && "rotate-90")}
                />
                <span className="flex-1">{g.label}</span>
                <span className={cn("text-xs tabular-nums", on > 0 ? "text-primary" : "text-muted-foreground")}>
                  {on} / {g.events.length}
                </span>
              </button>
              {expanded && (
                <div id={id} className="flex flex-col gap-2 pb-3 ps-6">
                  <CheckList
                    id={id}
                    label={g.label}
                    columns
                    value={value.filter((e) => shown.includes(e))}
                    onChange={(next) => onChange([...value.filter((e) => !shown.includes(e)), ...next])}
                    options={shown.map((e) => ({ value: e, title: text.event[e] }))}
                  />
                  {g.key === "messages" && value.includes("message.created") && (
                    <CheckLine
                      id="webhook-notes"
                      title={<Trans>Include notes</Trans>}
                      hint={
                        <Trans>
                          Members’ internal notes are sent as “A message was added” too. Internal events are never sent.
                        </Trans>
                      }
                      checked={notes}
                      onChange={onNotes}
                    />
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>
      {picked === 0 && (
        <p className="text-xs text-destructive">
          <Trans>Choose at least one event.</Trans>
        </p>
      )}
    </div>
  )
}
