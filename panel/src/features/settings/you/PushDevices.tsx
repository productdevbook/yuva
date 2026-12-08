import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardRow, CardRows } from "@/components/SettingsCard"
import { LockScreenPreview } from "@/features/settings/you/NotificationPreviews"
import { api, unwrap } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { formatDateTime } from "@/lib/format"
import { pushKeys, pushSupport, subscribe, unsubscribe, useBrowserSubscription, useVapidKey } from "@/lib/push"
import { toast } from "@/lib/toast"

export function PushDevices() {
  const { t, i18n } = useLingui()
  const qc = useQueryClient()
  const support = pushSupport()
  const vapid = useVapidKey()
  const browser = useBrowserSubscription()
  const [permission, setPermission] = useState(() => ("Notification" in window ? Notification.permission : "default"))
  const list = useQuery({
    queryKey: pushKeys.subscriptions,
    queryFn: () => unwrap(api.GET("/v1/me/push-subscriptions")).then((r) => r.items),
    enabled: support === "supported" && vapid.data !== null,
  })
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: pushKeys.subscriptions })
    void qc.invalidateQueries({ queryKey: pushKeys.browser })
  }
  const mine = list.data?.find((s) => !!browser.data && s.endpoint === browser.data)
  const turnOn = useMutation({
    mutationFn: () => subscribe(vapid.data!),
    onSettled: () => {
      setPermission(Notification.permission)
      refresh()
    },
  })
  const remove = useMutation({
    mutationFn: (id: string) =>
      id === mine?.id
        ? unsubscribe(id)
        : unwrap(
            api.DELETE("/v1/me/push-subscriptions/{pushSubscriptionId}", {
              params: { path: { pushSubscriptionId: id } },
            })
          ),
    onSettled: refresh,
  })
  const test = useMutation({
    mutationFn: (pushSubscriptionId: string) =>
      unwrap(
        api.POST("/v1/me/push-subscriptions/{pushSubscriptionId}/test", { params: { path: { pushSubscriptionId } } })
      ),
    onSuccess: () => {
      toast(t`Test sent. It should arrive in a few seconds.`)
      setTimeout(() => void qc.invalidateQueries({ queryKey: pushKeys.subscriptions }), 4000)
    },
  })
  const [confirm, dialog] = useConfirm()
  const status =
    support === "needs-install"
      ? t`On iPhone and iPad, add Yuva to your Home Screen with Share › Add to Home Screen, then open it from there to turn on notifications.`
      : support === "unsupported"
        ? t`This browser cannot receive push notifications.`
        : vapid.data === null
          ? t`This server is not set up to send push notifications.`
          : permission === "denied"
            ? t`Notifications are blocked for this site. Allow them in your browser's site settings, then reload.`
            : ""
  const canTurnOn = !status && vapid.data && list.data && !mine
  const error = turnOn.error ?? test.error ?? remove.error ?? list.error ?? vapid.error
  return (
    <Card
      title={<Trans>Push notifications</Trans>}
      text={<Trans>They reach your phone or computer even when the panel is closed.</Trans>}
      rows={
        <CardRows label={t`Devices`}>
          {(list.data ?? []).map((s) => {
            const created = formatDateTime(s.created_at, i18n.locale)
            const delivered = s.last_success_at && formatDateTime(s.last_success_at, i18n.locale)
            const failed =
              s.last_failure_at && (!s.last_success_at || s.last_failure_at > s.last_success_at) && s.last_error
            const dn = s.user_agent || t`Unknown device`
            return (
              <CardRow
                key={s.id}
                title={dn}
                text={
                  failed ? (
                    <span className="text-late">
                      <Trans>Last push failed: {failed}</Trans>
                    </span>
                  ) : delivered ? (
                    <Trans>
                      added {created} · last delivered {delivered}
                    </Trans>
                  ) : (
                    <Trans>added {created}</Trans>
                  )
                }
                end={
                  <>
                    {s.id === mine?.id && (
                      <Badge variant="secondary" className="max-sm:hidden">
                        <Trans>This device</Trans>
                      </Badge>
                    )}
                    <Button variant="outline" size="sm" disabled={test.isPending} onClick={() => test.mutate(s.id)}>
                      <Trans>Test</Trans>
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={t`Remove ${dn}`}
                      disabled={remove.isPending}
                      onClick={() =>
                        confirm({
                          title: <Trans>Remove {dn}?</Trans>,
                          description: <Trans>It will no longer receive notifications.</Trans>,
                          confirm: <Trans>Remove</Trans>,
                          run: () => remove.mutate(s.id),
                        })
                      }
                    >
                      <Trans>Remove…</Trans>
                    </Button>
                  </>
                }
              />
            )
          })}
          {error && (
            <div className="border-t px-4 py-3 sm:px-[18px]">
              <ErrorAlert error={error} />
            </div>
          )}
          {dialog}
        </CardRows>
      }
      preview={(list.data?.length ?? 0) > 0 && <LockScreenPreview />}
      foot={
        (status || canTurnOn) && (
          <>
            <p>{status || <Trans>This browser does not get push notifications yet.</Trans>}</p>
            {canTurnOn && (
              <Button
                variant="outline"
                size="sm"
                disabled={turnOn.isPending}
                onClick={() =>
                  turnOn.mutate(undefined, {
                    onSuccess: (result) => result === "denied" && toast(t`Notifications were not allowed.`),
                  })
                }
              >
                <Trans>Turn on for this device</Trans>
              </Button>
            )}
          </>
        )
      }
    />
  )
}
