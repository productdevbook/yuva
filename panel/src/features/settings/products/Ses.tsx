import { Trans } from "@lingui/react/macro"

import { SettingsPart } from "@/components/SettingsPart"
import { Note } from "@/features/settings/Note"
import { emailForm, isSesHost } from "@/features/settings/products/emailForm"
import { EmailSection } from "@/features/settings/products/EmailSection"
import { SesNames } from "@/features/settings/products/ReplyFields"
import type { Channel, EmailSes } from "@/lib/api"

function ServerState({ ses, domain }: { ses: EmailSes; domain: string }) {
  const tenant = ses.tenant ?? ""
  const detail = ses.detail ?? ""
  switch (ses.state) {
    case "isolated":
      return tenant ? (
        <Trans>
          Mail from this inbox goes out in its own Amazon SES tenant, <span dir="ltr">{tenant}</span>, so its reputation
          is kept apart from your other inboxes and other senders.
        </Trans>
      ) : (
        <Trans>
          Mail from this inbox goes out in its own Amazon SES tenant, so its reputation is kept apart from your other
          inboxes and other senders.
        </Trans>
      )
    case "pending":
      return <Trans>Setting up the inbox’s Amazon SES tenant…</Trans>
    case "identity_missing":
      return (
        <Trans>
          <span dir="ltr">{domain}</span> is not a verified identity in the server’s Amazon SES account. Mail goes out
          without tenant isolation and broadcasts are blocked. Ask the server’s operator to verify the domain.
        </Trans>
      )
    case "paused":
      return (
        <Trans>
          Amazon SES paused sending for this inbox. Its mail through SES is refused with “Sending disabled” until the
          server’s operator reinstates it. Other inboxes keep sending.
        </Trans>
      )
    case "error":
      return detail ? (
        <Trans>
          Amazon SES refused to set up the tenant: <span dir="ltr">{detail}</span>
        </Trans>
      ) : (
        <Trans>Amazon SES refused to set up the tenant.</Trans>
      )
    case "not_isolated":
      return <Trans>This channel is not isolated in an Amazon SES tenant.</Trans>
  }
}

function ChannelState({ ses }: { ses: EmailSes }) {
  const channelTenant = ses.channel_tenant ?? ""
  if (ses.state === "isolated" && channelTenant)
    return (
      <Trans>
        Mail carries the tenant <span dir="ltr">{channelTenant}</span> you typed below.
      </Trans>
    )
  if (ses.state === "not_isolated")
    return (
      <Trans>
        This channel sends through Amazon SES in another account or region, so Yuva cannot isolate it in a tenant. Mail
        goes out without one.
      </Trans>
    )
  return <Trans>Amazon SES refused a step of the tenant setup.</Trans>
}

function SesStatus({ ses, address }: { ses: EmailSes; address: string }) {
  if (ses.source !== "server" && !["isolated", "not_isolated", "error"].includes(ses.state)) return null
  if (ses.source !== "server" && ses.state === "isolated" && !ses.channel_tenant) return null
  return (
    <Note danger={ses.state === "paused" || ses.state === "error"}>
      <span>
        {ses.source === "server" ? (
          <ServerState ses={ses} domain={address.slice(address.lastIndexOf("@") + 1)} />
        ) : (
          <ChannelState ses={ses} />
        )}
      </span>
    </Note>
  )
}

export function Ses({ channel }: { channel: Channel }) {
  const email = channel.email
  const ses = email?.ses
  const form = emailForm(email)
  if (!email || (!ses && !isSesHost(form.host) && !(form.bc && isSesHost(form.bcHost)))) return null
  const status = ses && <SesStatus ses={ses} address={email.from_address || email.address} />
  const title = <Trans>Amazon SES</Trans>
  if (ses?.source === "server") return <SettingsPart title={<span id="ses">{title}</span>}>{status}</SettingsPart>
  return (
    <EmailSection
      channel={channel}
      id="ses"
      title={title}
      text={
        <Trans>
          If your Amazon SES account uses tenants, name the tenant this channel’s mail belongs to. Yuva adds it as
          X-SES-TENANT; the tenant must have this sending domain and the configuration set.
        </Trans>
      }
    >
      {(p) => (
        <>
          {status}
          <SesNames {...p} />
        </>
      )}
    </EmailSection>
  )
}
