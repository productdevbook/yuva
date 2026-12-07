import { useLingui } from "@lingui/react/macro"
import { ChevronRightIcon } from "lucide-react"
import { Link, Navigate, useNavigate } from "react-router"

import { BackButton } from "@/components/BackButton"
import { Page } from "@/components/Page"
import { PageBar } from "@/components/PageBar"
import { SideNav } from "@/components/SideNav"
import { useSettingsAreas } from "@/features/settings/pages"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useIsMobile } from "@/hooks/use-mobile"
import { cn } from "@/lib/utils"

function SettingsNav({ part }: { part: string }) {
  const { t } = useLingui()
  const areas = useSettingsAreas().filter((a) => a.parts.length > 0)
  return (
    <SideNav
      label={t`Settings`}
      current={part}
      groups={areas.map((a) => ({
        label: a.parts.length > 1 || a.parts[0].label !== a.label ? a.label : undefined,
        items: a.parts.map((p) => ({ key: p.key, to: p.to, label: p.label, icon: <p.icon /> })),
      }))}
    />
  )
}

export function SettingsIndex() {
  const { t } = useLingui()
  const areas = useSettingsAreas().filter((a) => a.parts.length > 0)
  return (
    <Page title={t`Settings`}>
      <div className="-mx-4 flex flex-col gap-6">
        {areas.map((a) => (
          <nav key={a.key} aria-label={a.label} className="flex flex-col">
            <h2 className="px-4 pb-2 text-xs font-medium text-muted-foreground">{a.label}</h2>
            {a.parts.map((p) => (
              <Link
                key={p.key}
                to={p.to}
                className="flex items-center justify-between border-t px-4 py-3.5 text-sm font-medium last:border-b hover:bg-muted"
              >
                {p.label}
                <ChevronRightIcon className="size-4 text-muted-foreground rtl:rotate-180" />
              </Link>
            ))}
          </nav>
        ))}
      </div>
    </Page>
  )
}

function Shell({
  part,
  path,
  actions,
  avatar,
  heading,
  meta,
  nav,
  list,
  children,
}: {
  part: string
  path: { label: React.ReactNode; to?: string }[]
  actions?: React.ReactNode
  avatar?: React.ReactNode
  heading: React.ReactNode
  meta?: React.ReactNode
  nav?: React.ReactNode
  list?: boolean
  children: React.ReactNode
}) {
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <PageBar path={path} actions={actions} />
      <div className="flex flex-1 items-stretch">
        <aside className="w-60 shrink-0 border-e">
          <div className="sticky top-[52px] max-h-[calc(100svh-52px)] overflow-y-auto p-3">
            <SettingsNav part={part} />
          </div>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col gap-8 px-8 py-8">
          <div className={cn("flex w-full min-w-0 flex-col gap-8", list ? "max-w-4xl" : "max-w-[640px]")}>
            <header className="flex flex-col gap-4 border-b pb-6">
              <div className="flex items-center gap-3">
                {avatar}
                <div className="flex min-w-0 flex-col gap-1">
                  <h1 className="truncate text-[22px] leading-tight font-medium" dir="auto">
                    {heading}
                  </h1>
                  {meta && <div className="text-sm text-muted-foreground">{meta}</div>}
                </div>
              </div>
              {nav}
            </header>
            <div className="flex flex-col gap-8">{children}</div>
          </div>
        </div>
      </div>
    </div>
  )
}

export function SettingsPage({
  part,
  back,
  title,
  avatar,
  actions,
  meta,
  nav,
  side,
  list,
  children,
}: {
  part: string
  back?: { label: React.ReactNode; to: string }
  title?: React.ReactNode
  avatar?: React.ReactNode
  actions?: React.ReactNode
  meta?: React.ReactNode
  nav?: React.ReactNode
  side?: React.ReactNode
  list?: boolean
  children: React.ReactNode
}) {
  const { t } = useLingui()
  const navigate = useNavigate()
  const narrow = useIsMobile()
  const areas = useSettingsAreas()
  const area = areas.find((a) => a.parts.some((p) => p.key === part))
  const leave = () => void (back && navigate(back.to))
  useHotkeys({ Escape: leave }, !!back)
  if (!area) return <Navigate to="/settings/profile" replace />
  const name = area.parts.find((p) => p.key === part)?.label
  const body = <div className={cn("flex w-full min-w-0 flex-col gap-8", !list && "max-w-[640px]")}>{children}</div>
  if (back && side)
    return (
      <Page
        title={title ?? t`Settings`}
        heading={title}
        actions={actions}
        tabs={side}
        back={<BackButton onClick={leave}>{back.label}</BackButton>}
      >
        {body}
      </Page>
    )
  if (!narrow)
    return (
      <Shell
        part={part}
        path={[
          { label: t`Settings`, to: "/settings" },
          ...(back ? [{ label: back.label, to: back.to }] : []),
          { label: title ?? name },
        ]}
        actions={actions}
        avatar={avatar}
        heading={title ?? name}
        meta={meta}
        nav={nav}
        list={list}
      >
        {children}
      </Shell>
    )
  if (back)
    return (
      <Page
        title={title ?? t`Settings`}
        measure={list ? "max-w-4xl" : "max-w-[640px]"}
        actions={actions}
        meta={meta}
        nav={nav}
        back={<BackButton onClick={leave}>{back.label}</BackButton>}
      >
        {body}
      </Page>
    )
  return (
    <Page
      title={title ?? name}
      actions={actions}
      back={<BackButton onClick={() => void navigate("/settings")}>{t`Settings`}</BackButton>}
    >
      {body}
    </Page>
  )
}
