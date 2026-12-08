import { Trans, useLingui } from "@lingui/react/macro"
import { CheckIcon } from "lucide-react"
import { Fragment, useEffect, useRef } from "react"
import { Link } from "react-router"

import { FrameSide } from "@/features/migrations/FrameSide"
import { StateBadge } from "@/features/migrations/parts"
import { isFile, reachable, STEPS, type StepKey } from "@/features/migrations/steps"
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
    hint: {
      source: t`Where your e-mail is now.`,
      connect: t`Read-only access to the source.`,
      choose: t`Which folders, and how far back.`,
      map: t`Where it goes, and which addresses are your team's.`,
      review: t`A dry run: check once more before copying.`,
      copy: t`History arrives newest first; your team keeps working meanwhile.`,
      switch: t`Send new mail to Yuva; Yuva checks that it arrives.`,
      done: t`Syncing stops and the access details are deleted.`,
    } satisfies Record<StepKey, string>,
  }
}

function shownSteps(m?: Migration) {
  return STEPS.filter((s) => s !== "switch" || !isFile(m))
}

function Stepper({ step, m }: { step: StepKey; m?: Migration }) {
  const { t } = useLingui()
  const { name } = useStepText()
  const steps = shownSteps(m)
  const at = steps.indexOf(step)
  return (
    <nav aria-label={t`Import steps`} className="overflow-x-auto border-b px-4">
      <ol className="mx-auto flex w-max items-center gap-2 py-2.5 text-sm">
        {steps.map((s, i) => {
          const done = i < at
          const open = !!m && s !== step && reachable(s, m)
          const body = (
            <>
              <span
                className={cn(
                  "grid size-5 shrink-0 place-items-center rounded-full border text-[11px] tabular-nums",
                  done && "border-good bg-good text-white",
                  i === at && "border-primary bg-primary text-primary-foreground"
                )}
              >
                {done ? <CheckIcon className="size-3" /> : i + 1}
              </span>
              <span className={cn(i !== at && "max-sm:sr-only")}>{name[s]}</span>
            </>
          )
          return (
            <Fragment key={s}>
              {i > 0 && <li aria-hidden className="w-3 border-t sm:w-8" />}
              <li
                aria-current={i === at ? "step" : undefined}
                className={cn("flex items-center", i > at && "text-muted-foreground", i === at && "font-medium")}
              >
                {open ? (
                  <Link
                    to={`/migrations/${m.id}/${s}`}
                    className="flex items-center gap-1.5 rounded-sm hover:underline"
                  >
                    {body}
                  </Link>
                ) : (
                  <span className="flex items-center gap-1.5">{body}</span>
                )}
              </li>
            </Fragment>
          )
        })}
      </ol>
    </nav>
  )
}

function Around({ step, m, after }: { step: StepKey; m?: Migration; after?: boolean }) {
  const { name, hint } = useStepText()
  const steps = shownSteps(m)
  const at = steps.indexOf(step)
  const list = after ? steps.slice(at + 1) : steps.slice(0, at)
  if (list.length === 0 || !m) return null
  return (
    <ol className="divide-y overflow-hidden rounded-xl border bg-card text-sm">
      {list.map((s) => {
        const n = steps.indexOf(s) + 1
        return (
          <li key={s} className="flex items-center gap-3 px-4 py-3 sm:px-5">
            {after ? (
              <span className="grid size-6 shrink-0 place-items-center rounded-full border text-xs text-muted-foreground tabular-nums">
                {n}
              </span>
            ) : (
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-good text-white">
                <CheckIcon className="size-3.5" />
              </span>
            )}
            <span className="flex min-w-0 flex-1 flex-col">
              <span className={cn(after && "text-muted-foreground")}>{after ? name[s] : `${n} · ${name[s]}`}</span>
              {after && <span className="text-muted-foreground">{hint[s]}</span>}
            </span>
            {!after && reachable(s, m) && (
              <Link to={`/migrations/${m.id}/${s}`} className="font-medium hover:underline">
                <Trans>Change</Trans>
              </Link>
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
  children,
}: {
  step: StepKey
  m?: Migration
  title: React.ReactNode
  text?: React.ReactNode
  children: React.ReactNode
}) {
  const { t } = useLingui()
  const { name } = useStepText()
  const heading = useRef<HTMLHeadingElement>(null)
  const n = shownSteps(m).indexOf(step) + 1
  useEffect(() => {
    const active = document.activeElement
    if (!active || active === document.body) heading.current?.focus({ preventScroll: true })
  }, [step])
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="flex min-h-12 flex-wrap items-center gap-x-2 gap-y-1 border-b px-4 py-2 text-sm">
        <nav aria-label={t`Breadcrumb`} className="flex min-w-0 items-center gap-2 text-muted-foreground">
          <Link to="/settings" className="hover:underline max-sm:hidden">
            <Trans>Settings</Trans>
          </Link>
          <span aria-hidden className="max-sm:hidden">
            /
          </span>
          <Link to="/settings/migrations" className="hover:underline">
            <Trans>Imports</Trans>
          </Link>
          <span aria-hidden>/</span>
        </nav>
        <h1 className="min-w-0 truncate font-medium">{m?.source_address ?? t`New import`}</h1>
        {m && <StateBadge m={m} />}
      </div>
      <Stepper step={step} m={m} />
      <div className="mx-auto grid w-full max-w-6xl items-start gap-6 p-4 lg:grid-cols-[minmax(0,1fr)_296px] lg:p-6">
        <div className="flex min-w-0 flex-col gap-4">
          <Around step={step} m={m} />
          <section className="overflow-hidden rounded-xl border bg-card">
            <header className="flex items-center gap-2 border-b bg-band px-4 py-2.5 text-sm sm:px-5">
              <span className="grid size-5 place-items-center rounded-full bg-primary text-[11px] text-primary-foreground tabular-nums">
                {n}
              </span>
              <span className="font-medium">{name[step]}</span>
            </header>
            <div className="flex flex-col gap-5 p-4 sm:p-5">
              <header className="flex flex-col gap-1">
                <h2 ref={heading} tabIndex={-1} className="text-lg font-medium outline-none">
                  {title}
                </h2>
                {text && <p className="text-sm text-muted-foreground">{text}</p>}
              </header>
              {children}
            </div>
          </section>
          <Around step={step} m={m} after />
          {m && (
            <p className="text-sm text-muted-foreground">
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
  )
}
