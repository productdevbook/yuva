import { useLingui } from "@lingui/react/macro"
import { CircleAlertIcon, CircleCheckIcon, TriangleAlertIcon } from "lucide-react"

import type { DeliverabilityCheck } from "@/lib/api"
import { cn } from "@/lib/utils"

export type Tone = "good" | "warn" | "late" | "off"
export type Mark = { tone: Tone; text: string }

const ICONS = { good: CircleCheckIcon, warn: TriangleAlertIcon, late: CircleAlertIcon }
const COLORS: Record<Tone, string> = {
  good: "text-good",
  warn: "text-warn",
  late: "text-late",
  off: "text-muted-foreground",
}

export function MarkText({ mark }: { mark: Mark | undefined }) {
  if (!mark) return <span className="text-muted-foreground">—</span>
  const Icon = mark.tone === "off" ? null : ICONS[mark.tone]
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap", COLORS[mark.tone])}>
      {Icon && <Icon aria-hidden className="size-3.5 shrink-0" />}
      {mark.text}
    </span>
  )
}

export function useMarks() {
  const { t } = useLingui()
  const auth = (status: DeliverabilityCheck["spf"]["status"], aligned: boolean): Mark =>
    status === "pass" && aligned
      ? { tone: "good", text: t`Passing` }
      : status === "pass"
        ? { tone: "warn", text: t`Not aligned` }
        : status === "none"
          ? { tone: "warn", text: t`No record` }
          : status === "unknown"
            ? { tone: "off", text: t`Unknown` }
            : { tone: "late", text: t`Failing` }
  return (c: DeliverabilityCheck) => {
    const read = c.state === "received"
    const dmarc: Mark = !c.dmarc.record
      ? { tone: "warn", text: t`No record` }
      : c.dmarc.status === "pass" || !read
        ? { tone: "good", text: c.dmarc.policy ?? t`Record found` }
        : { tone: "late", text: t`Failing` }
    return {
      spf: read ? auth(c.spf.status, c.spf.aligned) : undefined,
      dkim: read ? auth(c.dkim.status, c.dkim.aligned) : undefined,
      dmarc,
      yuva: c.yuva_dkim?.published
        ? ({ tone: "good", text: t`Signing` } as Mark)
        : ({ tone: "off", text: t`Off` } as Mark),
    }
  }
}

export function worst(marks: (Mark | undefined)[]): Tone {
  if (marks.some((m) => m?.tone === "late")) return "late"
  if (marks.some((m) => m?.tone === "warn")) return "warn"
  return "good"
}
