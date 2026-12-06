import { Trans, useLingui } from "@lingui/react/macro"
import { useEffect } from "react"
import { Navigate, useLocation, useNavigate, useParams } from "react-router"

import { LinkButton } from "@/components/LinkButton"
import { Loaded } from "@/features/settings/Loaded"
import { Note } from "@/features/settings/Note"
import { AddressProof } from "@/features/settings/products/AddressProof"
import { Attachments } from "@/features/settings/products/Attachments"
import { ApiSettings, ChannelKeys, General, RemoveChannel } from "@/features/settings/products/ChannelBasics"
import {
  channelFix,
  channelState,
  channelTabLink,
  channelTabs,
  type ChannelTab,
} from "@/features/settings/products/channelState"
import { ChannelStateBadge } from "@/features/settings/products/ChannelText"
import { AppSettings, ChatSettings } from "@/features/settings/products/ChatSettings"
import { Deliverability } from "@/features/settings/products/Deliverability"
import { Dkim } from "@/features/settings/products/Dkim"
import { AutoReply, BroadcastSending, Receiving, Replies } from "@/features/settings/products/EmailSettings"
import { FirstMessage, Install } from "@/features/settings/products/Install"
import { PageTabs } from "@/features/settings/products/PageTabs"
import { Push } from "@/features/settings/products/Push"
import { Ses } from "@/features/settings/products/Ses"
import { SettingsPage } from "@/features/settings/SettingsPage"
import type { Channel } from "@/lib/api"
import { useSession } from "@/lib/session"
import { useAllInboxes, useChannel } from "@/lib/workspace"

const HASH_TAB: Record<string, ChannelTab> = {
  ses: "deliverability",
  broadcasts: "deliverability",
  deliverability: "deliverability",
  dkim: "deliverability",
  install: "install",
}

function StateNote({ ch, tab }: { ch: Channel; tab: ChannelTab }) {
  const state = channelState(ch)
  const fix = channelFix(ch)
  if (state === "ok" || !fix) return null
  return (
    <Note danger={state === "taken" || state === "paused" || state === "error"}>
      {state === "receive" ? (
        <Trans>This channel only receives mail. Add an SMTP account under Replies so you can answer from Yuva.</Trans>
      ) : state === "unproven" ? (
        <Trans>This address does not receive mail yet</Trans>
      ) : state === "taken" ? (
        <Trans>Another workspace proved this address later</Trans>
      ) : state === "identity_missing" ? (
        <Trans>Amazon SES cannot verify the sending domain yet. Publish the DNS records, then check again.</Trans>
      ) : state === "paused" ? (
        <Trans>Amazon SES paused sending. Replies and broadcasts are refused until the operator reinstates it.</Trans>
      ) : (
        <Trans>Amazon SES refused to send for this channel. Check the deliverability tab for the reason.</Trans>
      )}
      {fix !== tab && (
        <LinkButton variant="outline" size="sm" className="no-underline!" to={channelTabLink(ch, fix)}>
          {fix === "deliverability" ? <Trans>Deliverability</Trans> : <Trans>Settings</Trans>}
        </LinkButton>
      )}
    </Note>
  )
}

function Body({ ch, tab }: { ch: Channel; tab: ChannelTab }) {
  if (tab === "install") return <Install channel={ch} />
  if (tab === "keys") return <ChannelKeys channel={ch} />
  if (tab === "deliverability")
    return (
      <>
        <Ses channel={ch} />
        <Deliverability channel={ch} />
        <Dkim channel={ch} />
        <BroadcastSending channel={ch} />
      </>
    )
  return (
    <>
      <General channel={ch} />
      {ch.email && (
        <>
          <FirstMessage channel={ch} />
          <AddressProof channel={ch} />
          <Receiving channel={ch} />
          <Replies channel={ch} />
          <AutoReply channel={ch} />
        </>
      )}
      {ch.chat && <ChatSettings channel={ch} />}
      {ch.app && (
        <>
          <AppSettings channel={ch} />
          <Push channel={ch} />
        </>
      )}
      {ch.kind === "api" && <ApiSettings channel={ch} />}
      <Attachments channel={ch} />
      <RemoveChannel channel={ch} />
    </>
  )
}

export function ChannelPage() {
  const { t } = useLingui()
  const navigate = useNavigate()
  const { inboxId = "", channelId = "" } = useParams()
  const { search, hash } = useLocation()
  const { canManage } = useSession()
  const channel = useChannel(channelId)
  const inboxName = useAllInboxes().data?.find((x) => x.id === inboxId)?.name
  const ch = channel.data
  const loaded = !!ch
  useEffect(() => {
    if (loaded && hash) document.getElementById(hash.slice(1))?.scrollIntoView()
  }, [loaded, hash])
  if (!canManage || (ch && ch.inbox_id !== inboxId)) return <Navigate to={`/settings/inboxes/${inboxId}`} replace />
  const tabs = ch ? channelTabs(ch) : []
  const asked = new URLSearchParams(search).get("tab") ?? HASH_TAB[hash.slice(1)]
  const tab = tabs.find((x) => x === asked) ?? "settings"
  const label: Record<ChannelTab, string> = {
    settings: t`Settings`,
    deliverability: t`Deliverability`,
    install: t`Install`,
    keys: t`Keys`,
  }
  return (
    <SettingsPage
      part="products"
      back={{ label: inboxName ?? t`Product`, to: `/settings/inboxes/${inboxId}` }}
      title={ch?.name ?? t`Channel`}
      meta={ch && <ChannelStateBadge ch={ch} />}
      nav={
        ch && (
          <PageTabs
            label={t`Channel`}
            value={tab}
            tabs={tabs.map((x) => [x, label[x]] as const)}
            onChange={(x) => void navigate(channelTabLink(ch, x))}
          />
        )
      }
    >
      <Loaded query={channel}>
        {(data) => (
          <>
            <StateNote ch={data} tab={tab} />
            <div key={`${data.id}:${tab}`} className="flex flex-col gap-8">
              <Body ch={data} tab={tab} />
            </div>
          </>
        )}
      </Loaded>
    </SettingsPage>
  )
}
