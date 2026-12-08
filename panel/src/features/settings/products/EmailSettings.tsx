import { Trans, useLingui } from "@lingui/react/macro"
import { MailIcon } from "lucide-react"

import { CopyText } from "@/components/CopyText"
import { CheckRow } from "@/components/SettingsBlocks"
import { CardBody, CardFoot, CardHeading, CardPreview, SettingsCard } from "@/components/SettingsCard"
import { AreaField, TextField } from "@/features/settings/inputs"
import { useChannelAction } from "@/features/settings/products/channelQueries"
import { EmailSection } from "@/features/settings/products/EmailSection"
import { AddressField, SenderFields } from "@/features/settings/products/ReplyFields"
import { RotatedValue } from "@/features/settings/products/RotatedValue"
import { SmtpFields } from "@/features/settings/products/SmtpFields"
import { api, unwrap, type Channel } from "@/lib/api"

function ForwardingAddress({ channel }: { channel: Channel }) {
  const value = channel.forwarding_address
  const own = channel.email?.address ?? ""
  const rotate = useChannelAction(channel, () =>
    unwrap(
      api.POST("/v1/channels/{channelId}/forwarding-address/rotate", { params: { path: { channelId: channel.id } } })
    )
  )
  if (!value) return null
  return (
    <RotatedValue
      label={<Trans>Forwarding address</Trans>}
      hint={
        <Trans>
          Another address this channel receives mail at. Forward a mailbox here, for example {own} at its provider;
          forwarding to {own} itself would loop.
        </Trans>
      }
      value={value}
      ask={<Trans>Give the channel a new forwarding address?</Trans>}
      warning={
        <Trans>
          Mail to {value} is refused from then on. Change the forwarding at the provider to the new address right away,
          or forwarded mail no longer reaches Yuva.
        </Trans>
      }
      busy={rotate.isPending}
      error={rotate.error}
      onRotate={() => rotate.mutate()}
    />
  )
}

export function Receiving({ channel }: { channel: Channel }) {
  return (
    <EmailSection
      channel={channel}
      id="receiving"
      title={<Trans>Receiving</Trans>}
      text={<Trans>The address customers write to; mail that arrives there lands on this channel.</Trans>}
      note={<Trans>At most 320 characters; an address another channel receives cannot be chosen.</Trans>}
    >
      {(p) => <AddressField {...p} />}
    </EmailSection>
  )
}

export function Forwarding({ channel }: { channel: Channel }) {
  if (!channel.forwarding_address) return null
  return (
    <SettingsCard id="forwarding">
      <CardBody>
        <CardHeading
          title={<Trans>Forwarding</Trans>}
          text={
            <Trans>A second address the channel receives mail at; forward your mailbox here at its provider.</Trans>
          }
        />
        <ForwardingAddress channel={channel} />
        <div className="flex flex-col gap-2 text-[13px] text-muted-foreground">
          <p>
            <Trans>
              Or forward mail for this address to the Cloudflare Email Worker in edge/ of the Yuva repository, or to any
              mail server that posts each message to this server's ingress URL, signed with YUVA_INGRESS_SECRET:
            </Trans>
          </p>
          <CopyText value={`${window.location.origin}/ingress/email`} />
        </div>
      </CardBody>
      <CardFoot note={<Trans>After a new forwarding address, mail to the old one is refused.</Trans>} />
    </SettingsCard>
  )
}

function MailPreview({ from, address, children }: { from: string; address: string; children?: React.ReactNode }) {
  return (
    <CardPreview icon={<MailIcon />} label={<Trans>What the customer receives</Trans>}>
      <div className="flex flex-col gap-1 rounded-lg border bg-card p-3 text-sm">
        <span className="min-w-0 truncate">
          <span className="font-medium">{from}</span> <span className="text-muted-foreground">&lt;{address}&gt;</span>
        </span>
        {children && (
          <p className="mt-1 border-t pt-2 whitespace-pre-wrap" dir="auto">
            {children}
          </p>
        )}
      </div>
    </CardPreview>
  )
}

export function Replies({ channel }: { channel: Channel }) {
  return (
    <EmailSection
      channel={channel}
      id="replies"
      title={<Trans>Replies</Trans>}
      text={<Trans>Replies go out through your own SMTP account. Leave the host empty to only receive mail.</Trans>}
      note={<Trans>The password is stored encrypted and never shown again.</Trans>}
      preview={(f) =>
        f.host.trim() && (
          <MailPreview from={f.displayName.trim() || channel.name} address={f.fromAddress.trim() || f.address.trim()} />
        )
      }
    >
      {(p) => (
        <>
          <SenderFields {...p} />
          <SmtpFields id="smtp" smtp={p.f} set={p.set} error={(field) => p.error(`smtp.${field}`)} />
        </>
      )}
    </EmailSection>
  )
}

export function AutoReply({ channel }: { channel: Channel }) {
  const { t } = useLingui()
  return (
    <EmailSection
      channel={channel}
      id="auto-reply"
      title={<Trans>Auto-reply</Trans>}
      text={<Trans>Greets new conversations by e-mail. Never sent to automatic mail or spam.</Trans>}
      note={<Trans>Text up to 5,000 characters; once per contact every 1 to 8,760 hours.</Trans>}
      preview={(f) =>
        f.autoReply &&
        f.autoReplyText.trim() && (
          <MailPreview from={f.displayName.trim() || channel.name} address={f.fromAddress.trim() || f.address.trim()}>
            {f.autoReplyText}
          </MailPreview>
        )
      }
    >
      {({ f, set, error }) => (
        <>
          <CheckRow
            id="auto-reply-on"
            title={<Trans>Send an auto-reply</Trans>}
            checked={f.autoReply}
            onChange={(autoReply) => set({ autoReply })}
          />
          {f.autoReply && (
            <>
              <AreaField
                id="auto-reply-text"
                label={<Trans>Text</Trans>}
                error={error("auto_reply.text")}
                rows={4}
                maxLength={5000}
                required
                placeholder={t`Thanks for writing. We usually answer within a day.`}
                value={f.autoReplyText}
                onChange={(autoReplyText) => set({ autoReplyText })}
              />
              <TextField
                id="auto-reply-interval"
                type="number"
                min={1}
                max={8760}
                label={<Trans>At most once per contact every (hours)</Trans>}
                error={error("auto_reply.interval_hours")}
                value={f.interval}
                onChange={(interval) => set({ interval })}
              />
            </>
          )}
        </>
      )}
    </EmailSection>
  )
}

export function BroadcastSending({ channel }: { channel: Channel }) {
  return (
    <EmailSection
      channel={channel}
      id="broadcasts"
      title={<Trans>Broadcast sending</Trans>}
      note={<Trans>1 to 100 mails a second. Support replies are never slowed down by a broadcast.</Trans>}
      text={
        <Trans>
          Broadcasts from this channel go out through its SMTP account for replies, or through a separate account. A
          separate account, ideally on its own subdomain, keeps spam complaints about newsletters away from your support
          mail.
        </Trans>
      }
    >
      {({ f, set, error }) => (
        <>
          <CheckRow
            id="broadcast-account"
            title={<Trans>Use a separate account for broadcasts</Trans>}
            hint={
              f.bcHad &&
              !f.bc && <Trans>Saving removes the broadcast account; broadcasts then use the account for replies.</Trans>
            }
            checked={f.bc}
            onChange={(bc) => set({ bc })}
          />
          {f.bc && (
            <SmtpFields
              id="broadcast-smtp"
              required
              smtp={{
                host: f.bcHost,
                port: f.bcPort,
                tls: f.bcTls,
                username: f.bcUsername,
                password: f.bcPassword,
                passwordSet: f.bcPasswordSet,
                clearing: f.bcClearing,
              }}
              set={(p) =>
                set(
                  Object.fromEntries(
                    Object.entries(p).map(([k, v]) => [`bc${k[0].toUpperCase()}${k.slice(1)}`, v])
                  ) as Partial<typeof f>
                )
              }
              error={(field) => error(`broadcast_smtp.${field}`)}
            />
          )}
          <TextField
            id="broadcast-rate"
            type="number"
            min={1}
            max={100}
            label={<Trans>Pace (mails a second)</Trans>}
            hint={
              <>
                <Trans>
                  Stay under your provider’s sending rate. Support replies are never slowed down by a broadcast.
                </Trans>{" "}
                <Trans>
                  Amazon SES shows your account’s maximum send rate in its console; new accounts often start at 14. A
                  mailbox account such as Google Workspace or Microsoft 365 is not made for bulk mail: keep it at 1.
                </Trans>
              </>
            }
            error={error("broadcast_rate")}
            value={f.rate}
            onChange={(rate) => set({ rate })}
          />
        </>
      )}
    </EmailSection>
  )
}
