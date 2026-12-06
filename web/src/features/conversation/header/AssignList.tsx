import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { CheckIcon } from "lucide-react"
import { useState } from "react"

import { MemberAvatar } from "@/components/common/Avatar"
import { ErrorLine } from "@/components/common/ErrorLine"
import { Input } from "@/components/ui/input"
import { useCurrent } from "@/features/conversation/current"
import { useTakers } from "@/features/conversation/header/useTakers"
import { useUpdateConversation } from "@/features/conversation/queries"
import { useCounts } from "@/features/inbox/queries"
import { useSession } from "@/lib/session"
import { memberName } from "@/lib/workspace"

const row =
  "flex w-full min-w-0 items-center gap-2.5 rounded-md px-2.5 py-1.5 text-start text-body outline-none hover:bg-muted focus-visible:bg-muted"
const head = "m-0 px-2.5 pt-2 pb-1 text-caption text-muted-foreground"

export default function AssignList({ onClose }: { onClose: () => void }) {
  const { t } = useLingui()
  const { c, inbox, actions } = useCurrent()
  const me = useSession().membership.member_id
  const { people, teams } = useTakers(c.inbox_id)
  const team = useUpdateConversation(c.id)
  const load = new Map((useCounts().data?.assignees ?? []).map((a) => [a.id, a.count]))
  const pool = teams.find((x) => x.id === c.team_id && x.assignment_mode !== "off")
  const cap = pool ? pool.assignment_cap : inbox?.assignment_cap
  const [note, setNote] = useState("")
  return (
    <div data-testid="hand-popup">
      {c.assignee_id !== me && (
        <button
          type="button"
          className={row}
          onClick={() => {
            onClose()
            void actions.claim()
          }}
          data-testid="assign-me"
        >
          <Trans>Assign to me</Trans>
        </button>
      )}
      <p className={head}>
        <Trans>Who should take it?</Trans>
      </p>
      {people.length === 0 && (
        <p className="m-0 px-2.5 py-1.5 text-body text-muted-foreground">
          <Trans>Nobody else can see this inbox yet.</Trans>
        </p>
      )}
      {people.map((m) => {
        const who = memberName(m)
        const count = load.get(m.id) ?? 0
        return (
          <button
            key={m.id}
            type="button"
            className={row}
            onClick={() => {
              onClose()
              actions.hand(m, note)
            }}
            data-testid="hand-member"
          >
            <MemberAvatar name={who} online={m.online} away={m.availability === "away"} ring="ring-popover" />
            <span className="min-w-0 flex-1">
              <span className="block truncate">{who}</span>
              <small className="block truncate text-caption text-muted-foreground">
                {m.availability === "away" ? (
                  <Trans>Away</Trans>
                ) : m.online ? (
                  <Trans>Online</Trans>
                ) : (
                  <Trans>Offline</Trans>
                )}
                {" · "}
                <Plural value={load.get(m.id) ?? 0} one="# conversation" other="# conversations" />
                {cap !== undefined && count >= cap && (
                  <span className="text-warning" data-testid="over-cap">
                    {" · "}
                    <Trans>over cap</Trans>
                  </span>
                )}
              </small>
            </span>
            {c.assignee_id === m.id && <CheckIcon className="size-4 shrink-0" />}
          </button>
        )
      })}
      {teams.length > 0 && (
        <p className={head}>
          <Trans>Teams</Trans>
        </p>
      )}
      {teams.map((x) => (
        <button
          key={x.id}
          type="button"
          className={row}
          disabled={team.isPending}
          onClick={() => team.mutate({ team_id: x.id }, { onSuccess: onClose })}
          data-testid="team-choice"
        >
          <span className="min-w-0 flex-1 truncate">{x.name}</span>
          {c.team_id === x.id && <CheckIcon className="size-4 shrink-0" />}
        </button>
      ))}
      <ErrorLine error={team.error} className="px-2.5 py-1.5 text-small" />
      {people.length > 0 && (
        <Input
          name="hand-note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={t`Add a note (optional)`}
          aria-label={t`Note for the teammate`}
          className="mt-1.5"
          data-testid="hand-note"
        />
      )}
    </div>
  )
}
