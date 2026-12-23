import { Trans, useLingui } from "@lingui/react/macro"
import { useEffect, useRef } from "react"
import { Link } from "@hamur/adapter-react"

import { Trail } from "@/components/Page"
import { FrameSide } from "@/features/migrations/FrameSide"
import { StateBadge } from "@/features/migrations/parts"
import { isFile, reachable, SETUP_STEPS, STEPS, type StepKey } from "@/features/migrations/steps"
import type { Migration } from "@/lib/api"
import { cn } from "@/lib/utils"

function useStepText() {
  const { t } = useLingui()
  return {
    name: {
      source: t`Source`,
      connect: t`Connect`,
      choose: t`Choose`,
      map: t({ message: "Map", context: "migration step" }),
      review: t`Review`,
      copy: t`Copy`,
      switch: t`Switch`,
      done: t({ message: "Done", context: "migration step" }),
    } satisfies Record<StepKey, string>,
  }
}

function shownSteps(step: StepKey, m?: Migration) {
  if ((SETUP_STEPS as readonly StepKey[]).includes(step)) return [...SETUP_STEPS] as StepKey[]
  return STEPS.filter((s) => !(SETUP_STEPS as readonly StepKey[]).includes(s) && (s !== "switch" || !isFile(m)))
}

function Stepper({ step, m }: { step: StepKey; m?: Migration }) {
  const { t } = useLingui()
  const { name } = useStepText()
  const steps = shownSteps(step, m)
  const at = steps.indexOf(step)
  return (
    <ol className="y-stp" aria-label={t`Import steps`}>
      {steps.map((s, i) => {
        const open = !!m && s !== step && reachable(s, m)
        const body = (
          <>
            <b>{i + 1}</b>
            <span>{name[s]}</span>
          </>
        )
        return (
          <li key={s} className={cn(i < at && "y-dn")} aria-current={i === at ? "step" : undefined}>
            {open ? (
              <Link to={`/migrations/${m.id}/${s}`} className="flex items-center gap-2 hover:text-ink">
                {body}
              </Link>
            ) : (
              body
            )}
          </li>
        )
      })}
    </ol>
  )
}

export function Frame({
  step,
  m,
  title,
  text,
  foot,
  children,
}: {
  step: StepKey
  m?: Migration
  title: React.ReactNode
  text?: React.ReactNode
  foot?: React.ReactNode
  children: React.ReactNode
}) {
  const { t } = useLingui()
  const { name } = useStepText()
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    const active = document.activeElement
    if (!active || active === document.body) heading.current?.focus({ preventScroll: true })
  }, [step])
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="y-mn" data-page="MigrationNew">
        <div className={cn(m ? "grid w-full items-start gap-6 lg:grid-cols-[minmax(0,720px)_296px]" : "y-flow")}>
          <div className="min-w-0">
            <Trail trail={[{ label: <Trans>Imports</Trans>, to: "/settings/migrations" }]} />
            <h1 className="y-row y-wrap y-b6 mb-4" dir="auto">
              {m?.source_address ?? t`New import`}
              {m && <StateBadge m={m} />}
            </h1>
            <Stepper step={step} m={m} />
            <section aria-label={name[step]} className="y-cd">
              <div className="y-cb flex flex-col gap-4">
                <header>
                  <h2 ref={heading} tabIndex={-1} className="y-b6 y-s16 outline-none">
                    {title}
                  </h2>
                  {text && <p className="y-q y-s13 y-mt4">{text}</p>}
                </header>
                {children}
              </div>
              {foot && <div className="y-cf flex-wrap py-2">{foot}</div>}
            </section>
            {m && (
              <p className="y-s13 y-q y-mt12">
                <Trans>You can close this page; the import goes on from where it is in the Imports list.</Trans>
              </p>
            )}
          </div>
          {m && (
            <aside className="flex min-w-0 flex-col gap-5 text-sm max-lg:border-t max-lg:pt-6">
              <FrameSide m={m} />
            </aside>
          )}
        </div>
      </div>
    </div>
  )
}
