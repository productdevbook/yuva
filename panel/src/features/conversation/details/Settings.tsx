import { Trans, useLingui } from "@lingui/react/macro"

import { Button } from "@/components/ui/button"
import { useCurrent } from "@/features/conversation/current"
import { Section } from "@/features/conversation/details/Section"
import { useTakers } from "@/features/conversation/header/useTakers"
import type { Open } from "@/features/conversation/open"
import { useEnumText } from "@/lib/enums"
import { useSession } from "@/lib/session"
import { memberName, useMemberMap, useTeams } from "@/lib/workspace"

export function Assignee({ onOpen }: { onOpen: (open: Open) => void }) {
  const { t } = useLingui()
  const { c, editable, actions } = useCurrent()
  const me = useSession().membership.member_id
  const takers = useTakers(c.inbox_id)
  const assignee = useMemberMap().get(c.assignee_id ?? "")
  const team = useTeams().data?.find((x) => x.id === c.team_id)?.name
  const who = [assignee && (assignee.id === me ? t`You` : memberName(assignee)), team].filter(Boolean).join(" · ")
  const mayEdit = editable && takers.any
  return (
    <Section
      title={<Trans>Assignee</Trans>}
      edit={mayEdit ? { label: t`Assign`, onClick: () => onOpen("assign") } : undefined}
    >
      {who ? (
        <span className="truncate">{who}</span>
      ) : (
        <span className="text-muted-foreground">
          <Trans>Nobody assigned</Trans>
          {mayEdit && (
            <>
              {" — "}
              <Button variant="link" className="h-auto p-0 text-foreground" onClick={() => void actions.claim()}>
                <Trans>assign yourself</Trans>
              </Button>
            </>
          )}
        </span>
      )}
    </Section>
  )
}

export function Priority({ onOpen }: { onOpen: (open: Open) => void }) {
  const { t } = useLingui()
  const text = useEnumText()
  const { c, editable } = useCurrent()
  const progress = c.feedback?.progress
  return (
    <>
      <Section
        title={<Trans>Priority</Trans>}
        edit={editable ? { label: t`Priority`, onClick: () => onOpen("priority") } : undefined}
      >
        <span className={c.priority === "urgent" || c.priority === "high" ? "text-late" : "text-muted-foreground"}>
          {text.priority[c.priority]}
        </span>
      </Section>
      {c.kind === "feedback" && (
        <Section
          title={<Trans>Progress</Trans>}
          edit={editable ? { label: t`Progress`, onClick: () => onOpen("progress") } : undefined}
        >
          <span className="text-muted-foreground">{progress ? text.progress[progress] : t`None`}</span>
        </Section>
      )}
    </>
  )
}
