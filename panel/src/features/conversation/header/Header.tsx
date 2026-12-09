import { Trans, useLingui } from "@lingui/react/macro"
import { UserPlusIcon } from "lucide-react"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useCurrent } from "@/features/conversation/current"
import { Facts } from "@/features/conversation/header/Facts"
import type { Conversation } from "@/lib/api"
import { useSession } from "@/lib/session"

function Title({ title, editable }: { title: string; editable: boolean }) {
  const { t } = useLingui()
  const { c, changes } = useCurrent()
  const [draft, setDraft] = useState<string | null>(null)
  const save = () => {
    const subject = (draft ?? "").trim()
    setDraft(null)
    if (subject && subject !== c.subject.trim()) changes.update({ subject })
  }
  if (draft !== null)
    return (
      <form
        className="flex min-w-0 flex-1 flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <Input
          autoFocus
          aria-label={t`Subject`}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && setDraft(null)}
          className="h-10 min-w-0 flex-1 text-lg md:text-lg"
        />
        <Button type="submit">{t`Save`}</Button>
        <Button type="button" variant="ghost" onClick={() => setDraft(null)}>
          {t`Cancel`}
        </Button>
      </form>
    )
  return (
    <>
      <h1 className="min-w-0 flex-1 text-2xl leading-tight font-normal break-words md:text-[28px]" dir="auto">
        {title}
      </h1>
      {editable && c.kind !== "feedback" && (
        <Button variant="ghost" className="shrink-0" onClick={() => setDraft(c.subject.trim() || title)}>
          {t`Edit`}
        </Button>
      )}
    </>
  )
}

export function conversationTitle(c: Conversation, name: string, opening?: string) {
  const subject = c.kind === "feedback" ? "" : c.subject.trim()
  const first = opening?.trim().split("\n")[0] ?? ""
  return subject || (first.length > 90 ? `${first.slice(0, 89)}…` : first) || name
}

export function Header({ title, waiting, count }: { title: string; waiting?: string; count?: number }) {
  const { editable } = useCurrent()
  return (
    <header className="flex flex-col gap-3 border-b pb-5 max-md:hidden">
      <div className="flex min-w-0 flex-wrap items-start gap-3">
        <Title title={title} editable={editable} />
      </div>
      <Facts waiting={waiting} count={count} />
    </header>
  )
}

export function PhoneFacts({ waiting, count }: { waiting?: string; count?: number }) {
  const { c, editable, actions } = useCurrent()
  const me = useSession().membership.member_id
  return (
    <div className="-mx-4 -mt-6 flex items-start gap-2 border-b bg-band px-4 py-2 md:hidden">
      <div className="min-w-0 flex-1">
        <Facts waiting={waiting} count={count} compact />
      </div>
      {editable && c.assignee_id !== me && c.status !== "closed" && (
        <Button variant="outline" className="h-10 shrink-0" onClick={() => void actions.claim()}>
          <UserPlusIcon data-icon="inline-start" />
          <Trans>Assign to me</Trans>
        </Button>
      )}
    </div>
  )
}
