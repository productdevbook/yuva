import { Trans, useLingui } from "@lingui/react/macro"
import { CodeIcon, MailIcon, MessageSquareIcon, SmartphoneIcon } from "lucide-react"
import { useEffect } from "react"
import { Navigate, useRoute } from "@hamur/adapter-react"

import { LinkButton } from "@/components/LinkButton"
import { AttentionCard, CardStack } from "@/components/SettingsCard"
import { Loaded } from "@/features/settings/Loaded"
import { AddressProof } from "@/features/settings/products/AddressProof"
import { AppUpdates } from "@/features/settings/products/AppUpdates"
import { Attachments } from "@/features/settings/products/Attachments"
import { ApiSettings, ChannelKeys, General, RemoveChannel } from "@/features/settings/products/ChannelBasics"
import { channelFix, channelState } from "@/features/settings/products/channelState"
import { ChannelStateBadge, ChannelSummary, SendingFailure } from "@/features/settings/products/ChannelText"
import { ChatFacts } from "@/features/settings/products/ChatFacts"
import { AppSettings, ChatSettings } from "@/features/settings/products/ChatSettings"
import { Deliverability } from "@/features/settings/products/Deliverability"
import { Dkim } from "@/features/settings/products/Dkim"
import { AutoReply, BroadcastSending, Forwarding, Receiving, Replies } from "@/features/settings/products/EmailSettings"
import { FirstMessage, Install } from "@/features/settings/products/Install"
import { ProactiveMessages } from "@/features/settings/products/ProactiveMessages"
import { Push } from "@/features/settings/products/Push"
import { SeenOrigins } from "@/features/settings/products/SeenOrigins"
import { Ses } from "@/features/settings/products/Ses"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { useQueryString } from "@/hooks/use-query"
import type { Channel } from "@/lib/api"
import { useSession } from "@/lib/session"
import { useAllInboxes, useChannel } from "@/lib/workspace"

function StateNote({ ch }: { ch: Channel }) {
  const state = channelState(ch)
  const fix = channelFix(ch)
  if (state === "ok" || !fix) return null
  return (
    <AttentionCard
      tone={state === "taken" || state === "paused" || state === "error" ? "bad" : "warn"}
      title={
        state === "receive" ? (
          <Trans>This channel only receives mail</Trans>
        ) : state === "unproven" ? (
          <Trans>This address does not receive mail yet</Trans>
        ) : state === "taken" ? (
          <Trans>Another workspace proved this address later</Trans>
        ) : state === "identity_missing" ? (
          <Trans>Amazon SES cannot verify the sending domain yet</Trans>
        ) : state === "paused" ? (
          <Trans>Amazon SES paused sending</Trans>
        ) : (
          <Trans>Amazon SES refused to send for this channel</Trans>
        )
      }
      text={
        state === "receive" ? (
          <Trans>Add an SMTP account under Replies so you can answer from Yuva.</Trans>
        ) : state === "identity_missing" ? (
          <Trans>Publish the DNS records, then check again.</Trans>
        ) : state === "paused" ? (
          <Trans>Replies and broadcasts are refused until the operator reinstates it.</Trans>
        ) : state === "error" ? (
          <Trans>The deliverability section below gives the reason.</Trans>
        ) : undefined
      }
      action={
        <LinkButton
          variant="outline"
          size="sm"
          className="max-sm:h-10"
          to={`#${state === "receive" ? "replies" : state === "unproven" || state === "taken" ? "verification" : "deliverability"}`}
        >
          <Trans>Show me</Trans>
        </LinkButton>
      }
    />
  )
}

function KindIcon({ ch }: { ch: Channel }) {
  const Icon = ch.email ? MailIcon : ch.chat ? MessageSquareIcon : ch.app ? SmartphoneIcon : CodeIcon
  return (
    <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-[10px] border bg-primary/10">
      <Icon className="size-4 text-primary" />
    </span>
  )
}

function Body({ ch }: { ch: Channel }) {
  const { canManage } = useSession()
  if (!canManage)
    return (
      <>
        <ChatFacts channel={ch} />
        <SeenOrigins channel={ch} />
        <ProactiveMessages channel={ch} />
      </>
    )
  return (
    <>
      <SendingFailure
        ch={ch}
        action={
          <LinkButton variant="outline" size="sm" className="max-sm:h-10" to="#replies">
            <Trans>Show me</Trans>
          </LinkButton>
        }
      />
      <StateNote ch={ch} />
      <General channel={ch} />
      {ch.email && (
        <>
          <FirstMessage channel={ch} />
          <Receiving channel={ch} />
          <AddressProof channel={ch} />
          <Forwarding channel={ch} />
          <Replies channel={ch} />
          <AutoReply channel={ch} />
          <Ses channel={ch} />
          <Deliverability channel={ch} />
          <Dkim channel={ch} />
          <BroadcastSending channel={ch} />
        </>
      )}
      {ch.chat && (
        <>
          <ChatSettings channel={ch} />
          <ProactiveMessages channel={ch} />
          <Install channel={ch} />
        </>
      )}
      {ch.app && (
        <>
          <AppSettings channel={ch} />
          <Push channel={ch} />
          <AppUpdates channel={ch} />
          <Install channel={ch} />
        </>
      )}
      {ch.kind === "api" && (
        <>
          <ApiSettings channel={ch} />
          <ChannelKeys channel={ch} />
        </>
      )}
      <Attachments channel={ch} />
      <RemoveChannel channel={ch} />
    </>
  )
}

export function ChannelPage() {
  const { t } = useLingui()
  const { inboxId, channelId } = useRoute("settings-inboxes-inboxId-channels-channelId").params
  const { hash } = useRoute()
  const search = useQueryString()
  const { canManage } = useSession()
  const channel = useChannel(channelId)
  const inboxName = useAllInboxes().data?.find((x) => x.id === inboxId)?.name
  const ch = channel.data
  const loaded = !!ch
  const anchor = hash.slice(1) || new URLSearchParams(search).get("tab") || ""
  useEffect(() => {
    if (loaded && anchor) document.getElementById(anchor)?.scrollIntoView()
  }, [loaded, anchor])
  if (ch && (ch.inbox_id !== inboxId || !(canManage || ch.chat)))
    return <Navigate to={`/settings/inboxes/${inboxId}`} replace />
  return (
    <SettingsPage
      part="products"
      back={{ label: inboxName ?? t`Product`, to: `/settings/inboxes/${inboxId}?tab=channels` }}
      title={ch?.name ?? t`Channel`}
      meta={ch && <ChannelStateBadge ch={ch} />}
      icon={ch && <KindIcon ch={ch} />}
      intro={ch && <ChannelSummary ch={ch} />}
    >
      <Loaded query={channel}>
        {(data) => (
          <CardStack key={data.id}>
            <Body ch={data} />
          </CardStack>
        )}
      </Loaded>
    </SettingsPage>
  )
}
