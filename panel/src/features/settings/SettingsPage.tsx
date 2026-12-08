import { useLingui } from "@lingui/react/macro"
import { ChevronDownIcon, ChevronRightIcon } from "lucide-react"
import { Link, Navigate, useNavigate } from "react-router"

import { EditingProvider } from "@/components/editing"
import { MenuButton } from "@/components/MenuButton"
import { PageBar, type BarMenuItem } from "@/components/PageBar"
import { SideNav } from "@/components/SideNav"
import { Button } from "@/components/ui/button"
import { DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel } from "@/components/ui/dropdown-menu"
import { useSettingsAreas, type SettingsArea } from "@/features/settings/pages"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useIsMobile } from "@/hooks/use-mobile"
import { cn } from "@/lib/utils"

function SettingsNav({ part, areas }: { part: string; areas: SettingsArea[] }) {
  const { t } = useLingui()
  return (
    <SideNav
      label={t`Settings`}
      current={part}
      sticky={false}
      groups={areas.map((a) => ({
        label: a.parts.length > 1 || a.parts[0].label !== a.label ? a.label : undefined,
        items: a.parts.map((p) => ({ key: p.key, to: p.to, label: p.label, icon: <p.icon /> })),
      }))}
    />
  )
}

function PartMenu({ part, areas, label }: { part: string; areas: SettingsArea[]; label: React.ReactNode }) {
  const { t } = useLingui()
  const navigate = useNavigate()
  return (
    <MenuButton
      align="start"
      className="max-h-[70vh] min-w-56"
      button={
        <Button
          variant="ghost"
          className="-ms-2 h-10 min-w-0 gap-1 px-2 text-[15px] font-medium"
          aria-label={t`Settings pages`}
        >
          <span className="truncate">{label}</span>
          <ChevronDownIcon data-icon="inline-end" className="text-muted-foreground" />
        </Button>
      }
    >
      {areas.map((a) => (
        <DropdownMenuGroup key={a.key}>
          <DropdownMenuLabel>{a.label}</DropdownMenuLabel>
          {a.parts.map((p) => (
            <DropdownMenuItem
              key={p.key}
              className={cn("h-10", p.key === part && "bg-muted font-medium")}
              onClick={() => void navigate(p.to)}
            >
              <p.icon />
              {p.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      ))}
    </MenuButton>
  )
}

export function SettingsIndex() {
  const { t } = useLingui()
  const areas = useSettingsAreas().filter((a) => a.parts.length > 0)
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="flex flex-col gap-6 py-4">
        <h1 className="px-4 text-xl font-medium">{t`Settings`}</h1>
        {areas.map((a) => (
          <nav key={a.key} aria-label={a.label} className="flex flex-col">
            <h2 className="px-4 pb-2 text-xs font-medium text-muted-foreground">{a.label}</h2>
            {a.parts.map((p) => (
              <Link
                key={p.key}
                to={p.to}
                className="flex min-h-12 items-center gap-3 border-t px-4 text-sm font-medium last:border-b hover:bg-muted [&_svg]:size-4 [&_svg]:text-muted-foreground"
              >
                <p.icon />
                <span className="flex-1">{p.label}</span>
                <ChevronRightIcon className="rtl:rotate-180" />
              </Link>
            ))}
          </nav>
        ))}
      </div>
    </div>
  )
}

function SettingsBody({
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
  children: React.ReactNode
}) {
  const { t } = useLingui()
  const navigate = useNavigate()
  const narrow = useIsMobile()
  const areas = useSettingsAreas().filter((a) => a.parts.length > 0)
  const area = areas.find((a) => a.parts.some((p) => p.key === part))
  const leave = () => void (back && navigate(back.to))
  useHotkeys({ Escape: leave }, !!back)
  if (!area) return <Navigate to="/settings/profile" replace />
  const name = area.parts.find((p) => p.key === part)?.label
  const heading = title ?? name
  const bar = (
    <PageBar
      parent={back ?? (narrow ? undefined : { label: t`Settings`, to: "/settings" })}
      name={narrow && !back && !side ? <PartMenu part={part} areas={areas} label={heading} /> : heading}
      badges={meta && <span className="flex items-center gap-1.5 max-sm:hidden">{meta}</span>}
      actions={actions}
      menu={menu}
    />
  )
  const head = (
    <header className="mb-2 flex items-center gap-3">
      {icon}
      <div className="flex min-w-0 flex-col">
        <h1 className="text-[22px] leading-tight font-medium break-words" dir="auto">
          {heading}
        </h1>
        {intro && <div className="text-[13px] text-muted-foreground">{intro}</div>}
      </div>
    </header>
  )
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      {bar}
      <div className="flex min-h-[calc(100%-52px)] items-stretch">
        {!narrow && (
          <aside className="w-60 shrink-0 border-e px-3 py-4">
            <div className="sticky top-[68px]">{side ?? <SettingsNav part={part} areas={areas} />}</div>
          </aside>
        )}
        <main
          className={cn(
            "flex w-full min-w-0 flex-col gap-3 px-4 pt-5 pb-16 md:px-8 md:pt-8 lg:px-12",
            list ? "max-w-[calc(56rem+6rem)]" : "max-w-[calc(688px+6rem)]"
          )}
        >
          {narrow && side && <div className="mb-2">{side}</div>}
          {head}
          {nav && <div className="mb-2">{nav}</div>}
          {children}
        </main>
      </div>
    </div>
  )
}

export function SettingsPage(props: React.ComponentProps<typeof SettingsBody>) {
  return (
    <EditingProvider>
      <SettingsBody {...props} />
    </EditingProvider>
  )
}
