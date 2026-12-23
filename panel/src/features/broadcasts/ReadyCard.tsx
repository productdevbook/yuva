import { plural } from "@lingui/core/macro"
import { Trans, useLingui } from "@lingui/react/macro"
import { CheckIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Box } from "@/features/broadcasts/Box"
import { Checklist } from "@/features/broadcasts/Checklist"
import { useInboxChannels } from "@/features/broadcasts/listQueries"
import { useNumber } from "@/features/broadcasts/numbers"
import type { Spot } from "@/features/broadcasts/review"
import { addressOf } from "@/features/broadcasts/sender"
import { useListNames } from "@/features/broadcasts/trigger"
import { useDesign } from "@/features/designs/designQueries"
import type { Broadcast, BroadcastReview, BroadcastReviewKey } from "@/lib/api"
import { formatRelative } from "@/lib/format"
import { cn } from "@/lib/utils"

const COVERED: BroadcastReviewKey[] = [
  "sender_identity",
  "sender_ready",
  "audience_nonempty",
  "subject",
  "design",
  "test_sent",
]

type Step = { key: string; name: string; text: React.ReactNode; ok: boolean; act?: string; spot: Spot }

export function ReadyCard({
  b,
  review,
  channelId,
  listIds,
  subject,
  designId,
  people,
  editable,
  onFix,
}: {
  b: Broadcast
  review: BroadcastReview | undefined
  channelId?: string
  listIds: string[]
  subject: string
  designId?: string
  people?: number
  editable: boolean
  onFix: (spot: Spot) => void
}) {
  const { t, i18n } = useLingui()
  const num = useNumber()
  const listName = useListNames(b.inbox_id)
  const channel = useInboxChannels(b.inbox_id).data?.find((c) => c.id === channelId)
  const design = useDesign(designId ?? "").data
  const items = review?.items ?? []
  const blocked = (keys: BroadcastReviewKey[]) => items.some((i) => keys.includes(i.key) && i.status === "blocking")
  const address = addressOf(channel)
  const sender = channel
    ? [channel.email?.display_name || channel.name, address && `<${address}>`].filter(Boolean).join(" ")
    : ""
  const verified = items.some((i) => i.key === "deliverability" && i.status === "ok")
  const lists = listIds.map((id) => listName(id)).join(", ")
  const subscribers = people !== undefined ? plural(people, { one: "# subscriber", other: "# subscribers" }) : ""
  const last = b.last_test_at ? formatRelative(b.last_test_at, i18n.locale) : ""
  const steps: Step[] = [
    {
      key: "sender",
      name: t`Sender ready`,
      ok: !!channel && !blocked(["sender_identity", "sender_ready"]),
      text: channel ? (verified ? t`${sender}, domain verified` : sender) : t`Choose who it comes from`,
      act: t`Choose sender`,
      spot: "sender",
    },
    {
      key: "list",
      name: t`List chosen`,
      ok: listIds.length > 0 && !blocked(["audience_nonempty"]),
      text: listIds.length > 0 ? [lists, subscribers].filter(Boolean).join(", ") : t`Choose a list`,
      act: t`Choose list`,
      spot: "audience",
    },
    {
      key: "subject",
      name: t`Subject written`,
      ok: !!subject.trim(),
      text: subject.trim() ? <span dir="auto">{subject}</span> : t`Write the subject recipients will see`,
      act: t`Write subject`,
      spot: "content",
    },
    {
      key: "design",
      name: t`Design chosen`,
      ok: !!designId,
      text: design?.name ?? (designId ? "…" : t`Pick a design or start blank`),
      act: t`Pick design`,
      spot: "content",
    },
    {
      key: "test",
      name: t`Test sent`,
      ok: !!b.last_test_at,
      text: last || t`Send yourself a test`,
      act: t`Send a test`,
      spot: "test",
    },
  ]
  const done = steps.filter((s) => s.ok).length
  const others = items.filter((i) => i.status !== "ok" && !COVERED.includes(i.key))
  const ready = num(done)
  return (
    <Box title={<Trans>Before you send</Trans>} note={<Trans>{ready} / 5 ready</Trans>}>
      <ul aria-label={t`Before you send`}>
        {steps.map((s) => (
          <li key={s.key} className="flex items-start gap-3 border-t px-4 py-3 first:border-t-0">
            <span
              aria-hidden
              className={cn(
                "grid size-6 shrink-0 place-items-center rounded-full border-[1.5px] text-ink-quiet [&_svg]:size-3.5",
                s.ok && "border-good bg-good text-background"
              )}
            >
              <CheckIcon />
            </span>
            <span className="min-w-0 flex-1">
              <span className="font-medium">{s.name}</span>
              <span className="sr-only">{s.ok ? t`Done` : t`Not done`}</span>
              <span className="block truncate text-[13px] text-ink-quiet">{s.text}</span>
            </span>
            {!s.ok && editable && (
              <Button variant="outline" size="sm" onClick={() => onFix(s.spot)}>
                {s.act}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {review && others.length > 0 && (
        <div className="border-t p-4">
          <Checklist b={b} review={{ ...review, items: others }} onFix={onFix} />
        </div>
      )}
    </Box>
  )
}
