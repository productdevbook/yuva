import { Trans, useLingui } from "@lingui/react/macro"

import { Choices } from "@/components/Choices"
import { ErrorAlert } from "@/components/ErrorAlert"
import { SettingsPart } from "@/components/SettingsPart"
import { Button } from "@/components/ui/button"
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { ALERT_KINDS, alertTime, useAlertText } from "@/features/analytics/alertText"
import { useAlerts, useSendReport, useSubscription, useUpdateSubscription } from "@/features/analytics/queries"
import { MoreButton } from "@/features/inbox/MoreButton"
import type { AnalyticsProperty } from "@/lib/api"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"

function Notify({ p }: { p: AnalyticsProperty }) {
  const { t } = useLingui()
  const { me } = useSession()
  const text = useAlertText()
  const sub = useSubscription(p.id)
  const update = useUpdateSubscription(p.id)
  const send = useSendReport(p.id)
  const s = sub.data
  const email = me.person.email
  const zone = p.timezone
  return (
    <SettingsPart
      title={<Trans>Notify me</Trans>}
      text={
        <Trans>
          Only for you, by e-mail to {email}. Reports are plain numbers, with no images and nothing that tracks opening
          or clicks.
        </Trans>
      }
    >
      {!s ? (
        sub.error ? (
          <ErrorAlert error={sub.error} />
        ) : (
          <Skeleton className="h-64 w-full" />
        )
      ) : (
        <FieldGroup>
          <Field>
            <Choices
              label={t`Report`}
              value={s.report}
              onChange={(report) => update.mutate({ report })}
              options={[
                ["none", t`None`],
                ["weekly", t`Weekly`],
                ["monthly", t`Monthly`],
              ]}
            />
            <FieldDescription>
              {s.report === "weekly" ? (
                <Trans>Every Monday at 08:00 in {zone}, about the week before.</Trans>
              ) : s.report === "monthly" ? (
                <Trans>On the 1st of each month at 08:00 in {zone}, about the month before.</Trans>
              ) : (
                <Trans>No scheduled reports.</Trans>
              )}
            </FieldDescription>
            <Button
              variant="outline"
              size="sm"
              className="w-auto! self-start"
              disabled={send.isPending}
              onClick={() => send.mutate(undefined, { onSuccess: () => toast(t`On its way to ${email}.`) })}
            >
              <Trans>Send me one now</Trans>
            </Button>
          </Field>
          {ALERT_KINDS.map((k) => {
            const help = text.help[k]
            return (
              <Field key={k} orientation="horizontal">
                <FieldContent>
                  <FieldLabel htmlFor={`alert-${k}`}>{text.kind[k]}</FieldLabel>
                  <FieldDescription>
                    {k === "support_load" && !p.inbox_id ? t`Needs a linked inbox. ${help}` : help}
                  </FieldDescription>
                </FieldContent>
                <Switch
                  id={`alert-${k}`}
                  checked={s.alerts.includes(k)}
                  disabled={update.isPending}
                  onCheckedChange={(on) =>
                    update.mutate({ alerts: ALERT_KINDS.filter((x) => (x === k ? on : s.alerts.includes(x))) })
                  }
                />
              </Field>
            )
          })}
        </FieldGroup>
      )}
      <ErrorAlert error={update.error ?? send.error} />
    </SettingsPart>
  )
}

export function Alerts({ p }: { p: AnalyticsProperty }) {
  const { i18n } = useLingui()
  const text = useAlertText()
  const alerts = useAlerts(p.id)
  const items = alerts.data?.pages.flatMap((x) => x.items) ?? []
  return (
    <>
      <Notify p={p} />
      {(items.length > 0 || alerts.error) && (
        <SettingsPart title={<Trans>Past alerts</Trans>}>
          <ErrorAlert error={alerts.error} />
          <ul className="text-sm">
            {items.map((a) => (
              <li key={a.id} className="flex flex-col border-b py-3 last:border-b-0">
                <span className="flex justify-between gap-3">
                  <span className="font-medium">{text.kind[a.kind]}</span>
                  <span className="text-muted-foreground">{alertTime(a, i18n.locale, p.timezone)}</span>
                </span>
                <span dir="auto">{text.sentence(a)}</span>
              </li>
            ))}
          </ul>
          <MoreButton query={alerts} />
        </SettingsPart>
      )}
    </>
  )
}
