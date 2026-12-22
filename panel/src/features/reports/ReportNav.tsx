import { useLingui } from "@lingui/react/macro"
import {
  ChartLineIcon,
  ClockIcon,
  FilterIcon,
  HeadsetIcon,
  LayoutDashboardIcon,
  RadioIcon,
  RepeatIcon,
  SparklesIcon,
  TargetIcon,
  ThumbsUpIcon,
  UsersIcon,
} from "lucide-react"
import { useRoute } from "@hamur/adapter-react"

import { scoped } from "@/app/places"
import { SideNav, type SideNavItem } from "@/components/SideNav"
import { useRealtime } from "@/features/analytics/queries"
import { VIEWS } from "@/features/analytics/views"
import { useAiOff } from "@/features/settings/ai/useAi"
import { useProduct } from "@/lib/products"

export type ReportKey =
  | "summary"
  | "visitors"
  | "live"
  | "goals"
  | "funnels"
  | "retention"
  | "support"
  | "sla"
  | "team"
  | "ratings"
  | "ai"

const ANALYTICS: Partial<Record<string, ReportKey>> = {
  realtime: "live",
  goals: "goals",
  funnels: "funnels",
  retention: "retention",
}

export function reportAt(pathname: string): { key: ReportKey | null; property: string } {
  const [, place = "", second = "", third = ""] = pathname.split("/")
  if (place === "insights") return { key: "summary", property: "" }
  if (place === "reports") {
    const key = ({ "": "support", sla: "sla", team: "team", members: "team", ratings: "ratings", ai: "ai" } as const)[
      second as "" | "sla" | "team" | "members" | "ratings" | "ai"
    ]
    return { key: key ?? null, property: "" }
  }
  if (place !== "analytics") return { key: null, property: "" }
  const isView = (VIEWS as readonly string[]).includes(second)
  const property = isView || second === "new" ? "" : second
  return { key: ANALYTICS[isView ? second : third] ?? "visitors", property }
}

function LiveCount({ visitors }: { visitors: number }) {
  const { i18n } = useLingui()
  return (
    <span className="inline-flex items-center gap-1.5 text-good">
      <span aria-hidden className="size-1.5 rounded-full bg-good" />
      {new Intl.NumberFormat(i18n.locale).format(visitors)}
    </span>
  )
}

export function ReportNav() {
  const { t } = useLingui()
  const { path: pathname } = useRoute()
  const product = useProduct().id
  const { key, property } = reportAt(pathname)
  const noAi = useAiOff()
  const live = useRealtime(property, !!property).data?.visitors
  const visit = (view: string) =>
    scoped(
      property ? `/analytics/${property}${view ? `/${view}` : ""}` : `/analytics${view ? `/${view}` : ""}`,
      product
    )
  const item = (k: ReportKey, to: string, label: string, Icon: typeof ChartLineIcon, count?: React.ReactNode) =>
    ({ key: k, to, label, icon: <Icon />, count }) satisfies SideNavItem
  return (
    <SideNav
      label={t`Report pages`}
      current={key}
      groups={[
        { items: [item("summary", scoped("/insights", product), t`Summary`, LayoutDashboardIcon)] },
        {
          items: [
            item("visitors", visit(""), t`Visitors`, ChartLineIcon),
            item("live", visit("realtime"), t`Live`, RadioIcon, live ? <LiveCount visitors={live} /> : undefined),
            item("goals", visit("goals"), t`Goals`, TargetIcon),
            item("funnels", visit("funnels"), t`Funnels`, FilterIcon),
            item("retention", visit("retention"), t`Retention`, RepeatIcon),
          ],
        },
        {
          items: [
            item("support", scoped("/reports", product), t`Support`, HeadsetIcon),
            item("sla", scoped("/reports/sla", product), t`Response times`, ClockIcon),
            item("team", scoped("/reports/team", product), t`Team performance`, UsersIcon),
            item("ratings", scoped("/reports/ratings", product), t`Satisfaction`, ThumbsUpIcon),
            ...(noAi ? [] : [item("ai", scoped("/reports/ai", product), t`AI agent`, SparklesIcon)]),
          ],
        },
      ]}
    />
  )
}
