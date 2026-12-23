import { Trans, useLingui } from "@lingui/react/macro"

import { Facts, type FactRow } from "@/components/Facts"
import { ProductMark } from "@/components/ProductMark"
import { useCurrent } from "@/features/conversation/current"
import { Section } from "@/features/conversation/details/Section"
import { useTakers } from "@/features/conversation/header/useTakers"
import type { Open } from "@/features/conversation/open"
import { useEnumText } from "@/lib/enums"
import { productOf, useProducts } from "@/lib/products"
import { useSession } from "@/lib/session"
import { sourceOf, useSourceText } from "@/lib/source"
import { cn } from "@/lib/utils"
import { memberName, useLabels, useMemberMap, useTeams } from "@/lib/workspace"

function Value({ title, onClick, children }: { title: string; onClick?: () => void; children: React.ReactNode }) {
  if (!onClick) return children
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className="max-w-full rounded-sm text-end outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
    >
      {children}
    </button>
  )
}

function useAssigneeRow(onOpen: (open: Open) => void): FactRow {
  const { t } = useLingui()
  const { c, editable, actions } = useCurrent()
  const me = useSession().membership.member_id
  const takers = useTakers(c.inbox_id)
  const assignee = useMemberMap().get(c.assignee_id ?? "")
  const team = useTeams().data?.find((x) => x.id === c.team_id)?.name
  const who = [assignee && (assignee.id === me ? t`You` : memberName(assignee)), team].filter(Boolean).join(" · ")
  const mayEdit = editable && (takers.any || c.assignee_id !== me)
  const open = mayEdit ? () => onOpen("assign") : undefined
  return [
    t`Assignee`,
    who ? (
      <Value key="assignee" title={t`Assign`} onClick={open}>
        {who}
      </Value>
    ) : (
      <span key="assignee" className="text-ink-quiet">
        <Value title={t`Assign`} onClick={open}>
          <Trans>Unassigned</Trans>
        </Value>
        {mayEdit && (
          <>
            {" · "}
            <button
              type="button"
              className="rounded-sm text-link outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => void actions.claim()}
            >
              <Trans>assign yourself</Trans>
            </button>
          </>
        )}
      </span>
    ),
    "assignee",
  ]
}

function LabelChips({ onOpen }: { onOpen?: () => void }) {
  const { t } = useLingui()
  const { c } = useCurrent()
  const labels = (useLabels().data ?? []).filter((l) => c.labels.includes(l.id))
  return (
    <Value title={t`Labels`} onClick={onOpen}>
      {labels.length === 0 ? (
        <span className="text-ink-quiet">
          <Trans>None yet</Trans>
        </span>
      ) : (
        <span className="inline-flex flex-wrap justify-end gap-1.5">
          {labels.map((l) => (
            <span
              key={l.id}
              className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-neutral-tint px-2 text-xs leading-[22px] font-medium"
            >
              <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: l.color }} />
              <span className="truncate">{l.name}</span>
            </span>
          ))}
        </span>
      )}
    </Value>
  )
}

export function ConversationFacts({ onOpen, onMove }: { onOpen: (open: Open) => void; onMove?: () => void }) {
  const { t } = useLingui()
  const text = useEnumText()
  const { c, channel, inbox, editable } = useCurrent()
  const sourceText = useSourceText()
  const product = productOf(useProducts(), c.inbox_id)?.inbox ?? inbox
  const source = sourceOf(c, channel)
  const progress = c.feedback?.progress
  const assignee = useAssigneeRow(onOpen)
  const urgent = c.priority === "urgent" || c.priority === "high"
  const rows: FactRow[] = [
    assignee,
    [
      t`Priority`,
      <Value key="priority" title={t`Priority`} onClick={editable ? () => onOpen("priority") : undefined}>
        <span className={cn(urgent ? "text-bad" : "text-ink")}>{text.priority[c.priority]}</span>
      </Value>,
      "priority",
    ],
    ...(c.kind === "feedback"
      ? ([
          [
            t`Progress`,
            <Value key="progress" title={t`Progress`} onClick={editable ? () => onOpen("progress") : undefined}>
              {progress ? text.progress[progress] : t`None`}
            </Value>,
            "progress",
          ],
        ] satisfies FactRow[])
      : []),
    [t`Labels`, <LabelChips key="labels" onOpen={editable ? () => onOpen("labels") : undefined} />, "labels"],
    ...(product
      ? ([
          [
            t`Product`,
            <Value key="product" title={t`Move to inbox`} onClick={onMove}>
              <span className="inline-flex max-w-full items-center gap-2">
                <ProductMark inbox={product} size="xs" />
                <span className="truncate">{product.name}</span>
              </span>
            </Value>,
            "product",
          ],
        ] satisfies FactRow[])
      : []),
    [t`Channel`, source && sourceText[source], "channel"],
  ]
  return (
    <Section title={<Trans>Conversation</Trans>}>
      <Facts end rows={rows.filter((r) => !!r[1])} />
    </Section>
  )
}
