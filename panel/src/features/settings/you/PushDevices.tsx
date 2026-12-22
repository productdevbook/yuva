import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { ListError } from "@/components/ListError"
import { RowSkeletons } from "@/components/RowSkeletons"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardRow, CardRows } from "@/components/SettingsCard"
import { LockScreenPreview } from "@/features/settings/you/NotificationPreviews"
import { useMemberDevices } from "@/features/settings/you/notificationQueries"
import { api, unwrap, useVersion, type MemberDevice } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { formatDateTime } from "@/lib/format"
import { keys } from "@/lib/keys"
import { pushKeys, pushSupport, subscribe, unsubscribe, useBrowserSubscription, useVapidKey } from "@/lib/push"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"

const PLATFORM: Record<MemberDevice["platform"], string> = { ios: "iOS", android: "Android" }

type Delivery = Pick<MemberDevice, "created_at" | "last_success_at" | "last_failure_at" | "last_error">

function DeliveryText({ device: d }: { device: Delivery }) {
  const { i18n } = useLingui()
  const created = formatDateTime(d.created_at, i18n.locale)
  const delivered = d.last_success_at && formatDateTime(d.last_success_at, i18n.locale)
  const failed = d.last_failure_at && (!d.last_success_at || d.last_failure_at > d.last_success_at) && d.last_error
  if (failed)
    return (
      <span className="text-late">
        <Trans>Last push failed: {failed}</Trans>
      </span>
    )
  return delivered ? (
    <Trans>
      added {created} · last delivered {delivered}
    </Trans>
  ) : (
    <Trans>added {created}</Trans>
  )
}

function DeviceRow({
  name,
  text,
  current,
  testing,
  removing,
  onTest,
  onRemove,
}: {
  name: string
  text: React.ReactNode
  current?: boolean
  testing: boolean
  removing: boolean
  onTest: () => void
  onRemove: () => void
}) {
  const { t } = useLingui()
  return (
    <CardRow
      title={name}
      text={text}
      end={
        <>
          {current && (
            <Badge variant="secondary" className="max-sm:hidden">
              <Trans>This device</Trans>
            </Badge>
          )}
          <Button variant="outline" size="sm" disabled={testing} onClick={onTest}>
            <Trans>Test</Trans>
          </Button>
          <Button variant="ghost" size="sm" aria-label={t`Remove ${name}`} disabled={removing} onClick={onRemove}>
            <Trans>Remove…</Trans>
          </Button>
        </>
      }
    />
  )
}

export function PushDevices() {
  const { t } = useLingui()
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  const appsPush = useVersion().data?.member_apps?.push
  const phones = useMemberDevices()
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
    onSuccess: () => testSent(pushKeys.subscriptions),
  })
  const testSent = (queryKey: readonly string[]) => {
    toast(t`Test sent. It should arrive in a few seconds.`)
    setTimeout(() => void qc.invalidateQueries({ queryKey }), 4000)
  }
  const removePhone = useMutation({
    mutationFn: (deviceId: string) =>
      unwrap(api.DELETE("/v1/me/devices/{deviceId}", { params: { path: { deviceId } } })),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.myDevices(ws) }),
  })
  const testPhone = useMutation({
    mutationFn: (deviceId: string) =>
      unwrap(api.POST("/v1/me/devices/{deviceId}/test", { params: { path: { deviceId } } })),
    onSuccess: () => testSent(keys.myDevices(ws)),
  })
  const [confirm, dialog] = useConfirm()
  const confirmRemove = (name: string, description: React.ReactNode, run: () => void) =>
    confirm({ title: <Trans>Remove {name}?</Trans>, description, confirm: <Trans>Remove</Trans>, run })
  const status =
    support === "needs-install"
      ? t`On iPhone and iPad, add Yuva to your Home Screen with Share › Add to Home Screen, then open it from there to turn on notifications.`
      : support === "unsupported"
        ? t`This browser cannot receive push notifications.`
        : vapid.data === null
          ? appsPush
            ? t`This server does not send push notifications to browsers.`
            : t`This server is not set up to send push notifications.`
          : permission === "denied"
            ? t`Notifications are blocked for this site. Allow them in your browser's site settings, then reload.`
            : ""
  const canTurnOn = !status && vapid.data && list.data && !mine
  const error = turnOn.error ?? test.error ?? remove.error ?? testPhone.error ?? removePhone.error ?? vapid.error
  const loading = phones.isPending || (support === "supported" && (vapid.isPending || list.isLoading))
  const listError = list.error ?? phones.error
  const count = (list.data?.length ?? 0) + (phones.data?.length ?? 0)
  return (
    <Card
      title={<Trans>Push notifications</Trans>}
      text={<Trans>They reach your phone or computer even when the panel is closed.</Trans>}
      rows={
        <CardRows label={t`Devices`}>
          {(list.data ?? []).map((s) => {
            const dn = s.user_agent || t`Unknown device`
            return (
              <DeviceRow
                key={s.id}
                name={dn}
                text={<DeliveryText device={s} />}
                current={s.id === mine?.id}
                testing={test.isPending}
                removing={remove.isPending}
                onTest={() => test.mutate(s.id)}
                onRemove={() =>
                  confirmRemove(dn, <Trans>It will no longer receive notifications.</Trans>, () => remove.mutate(s.id))
                }
              />
            )
          })}
          {(phones.data ?? []).map((d) => (
            <DeviceRow
              key={d.id}
              name={d.name}
              text={
                <>
                  {PLATFORM[d.platform]} · <DeliveryText device={d} />
                </>
              }
              testing={testPhone.isPending}
              removing={removePhone.isPending}
              onTest={() => testPhone.mutate(d.id)}
              onRemove={() =>
                confirmRemove(
                  d.name,
                  <Trans>
                    It stops getting notifications until the app is opened again. To stop it for good, sign the app out
                    under Profile.
                  </Trans>,
                  () => removePhone.mutate(d.id)
                )
              }
            />
          ))}
          {loading && <RowSkeletons count={1} />}
          {listError && (
            <ListError
              error={listError}
              onRetry={() => {
                if (list.error) void list.refetch()
                if (phones.error) void phones.refetch()
              }}
            />
          )}
          {!loading && !listError && count === 0 && (
            <CardRow className="text-muted-foreground">
              <Trans>No browser or phone gets push notifications yet.</Trans>
            </CardRow>
          )}
          {error && (
            <div className="border-t px-4 py-3 sm:px-[18px]">
              <ErrorAlert error={error} />
            </div>
          )}
          {dialog}
        </CardRows>
      }
      preview={count > 0 && <LockScreenPreview />}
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
