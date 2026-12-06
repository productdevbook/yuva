import { useLingui } from "@lingui/react/macro"
import { ArrowLeftIcon } from "lucide-react"
import { useState } from "react"
import { useNavigate } from "react-router"

import { LinkButton } from "@/components/LinkButton"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useCurrent } from "@/features/conversation/current"
import { ActionMenu } from "@/features/conversation/header/ActionMenu"
import { AssignMenu } from "@/features/conversation/header/AssignMenu"
import { Facts } from "@/features/conversation/header/Facts"
import { SnoozeMenu } from "@/features/conversation/header/SnoozeMenu"
import { useTakers } from "@/features/conversation/header/useTakers"
import type { Open } from "@/features/conversation/open"
import type { PageAction } from "@/lib/pageActions"

function Title({ title, editable }: { title: string; editable: boolean }) {
  const { t } = useLingui()
  const navigate = useNavigate()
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
      <div className="flex shrink-0 items-center gap-2">
        {editable && c.kind !== "feedback" && (
          <Button variant="outline" onClick={() => setDraft(c.subject.trim() || title)}>
            {t`Edit`}
          </Button>
        )}
        <Button onClick={() => void navigate(`/inbox?new=conversation&contact=${c.contact_id}`)}>
          {t`New conversation`}
        </Button>
      </div>
    </>
  )
}

export function Header({
  back,
  waiting,
  count,
  opening,
  open,
  onOpen,
  groups,
  keys,
}: {
  back?: string
  waiting?: string
  count?: number
  opening?: string
  open: Open
  onOpen: (open: Open) => void
  groups: PageAction[][]
  keys: boolean
}) {
  const { t } = useLingui()
  const { c, name, editable } = useCurrent()
  const takers = useTakers(c.inbox_id)
  const subject = c.kind === "feedback" ? "" : c.subject.trim()
  const first = opening?.trim().split("\n")[0] ?? ""
  const title = subject || (first.length > 90 ? `${first.slice(0, 89)}…` : first) || name
  return (
    <header className="flex flex-col gap-3 border-b pb-6">
      {back && (
        <LinkButton variant="link" to={back} className="h-auto self-start p-0 text-muted-foreground md:hidden">
          <ArrowLeftIcon data-icon="inline-start" className="rtl:rotate-180" />
          {t`Back to the list`}
        </LinkButton>
      )}
      <div className="flex min-w-0 flex-wrap items-start gap-3">
        <Title title={title} editable={editable} />
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Facts waiting={waiting} count={count} />
        <div role="toolbar" aria-label={t`Conversation actions`} className="ms-auto flex shrink-0 items-center gap-1">
          {editable && (
            <>
              {takers.any && <AssignMenu open={open === "assign"} onOpenChange={(o) => onOpen(o ? "assign" : null)} />}
              <SnoozeMenu open={open === "snooze"} onOpenChange={(o) => onOpen(o ? "snooze" : null)} />
            </>
          )}
          <ActionMenu groups={groups} keys={keys} />
        </div>
      </div>
    </header>
  )
}
