import { Trans, useLingui } from "@lingui/react/macro"
import { CheckIcon } from "lucide-react"
import { Fragment } from "react"

import { LinkButton } from "@/components/LinkButton"
import { useRealtime } from "@/lib/realtime"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"

export const SETUP_STEPS = ["product", "channel", "install", "team"] as const
export type SetupStep = (typeof SETUP_STEPS)[number]

function Stepper({ step }: { step: SetupStep }) {
  const { t } = useLingui()
  const names: Record<SetupStep, string> = {
    product: t`Product`,
    channel: t`Channel`,
    install: t`Install`,
    team: t`Team`,
  }
  const at = SETUP_STEPS.indexOf(step)
  return (
    <ol aria-label={t`Setup steps`} className="flex min-w-0 items-center gap-2 text-sm">
      {SETUP_STEPS.map((s, i) => (
        <Fragment key={s}>
          {i > 0 && <li aria-hidden className="w-4 border-t max-md:hidden md:w-10" />}
          <li
            aria-current={i === at ? "step" : undefined}
            className={cn("flex items-center gap-1.5", i > at && "text-muted-foreground", i === at && "font-medium")}
          >
            <span
              className={cn(
                "grid size-5 shrink-0 place-items-center rounded-full border text-[11px] tabular-nums",
                i < at && "border-good bg-good text-white",
                i === at && "border-primary bg-primary text-primary-foreground"
              )}
            >
              {i < at ? <CheckIcon className="size-3" /> : i + 1}
            </span>
            <span className={cn(i !== at && "max-md:sr-only")}>{names[s]}</span>
          </li>
        </Fragment>
      ))}
    </ol>
  )
}

export function SetupFrame({
  step,
  title,
  text,
  exit,
  later,
  preview,
  children,
}: {
  step: SetupStep
  title: React.ReactNode
  text?: React.ReactNode
  exit: string
  later?: boolean
  preview?: React.ReactNode
  children: React.ReactNode
}) {
  const { workspaceId, membership } = useSession()
  useRealtime(workspaceId, membership.member_id)
  const n = SETUP_STEPS.indexOf(step) + 1
  return (
    <div className="flex min-h-svh flex-col bg-background">
      <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-3 border-b bg-background px-4">
        <div className="flex min-w-0 items-center gap-2 md:flex-1">
          <img src="/favicon.svg" alt="" className="size-6" />
          <span className="font-semibold">
            <Trans>Setup</Trans>
          </span>
          <span className="truncate text-sm text-muted-foreground max-sm:hidden">{membership.workspace.name}</span>
        </div>
        <Stepper step={step} />
        <div className="ms-auto flex justify-end md:flex-1">
          <LinkButton variant="ghost" to={exit}>
            {later ? <Trans>Finish later</Trans> : <Trans>Cancel</Trans>}
          </LinkButton>
        </div>
      </header>
      <div className="grid flex-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,600px)]">
        <main className="flex min-w-0 flex-col gap-4 px-4 py-8 lg:py-10">
          <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
            <header className="flex flex-col gap-2 pb-2">
              <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                <Trans>
                  Step {n} of {SETUP_STEPS.length}
                </Trans>
              </span>
              <h1 className="text-2xl leading-tight text-balance">{title}</h1>
              {text && <p className="text-muted-foreground">{text}</p>}
            </header>
            {children}
          </div>
        </main>
        {preview && (
          <aside className="flex min-w-0 flex-col gap-4 border-t bg-band px-4 py-8 lg:border-t-0 lg:border-s lg:py-10">
            {preview}
          </aside>
        )}
      </div>
    </div>
  )
}

export function StepBox({
  title,
  text,
  foot,
  children,
}: {
  title?: React.ReactNode
  text?: React.ReactNode
  foot?: React.ReactNode
  children?: React.ReactNode
}) {
  return (
    <section className="overflow-hidden rounded-xl border bg-card">
      {(title || children) && (
        <div className="flex flex-col gap-4 p-4 sm:p-5">
          {title && (
            <header className="flex flex-col gap-1">
              <h2 className="font-medium">{title}</h2>
              {text && <p className="text-sm text-muted-foreground">{text}</p>}
            </header>
          )}
          {children}
        </div>
      )}
      {foot && (
        <footer className="flex flex-wrap items-center justify-end gap-2 border-t bg-band px-4 py-3 text-sm text-muted-foreground sm:px-5">
          {foot}
        </footer>
      )}
    </section>
  )
}

export function DoneRow({
  icon,
  title,
  text,
  action,
}: {
  icon: React.ReactNode
  title: React.ReactNode
  text?: React.ReactNode
  action?: React.ReactNode
}) {
  return (
    <div className="flex items-center gap-3 px-4 py-3 sm:px-5">
      {icon}
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate">{title}</span>
        {text && <span className="truncate text-sm text-muted-foreground">{text}</span>}
      </div>
      <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-good/10 text-good">
        <CheckIcon className="size-4" />
      </span>
      {action}
    </div>
  )
}

export function NextSteps({ from }: { from: SetupStep }) {
  const { t } = useLingui()
  const rest: Record<SetupStep, [string, string]> = {
    product: [t`Product`, ""],
    channel: [t`Channel`, ""],
    install: [t`Install`, t`Add the code to your site; the step completes when the first message arrives.`],
    team: [t`Team`, t`Choose who replies to this product's conversations, or invite new people.`],
  }
  const later = SETUP_STEPS.slice(SETUP_STEPS.indexOf(from) + 1)
  if (later.length === 0) return null
  return (
    <ol className="divide-y overflow-hidden rounded-xl border bg-card">
      {later.map((s) => (
        <li key={s} className="flex items-center gap-3 px-4 py-3 text-muted-foreground sm:px-5">
          <span className="grid size-7 shrink-0 place-items-center rounded-full border border-dashed text-xs tabular-nums">
            {SETUP_STEPS.indexOf(s) + 1}
          </span>
          <span className="flex min-w-0 flex-col">
            <span className="text-foreground">{rest[s][0]}</span>
            <span className="text-sm">{rest[s][1]}</span>
          </span>
        </li>
      ))}
    </ol>
  )
}
