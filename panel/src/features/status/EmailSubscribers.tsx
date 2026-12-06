import { Trans, useLingui } from "@lingui/react/macro"
import { TriangleAlertIcon } from "lucide-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PickSelect } from "@/components/PickSelect"
import { SettingsPart } from "@/components/SettingsPart"
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Switch } from "@/components/ui/switch"
import { useInboxChannels } from "@/features/broadcasts/listQueries"
import { canSend } from "@/features/broadcasts/lists/queries"
import { LinkField } from "@/features/linking/LinkForm"
import { Notice } from "@/features/public/Notice"
import { usePatchStatusPage } from "@/features/status/queries"
import type { StatusPage } from "@/lib/api"

export function EmailSubscribers({ page }: { page: StatusPage }) {
  const { t } = useLingui()
  const patch = usePatchStatusPage(page.id)
  const channels = (useInboxChannels(page.inbox_id).data ?? []).filter(canSend)
  const sub = page.email_subscribers
  const channelId = sub.channel_id ?? ""
  const options = channels.map((c): [string, string] => [c.id, c.email?.address ?? c.name])
  if (channelId && !options.some(([id]) => id === channelId)) options.unshift([channelId, t`Channel that cannot send`])
  const warnings: Record<(typeof sub.warnings)[number], string> = {
    no_deliverability_check: t`The sending domain has not passed a check of SPF, DKIM and DMARC yet. Notices may land in spam.`,
    no_postal_address: t`The inbox names no postal address for the sender. Add one in the inbox settings.`,
    dkim_unaligned: t`Mail is not signed with a key of the sender’s own domain, which Gmail and Yahoo expect.`,
  }
  return (
    <SettingsPart
      title={<Trans>E-mail subscribers</Trans>}
      text={<Trans>Visitors subscribe on the page and get a mail when an incident or maintenance changes.</Trans>}
    >
      <FieldGroup>
        <Field orientation="horizontal">
          <FieldContent>
            <FieldLabel htmlFor="status-email">
              <Trans>Send notices by e-mail</Trans>
            </FieldLabel>
            <FieldDescription>
              {channels.length === 0 ? (
                <Trans>The product needs an e-mail channel that can send first.</Trans>
              ) : (
                <Trans>Subscribers confirm their address by mail before they get notices.</Trans>
              )}
            </FieldDescription>
          </FieldContent>
          <Switch
            id="status-email"
            checked={sub.enabled}
            disabled={patch.isPending || (!sub.enabled && channels.length === 0)}
            onCheckedChange={(enabled) =>
              patch.mutate({
                email_subscribers: { enabled, ...(enabled && !channelId ? { channel_id: channels[0]?.id } : {}) },
              })
            }
          />
        </Field>
        {sub.enabled && options.length > 0 && (
          <LinkField id="status-sender" label={<Trans>Sent from</Trans>}>
            <PickSelect
              id="status-sender"
              value={channelId}
              options={options}
              onChange={(channel_id) => patch.mutate({ email_subscribers: { channel_id } })}
            />
          </LinkField>
        )}
      </FieldGroup>
      <ErrorAlert error={patch.error} />
      {sub.enabled && sub.sender_ready === false && (
        <Notice icon={<TriangleAlertIcon className="text-warn" />}>
          <Trans>The sending channel cannot send, so nobody gets notices. Choose another one.</Trans>
        </Notice>
      )}
      {sub.enabled &&
        sub.warnings.map((w) => (
          <Notice key={w} icon={<TriangleAlertIcon className="text-warn" />}>
            {warnings[w]}
          </Notice>
        ))}
    </SettingsPart>
  )
}
