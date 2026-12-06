import { Trans, useLingui } from "@lingui/react/macro"
import { useEffect, useRef } from "react"
import { useNavigate } from "react-router"

import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { reachable, SETUP_STEPS, type StepKey } from "@/features/migrations/steps"
import { SettingsPage } from "@/features/settings/SettingsPage"
import type { Migration } from "@/lib/api"

export function Frame({
  step,
  m,
  title,
  text,
  children,
}: {
  step: StepKey
  m?: Migration
  title: React.ReactNode
  text?: React.ReactNode
  children: React.ReactNode
}) {
  const { t } = useLingui()
  const navigate = useNavigate()
  const heading = useRef<HTMLHeadingElement>(null)
  const names: Record<(typeof SETUP_STEPS)[number], string> = {
    source: t`Source`,
    connect: t`Connect`,
    choose: t`Choose`,
    map: t({ message: "Map", context: "migration step" }),
    review: t`Review`,
  }
  const setup = (SETUP_STEPS as readonly string[]).includes(step)
  useEffect(() => {
    const active = document.activeElement
    if (!active || active === document.body) heading.current?.focus({ preventScroll: true })
  }, [step])
  return (
    <SettingsPage
      part="migrations"
      back={{ label: <Trans>Imports</Trans>, to: "/settings/migrations" }}
      title={m?.source_address ?? t`New import`}
    >
      {setup && (
        <Tabs value={step} onValueChange={(key: string) => m && void navigate(`/migrations/${m.id}/${key}`)}>
          <TabsList aria-label={t`Import steps`} className="max-w-full overflow-x-auto">
            {SETUP_STEPS.map((s) => (
              <TabsTrigger key={s} value={s} disabled={s !== step && !(m && reachable(s, m))}>
                {names[s]}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      )}
      <header className="flex flex-col gap-1">
        <h2 ref={heading} tabIndex={-1} className="text-lg font-semibold outline-none">
          {title}
        </h2>
        {text && <p className="text-sm text-muted-foreground">{text}</p>}
      </header>
      {children}
    </SettingsPage>
  )
}
