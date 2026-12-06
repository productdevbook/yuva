import { useLingui } from "@lingui/react/macro"
import { Navigate, useLocation, useNavigate } from "react-router"

import { EmptyView } from "@/components/common/EmptyView"
import { LinkRow, Rows, RowText } from "@/components/common/FormParts"
import type { PrimaryAction } from "@/components/shell/PageHeader"
import { usePhoneBackTarget } from "@/components/shell/PhoneBackBar"
import { PlaceFrame, type Views } from "@/components/shell/PlaceFrame"
import { Button } from "@/components/ui/button"
import { useSettingsPages, type SettingsPart } from "@/features/settings/pages"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useIsPhone } from "@/hooks/use-media-query"
import { cn } from "@/lib/utils"

export function SettingsPage({
  part,
  back,
  title,
  parts,
  states,
  filter,
  actions,
  primary,
  aside,
  width = "form",
  testId = "settings",
  children,
}: {
  part: SettingsPart
  back?: { label: string; to: string }
  title?: React.ReactNode
  parts?: Views
  states?: Views
  filter?: React.ReactNode
  actions?: React.ReactNode
  primary?: PrimaryAction
  aside?: React.ReactNode
  width?: "form" | "list"
  testId?: string
  children: React.ReactNode
}) {
  const { t } = useLingui()
  const navigate = useNavigate()
  const phone = useIsPhone()
  const page = useSettingsPages().find((p) => p.parts.some((x) => x.key === part))
  usePhoneBackTarget(back ?? (phone ? { label: t`Settings`, to: "/settings" } : undefined))
  useHotkeys({ Escape: () => back && navigate(back.to) }, !!back)
  const own: Views | undefined =
    !back && page && page.parts.length > 1
      ? {
          label: page.label,
          current: part,
          items: page.parts.map((p) => ({ key: p.key, label: p.label, to: p.to, testId: `settings-part-${p.key}` })),
        }
      : undefined
  return (
    <PlaceFrame
      title={page?.label ?? t`Settings`}
      crumbs={back && [{ label: back.label, to: back.to, testId: "settings-back" }, { label: title }]}
      parts={parts ?? own}
      tabs
      states={states}
      filter={filter}
      actions={actions}
      primary={primary}
      testId="settings-page"
      headTestId="settings-header"
    >
      <div
        className={cn(
          "grid min-w-0 items-start gap-8 px-4 pt-4 phone:px-3",
          aside && "lg:grid-cols-with-aside lg:justify-between"
        )}
      >
        <div
          className={cn(
            "@container flex w-full min-w-0 flex-col gap-6 [&>form]:max-w-form",
            width === "form" && "max-w-form"
          )}
          data-testid={testId}
        >
          {children}
        </div>
        {aside && <aside className="min-w-0 max-lg:max-w-form lg:sticky lg:top-16">{aside}</aside>}
      </div>
    </PlaceFrame>
  )
}

export function Lede({ children }: { children: React.ReactNode }) {
  return <p className="m-0 max-w-form text-small text-muted-foreground">{children}</p>
}

export function SettingsEmpty({
  children,
  action,
  testId,
}: {
  children: React.ReactNode
  action?: PrimaryAction
  testId?: string
}) {
  return (
    <EmptyView
      title={children}
      action={
        action && (
          <Button variant="line" size="bar" onClick={action.onClick}>
            {action.label}
          </Button>
        )
      }
      testId={testId}
    />
  )
}

export function SettingsHome() {
  const { t } = useLingui()
  const phone = useIsPhone()
  const { search } = useLocation()
  const pages = useSettingsPages()
  const params = new URLSearchParams(search)
  if (!phone || params.has("view")) {
    params.delete("view")
    return <Navigate to={{ pathname: "/settings/products", search: params.toString() }} replace />
  }
  return (
    <PlaceFrame title={t`Settings`} testId="settings-home">
      <Rows className="px-3" data-testid="settings-nav">
        {pages.map((p) => (
          <LinkRow key={p.key} to={p.to} testId={`settings-nav-${p.key}`}>
            <RowText title={p.label} detail={p.parts.length > 1 && p.parts.map((x) => x.label).join(", ")} />
          </LinkRow>
        ))}
      </Rows>
    </PlaceFrame>
  )
}
