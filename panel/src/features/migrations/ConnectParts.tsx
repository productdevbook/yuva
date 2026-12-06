import { Trans, useLingui } from "@lingui/react/macro"
import { CheckIcon, CircleIcon, XIcon } from "lucide-react"

import { LinkButton } from "@/components/LinkButton"
import { SettingsPart } from "@/components/SettingsPart"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { Steps } from "@/features/migrations/parts"
import { Note, OutLink } from "@/features/settings/Note"
import { guideUrl, TEST_STEPS, useMigrationText, useTestCodeText } from "@/features/migrations/text"
import type { Migration, MigrationPreset, MigrationTestResult } from "@/lib/api"

export function Guide({
  title,
  steps,
  link,
  linkLabel,
  preset,
  children,
}: {
  title: React.ReactNode
  steps: string[]
  link?: string
  linkLabel?: string
  preset: MigrationPreset
  children?: React.ReactNode
}) {
  const full = guideUrl(preset.guide)
  return (
    <SettingsPart title={title}>
      <Steps steps={steps} />
      {children}
      <div className="flex flex-wrap gap-2">
        {link && link !== full && <OutLink href={link}>{linkLabel}</OutLink>}
        <OutLink href={full} variant={link && link !== full ? "ghost" : "outline"}>
          <Trans>Full guide</Trans>
        </OutLink>
      </div>
    </SettingsPart>
  )
}

export function Ready({ m, title, resumed }: { m: Migration; title: React.ReactNode; resumed?: boolean }) {
  return (
    <Note title={title}>
      {resumed ? (
        <Trans>The migration continues where it stopped.</Trans>
      ) : (
        <Trans>If an assistant sent you here, you can go back to it now, or choose what to bring yourself.</Trans>
      )}
      <LinkButton
        className="text-primary-foreground! no-underline!"
        to={resumed ? `/migrations/${m.id}` : `/migrations/${m.id}/choose`}
      >
        <Trans>Continue</Trans>
      </LinkButton>
    </Note>
  )
}

export function TestButton({ again, busy, ready }: { again: boolean; busy: boolean; ready: boolean }) {
  return (
    <Button type="submit" className="self-start" disabled={!ready || busy}>
      {busy && <Spinner data-icon="inline-start" />}
      {again ? <Trans>Test again</Trans> : <Trans>Test connection</Trans>}
    </Button>
  )
}

export function TestFailure({
  result,
  provider,
  host,
}: {
  result: MigrationTestResult | null
  provider: string
  host: string
}) {
  const codeText = useTestCodeText()
  const failed = result?.steps.find((s) => !s.ok)
  if (!failed?.code) return null
  return (
    <Note danger title={codeText(failed.code, provider, host)}>
      {failed.detail && <code className="font-mono text-xs break-all">{failed.detail}</code>}
    </Note>
  )
}

export function TestSteps({ pending, result }: { pending: boolean; result: MigrationTestResult | null }) {
  const { t } = useLingui()
  const text = useMigrationText()
  if (!pending && !result) return null
  const ran = new Map((result?.steps ?? []).map((s) => [s.step, s]))
  return (
    <div className="flex flex-col gap-2 text-sm">
      <p role="status" aria-live="polite" className="font-medium">
        {pending ? (
          <Trans>Testing the connection…</Trans>
        ) : result?.ok ? (
          <Trans>Every step passed.</Trans>
        ) : (
          <Trans>The test stopped at a step.</Trans>
        )}
      </p>
      <ol>
        {TEST_STEPS.map((step) => {
          const s = ran.get(step)
          const [icon, state] = pending
            ? [<Spinner key="i" />, t`Checking`]
            : !s
              ? [<CircleIcon key="i" aria-hidden className="size-4 text-muted-foreground" />, t`Not run`]
              : s.ok
                ? [<CheckIcon key="i" aria-hidden className="size-4 text-good" />, t`Passed`]
                : [<XIcon key="i" aria-hidden className="size-4 text-late" />, t`Failed`]
          return (
            <li key={step} className="flex items-center gap-3 border-b py-2 last:border-b-0">
              {icon}
              <span className="flex-1">{text.step[step]}</span>
              <span className="text-muted-foreground">{state}</span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
