import { Trans, useLingui } from "@lingui/react/macro"
import { CheckIcon } from "lucide-react"
import { Fragment, useEffect, useRef } from "react"
import { Link } from "@hamur/adapter-react"

import { PageHead, pageFrame } from "@/components/Page"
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
    <nav aria-label={t`Import steps`} className="relative -mx-1 overflow-x-auto px-1 [scrollbar-width:none]">
      <ol className="flex w-max flex-wrap items-center gap-2 py-1 text-[13px] text-ink-quiet">
        {steps.map((s, i) => {
          const done = i < at
          const open = !!m && s !== step && reachable(s, m)
          const body = (
            <>
              <span
                className={cn(
                  "grid size-6 shrink-0 place-items-center rounded-full border-[1.5px] border-line-strong text-xs tabular-nums",
                  done && "border-good bg-good text-white",
                  i === at && "border-brand text-brand"
                )}
              >
                {done ? <CheckIcon className="size-3" /> : i + 1}
              </span>
              <span className={cn(i !== at && "sr-only")}>{name[s]}</span>
            </>
          )
          return (
            <Fragment key={s}>
              {i > 0 && <li aria-hidden className="w-6 border-t border-line-strong" />}
              <li
                aria-current={i === at ? "step" : undefined}
                className={cn("flex items-center", i === at && "font-semibold text-ink")}
              >
                {open ? (
                  <Link to={`/migrations/${m.id}/${s}`} className="flex items-center gap-2 rounded-sm hover:text-ink">
                    {body}
                  </Link>
                ) : (
                  <span className="flex items-center gap-2">{body}</span>
                )}
              </li>
            </Fragment>
          )
        })}
      </ol>
    </nav>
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
      <div className={cn(pageFrame, "gap-4")}>
        <PageHead
          title={m?.source_address ?? t`New import`}
          badges={m && <StateBadge m={m} />}
          trail={[{ label: <Trans>Imports</Trans>, to: "/settings/migrations" }]}
        />
        <Stepper step={step} m={m} />
        <div
          className={cn("grid w-full items-start gap-6", m ? "lg:grid-cols-[minmax(0,720px)_296px]" : "max-w-[720px]")}
        >
          <div className="flex min-w-0 flex-col gap-4">
            <section aria-label={name[step]} className="overflow-hidden rounded-xl border bg-card">
              <div className="flex flex-col gap-5 p-4">
                <header className="flex flex-col gap-1">
                  <h2 ref={heading} tabIndex={-1} className="text-base leading-[22px] font-semibold outline-none">
                    {title}
                  </h2>
                  {text && <p className="text-[13px] text-ink-quiet">{text}</p>}
                </header>
                {children}
              </div>
              {foot && (
                <footer className="flex min-h-12 flex-wrap items-center gap-2 border-t px-4 py-2">{foot}</footer>
              )}
            </section>
            {m && (
              <p className="text-[13px] text-ink-quiet">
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
