import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { PersonAvatar } from "@/components/PersonAvatar"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Input } from "@/components/ui/input"
import { useCurrent } from "@/features/conversation/current"
import { useTakers } from "@/features/conversation/header/useTakers"
import { useCounts } from "@/features/inbox/queries"
import { byKeywords } from "@/lib/highlight"
import type { Member } from "@/lib/api"
import { useSession } from "@/lib/session"
import { memberName } from "@/lib/workspace"

function Taker({ member, open, cap }: { member: Member; open: number; cap?: number }) {
  const name = memberName(member)
  return (
    <>
      <PersonAvatar name={name} online={member.online && member.availability !== "away"} size="sm" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate">{name}</span>
        <span className="truncate text-muted-foreground">
          {member.availability === "away" && (
            <>
              <Trans>Away</Trans>
              {" · "}
            </>
          )}
          <Plural value={open} one="# conversation" other="# conversations" />
          {cap !== undefined && open >= cap && (
            <>
              {" · "}
              <Trans>over cap</Trans>
            </>
          )}
        </span>
      </span>
    </>
  )
}

export function AssignList({ onClose }: { onClose: () => void }) {
  const { t } = useLingui()
  const { c, inbox, actions, changes } = useCurrent()
  const me = useSession().membership.member_id
  const { people, teams } = useTakers(c.inbox_id)
  const load = new Map((useCounts().data?.assignees ?? []).map((a) => [a.id, a.count]))
  const pool = teams.find((x) => x.id === c.team_id && x.assignment_mode !== "off")
  const cap = pool ? pool.assignment_cap : inbox?.assignment_cap
  const [note, setNote] = useState("")
  const pick = (run: () => unknown) => () => {
    onClose()
    void run()
  }
  return (
    <>
      <Command filter={byKeywords} loop>
        <CommandInput placeholder={t`Search`} />
        <CommandList>
          <CommandEmpty>
            <Trans>Nobody matches.</Trans>
          </CommandEmpty>
          <CommandGroup>
            {c.assignee_id !== me && (
              <CommandItem value="me" keywords={[t`Assign to me`]} onSelect={pick(actions.claim)}>
                <Trans>Assign to me</Trans>
              </CommandItem>
            )}
            {c.assignee_id && (
              <CommandItem
                value="none"
                keywords={[t`Unassign`]}
                onSelect={pick(() => changes.update({ assignee_id: null }))}
              >
                <Trans>Unassign</Trans>
              </CommandItem>
            )}
          </CommandGroup>
          <CommandGroup>
            {people.map((m) => (
              <CommandItem
                key={m.id}
                value={m.id}
                keywords={[memberName(m)]}
                data-checked={c.assignee_id === m.id}
                onSelect={pick(() => actions.hand(m, note))}
              >
                <Taker member={m} open={load.get(m.id) ?? 0} cap={cap ?? undefined} />
              </CommandItem>
            ))}
          </CommandGroup>
          {teams.length > 0 && (
            <CommandGroup heading={t`Teams`}>
              {teams.map((x) => (
                <CommandItem
                  key={x.id}
                  value={x.id}
                  keywords={[x.name]}
                  data-checked={c.team_id === x.id}
                  onSelect={pick(() => changes.update({ team_id: x.id }))}
                >
                  <span className="truncate">{x.name}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
        </CommandList>
      </Command>
      {people.length > 0 && (
        <div className="p-2 pt-0">
          <Input
            name="hand-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t`Add a note (optional)`}
            aria-label={t`Note for the teammate`}
          />
        </div>
      )}
    </>
  )
}
