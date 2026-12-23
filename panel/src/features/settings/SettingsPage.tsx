import { useLingui } from "@lingui/react/macro"
import { ChevronLeftIcon } from "lucide-react"
import { Link, Navigate, useRouter } from "@hamur/adapter-react"

import { LinkButton } from "@/components/LinkButton"
import { PageHead } from "@/components/Page"
import type { BarMenuItem } from "@/components/PageBar"
import { useSettingsAreas, type PartRole, type SettingsArea } from "@/features/settings/pages"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useIsMobile } from "@/hooks/use-mobile"
import { cn } from "@/lib/utils"

function RoleTag({ role }: { role: PartRole }) {
  const { t } = useLingui()
  return <small>{role === "owner" ? t`Owner` : t`Admin`}</small>
}

function SettingsNav({ part, areas }: { part?: string; areas: SettingsArea[] }) {
  const { t } = useLingui()
  return (
    <nav aria-label={t`Settings`} className="y-snav">
      {areas.map((a) => (
        <div key={a.key}>
          {(a.parts.length > 1 || a.parts[0].label !== a.label) && <h3>{a.label}</h3>}
          {a.parts.map((p) => (
            <Link key={p.key} to={p.to} aria-current={p.key === part ? "page" : undefined}>
              <span className="y-el">{p.label}</span>
              {p.role && <RoleTag role={p.role} />}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  )
}

export function SettingsIndex() {
  const areas = useSettingsAreas().filter((a) => a.parts.length > 0)
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="y-mn" data-page="Settings">
        <div className="y-sx y-nav">
          <SettingsNav areas={areas} />
        </div>
      </div>
    </div>
  )
}

export function SettingsPage({
  part,
  page = "Settings",
  back,
  title,
  intro,
  icon,
  actions,
  menu,
  meta,
  nav,
  side,
  list,
  wide,
  children,
}: {
  part: string
  page?: string
  back?: { label: React.ReactNode; to: string }
  title?: React.ReactNode
  intro?: React.ReactNode
  icon?: React.ReactNode
  actions?: React.ReactNode
  menu?: BarMenuItem[]
  meta?: React.ReactNode
  nav?: React.ReactNode
  side?: React.ReactNode
  list?: boolean
  wide?: boolean
  children: React.ReactNode
}) {
  const { t } = useLingui()
  const { navigate } = useRouter()
  const narrow = useIsMobile()
  const areas = useSettingsAreas().filter((a) => a.parts.length > 0)
  const area = areas.find((a) => a.parts.some((p) => p.key === part))
  const leave = () => void (back && navigate(back.to))
  useHotkeys({ Escape: leave }, !!back)
  if (!area) return <Navigate to="/settings/profile" replace />
  const name = area.parts.find((p) => p.key === part)?.label
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="y-mn" data-page={page}>
        {!back && (
          <div className="y-sxm">
            <LinkButton to="/settings" variant="outline">
              <ChevronLeftIcon aria-hidden className="y-i rtl:rotate-180" size={16} />
              {t`Settings`}
            </LinkButton>
          </div>
        )}
        <div className="y-sx">
          {side ? !narrow && <aside className="min-w-0">{side}</aside> : <SettingsNav part={part} areas={areas} />}
          <div
            className={cn(
              "y-spg flex w-full min-w-0 flex-col gap-4",
              wide ? undefined : list ? "max-w-[56rem]" : "max-w-[720px]"
            )}
          >
            {narrow && side}
            <PageHead
              title={title ?? name}
              lead={icon}
              badges={meta}
              sub={intro}
              actions={actions}
              menu={menu}
              trail={back ? [back] : undefined}
            />
            {nav}
            {children}
          </div>
        </div>
      </div>
    </div>
  )
}
