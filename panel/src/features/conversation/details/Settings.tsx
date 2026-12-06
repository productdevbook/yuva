import { Trans, useLingui } from "@lingui/react/macro"

import { Button } from "@/components/ui/button"
import { useCurrent } from "@/features/conversation/current"
import { Section } from "@/features/conversation/details/Section"
import { useTakers } from "@/features/conversation/header/useTakers"
import type { Open } from "@/features/conversation/open"
import { useEnumText } from "@/lib/enums"
import { memberName, useMemberMap, useTeams } from "@/lib/workspace"

export function Settings({ onOpen }: { onOpen: (open: Open) => void }) {
  const { t } = useLingui()
  const text = useEnumText()
  const { c } = useCurrent()
  const takers = useTakers(c.inbox_id)
  const assignee = useMemberMap().get(c.assignee_id ?? "")
  const team = useTeams().data?.find((x) => x.id === c.team_id)?.name
  const progress = c.feedback?.progress
  const rows: [Open, string, string, boolean][] = [
    [
      "assign",
      t`Assignee`,
      [assignee && memberName(assignee), team].filter(Boolean).join(" · ") || t`Nobody`,
      takers.any,
    ],
    ["priority", t`Priority`, text.priority[c.priority], true],
    ["progress", t`Progress`, progress ? text.progress[progress] : t`None`, c.kind === "feedback"],
  ]
  return (
    <Section title={<Trans>This conversation</Trans>}>
      <div className="flex flex-col">
        {rows.map(
          ([open, label, value, shown]) =>
            shown && (
              <Button
                key={label}
                variant="ghost"
                size="sm"
                className="-mx-2 justify-start"
                onClick={() => onOpen(open)}
                aria-label={`${label}: ${value}`}
              >
                <span className="w-24 shrink-0 text-start text-muted-foreground">{label}</span>
                <span className="truncate">{value}</span>
              </Button>
            )
        )}
      </div>
    </Section>
  )
}
