import { useLingui } from "@lingui/react/macro"
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"
import { Link, Navigate, useRouter } from "@hamur/adapter-react"

import { LinkButton } from "@/components/LinkButton"
import { PageHead, pageTitle } from "@/components/Page"
import type { BarMenuItem } from "@/components/PageBar"
import { useSettingsAreas, type PartRole, type SettingsArea } from "@/features/settings/pages"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useIsMobile } from "@/hooks/use-mobile"
import { cn } from "@/lib/utils"

function RoleTag({ role }: { role: PartRole }) {
  const { t } = useLingui()
  return (
    <small className="ms-auto shrink-0 text-xs font-normal text-ink-quiet">
      {role === "owner" ? t`Owner` : t`Admin`}
    </small>
  )
}

function SettingsNav({ part, areas }: { part: string; areas: SettingsArea[] }) {
  const { t } = useLingui()
  return (
    <nav aria-label={t`Settings`} className="flex flex-col">
      {areas.map((a) => (
        <div key={a.key} className="flex flex-col">
          {(a.parts.length > 1 || a.parts[0].label !== a.label) && (
            <h2 className="px-2 pt-4 pb-1 text-xs font-semibold text-ink-quiet">{a.label}</h2>
          )}
          {a.parts.map((p) => {
            const here = p.key === part
            return (
              <Link
                key={p.key}
                to={p.to}
                aria-current={here ? "page" : undefined}
                className={cn(
                  "flex min-h-8 items-center gap-2 rounded-lg px-2 py-1 text-sm outline-none hover:bg-hover focus-visible:ring-2 focus-visible:ring-ring",
                  here && "bg-brand-tint font-semibold text-brand-ink hover:bg-brand-tint"
                )}
              >
                <span className="min-w-0 truncate">{p.label}</span>
                {p.role && <RoleTag role={p.role} />}
              </Link>
            )
          })}
        </div>
      ))}
    </nav>
  )
}

export function SettingsIndex() {
  const { t } = useLingui()
  const areas = useSettingsAreas().filter((a) => a.parts.length > 0)
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="flex flex-col gap-4 px-4 pt-4 pb-24">
        <h1 className={pageTitle}>{t`Settings`}</h1>
        {areas.map((a) => (
          <nav key={a.key} aria-label={a.label} className="flex flex-col">
            <h2 className="px-1 pb-2 text-xs font-semibold text-ink-quiet">{a.label}</h2>
            <div className="overflow-hidden rounded-xl border bg-card">
              {a.parts.map((p) => (
                <Link
                  key={p.key}
                  to={p.to}
                  className="flex min-h-12 items-center gap-3 border-t px-4 text-sm font-medium first:border-t-0 hover:bg-hover [&_svg]:size-4 [&_svg]:text-ink-quiet"
                >
                  <span className="min-w-0 flex-1 truncate">{p.label}</span>
                  {p.role && <RoleTag role={p.role} />}
                  <ChevronRightIcon className="rtl:rotate-180" />
                </Link>
              ))}
            </div>
          </nav>
        ))}
      </div>
    </div>
  )
}

export function SettingsPage({
  part,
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
      <div className="mx-auto grid w-full max-w-[1328px] grid-cols-1 gap-6 px-8 pt-6 pb-12 max-xl:px-6 max-sm:px-4 max-sm:pt-4 max-sm:pb-24 md:grid-cols-[200px_minmax(0,1fr)] lg:grid-cols-[232px_minmax(0,1fr)]">
        {!narrow && <aside className="-mt-4 min-w-0">{side ?? <SettingsNav part={part} areas={areas} />}</aside>}
        <main
          className={cn(
            "flex w-full min-w-0 flex-col gap-4",
            wide ? undefined : list ? "max-w-[56rem]" : "max-w-[720px]"
          )}
        >
          {narrow && !back && (
            <div>
              <LinkButton to="/settings" variant="outline" className="h-11 gap-2">
                <ChevronLeftIcon className="rtl:rotate-180" />
                {t`Settings`}
              </LinkButton>
            </div>
          )}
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
        </main>
      </div>
    </div>
  )
}
