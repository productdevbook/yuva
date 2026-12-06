import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { SelectList } from "@/components/SelectList"
import { SettingsPart } from "@/components/SettingsPart"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { api, unwrap } from "@/lib/api"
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
  return (
    <SettingsPart
      title={<Trans>Push notifications</Trans>}
      text={status || <Trans>Get notified on your phone or computer, even when the panel is closed.</Trans>}
    >
      {!!list.data?.length && (
        <SelectList
          label={t`Devices`}
          rows={list.data.map((s) => {
            const created = formatDateTime(s.created_at, i18n.locale)
            const delivered = s.last_success_at && formatDateTime(s.last_success_at, i18n.locale)
            const failed =
              s.last_failure_at && (!s.last_success_at || s.last_failure_at > s.last_success_at) && s.last_error
            return {
              id: s.id,
              name: s.user_agent || t`Unknown device`,
              text: failed ? (
                <span className="text-late">
                  <Trans>Last push failed: {failed}</Trans>
                </span>
              ) : delivered ? (
                <Trans>
                  Added {created}, last delivered {delivered}
                </Trans>
              ) : (
                <Trans>Added {created}</Trans>
              ),
              end: (
                <>
                  {s.id === mine?.id && (
                    <Badge variant="secondary">
                      <Trans>This device</Trans>
                    </Badge>
                  )}
                  <Button variant="outline" size="sm" disabled={test.isPending} onClick={() => test.mutate(s.id)}>
                    <Trans>Test</Trans>
                  </Button>
                </>
              ),
            }
          })}
          remove={{ description: <Trans>They will no longer receive notifications.</Trans>, run: remove.mutateAsync }}
        />
      )}
      {!status && vapid.data && list.data && !mine && (
        <Button
          variant="outline"
          className="self-start"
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
      <ErrorAlert error={turnOn.error ?? test.error ?? list.error ?? vapid.error} />
    </SettingsPart>
  )
}
