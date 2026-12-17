import { Trans, useLingui } from "@lingui/react/macro"
import { CheckIcon, MonitorIcon } from "lucide-react"
import { useState } from "react"
import { Navigate, useRoute } from "@hamur/adapter-react"

import { LinkButton } from "@/components/LinkButton"
import { ListError } from "@/components/ListError"
import { RowSkeletons } from "@/components/RowSkeletons"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { useConversations } from "@/features/inbox/queries"
import { LiveChat } from "@/features/settings/products/LiveChat"
import { InstallCode } from "@/features/setup/InstallCode"
import { KindIcon, useKindText } from "@/features/setup/kinds"
import { ProductRow } from "@/features/setup/ProductRow"
import { DoneRow, NextSteps, SetupFrame, StepBox } from "@/features/setup/SetupFrame"
import { siteHost } from "@/features/setup/SetupPreview"
import { SiteCheck } from "@/features/setup/SiteCheck"
import { SitePreview } from "@/features/setup/SitePreview"
import { useQueryParams } from "@/hooks/use-query"
import type { Channel, Inbox } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { productColor } from "@/lib/products"
import { useChannel, useInboxes } from "@/lib/workspace"

function Verify({ channel, onTry }: { channel: Channel; onTry?: () => void }) {
  const list = useConversations({ inbox_id: channel.inbox_id, channel_kind: [channel.kind] })
  const first = list.data?.pages.flatMap((p) => p.items).find((c) => c.channel_id === channel.id)
  return (
    <StepBox
      title={<Trans>Check the installation</Trans>}
      text={<Trans>Leave this page open; the steps tick themselves.</Trans>}
    >
      {channel.chat && <SiteCheck channel={channel} />}
      <div className="flex items-center gap-3 rounded-lg border p-3">
        {first ? (
          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-good/10 text-good">
            <CheckIcon className="size-4" />
          </span>
        ) : (
          <Spinner className="size-6 shrink-0 text-muted-foreground" />
        )}
        <div className="flex min-w-0 flex-1 flex-col text-sm" role="status">
          <span className="font-medium">
            <Trans>The first message arrives</Trans>
          </span>
          <span className="text-muted-foreground">
            {first ? (
              <Trans>The first message arrived. This channel works.</Trans>
            ) : (
              <Trans>Waiting for the first message. It shows up here as soon as it reaches Yuva.</Trans>
            )}
          </span>
        </div>
        {first ? (
          <LinkButton variant="outline" size="sm" to={`/inbox/${first.id}`}>
            <Trans>Open the conversation</Trans>
          </LinkButton>
        ) : (
          onTry && (
            <Button variant="outline" size="sm" onClick={onTry}>
              <Trans>Try the chat here</Trans>
            </Button>
          )
        )}
      </div>
    </StepBox>
  )
}

function Preview({ inbox, channel, trying }: { inbox: Inbox; channel: Channel; trying: boolean }) {
  const color = productColor(inbox)
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-4">
      <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <MonitorIcon className="size-4 shrink-0" />
        <Trans>Try the chat here: a message sent from here counts as the first message</Trans>
      </p>
      <SitePreview
        name={inbox.name}
        color={color}
        host={siteHost(channel.chat?.allowed_origins, window.location.host)}
        live={inbox.mode === "live"}
      >
        {trying && (
          <div className="absolute inset-x-4 bottom-4 flex justify-end">
            <LiveChat publicKey={channel.chat!.public_key} />
          </div>
        )}
      </SitePreview>
      <p className="text-sm text-muted-foreground">
        <Trans>
          This preview is connected to the real channel. A message you send lands in {inbox.name}'s inbox as a visitor
          message and completes the check.
        </Trans>
      </p>
    </div>
  )
}

function Install({ inbox, channel }: { inbox: Inbox; channel: Channel }) {
  const { t } = useLingui()
  const text = useKindText()
  const enums = useEnumText()
  const docs = useQueryParams().has("docs")
  const [trying, setTrying] = useState(false)
  const settings = `/settings/inboxes/${inbox.id}/channels/${channel.id}`
  const kind = channel.app ? "app" : docs ? "docs" : "chat"
  const facts = channel.chat
    ? [
        channel.chat.allowed_origins.map((o) => siteHost([o], o)).join(", "),
        enums.mode[inbox.mode].toLocaleLowerCase(),
        ...(channel.chat.allow_anonymous ? [t`open to anonymous visitors`] : []),
      ].join(" · ")
    : (channel.app?.platforms ?? []).join(", ")
  return (
    <SetupFrame
      step="install"
      later
      exit={settings}
      title={
        channel.app ? (
          <Trans>Add Yuva to your app</Trans>
        ) : docs ? (
          <Trans>Add Yuva to your documentation</Trans>
        ) : (
          <Trans>Add the live chat to your site</Trans>
        )
      }
      text={
        <Trans>
          Add the code to every page that should show it. If you do not run the site yourself, send the code to your
          developer.
        </Trans>
      }
      preview={channel.chat && !docs ? <Preview inbox={inbox} channel={channel} trying={trying} /> : undefined}
    >
      <div className="divide-y overflow-hidden rounded-xl border bg-card">
        <ProductRow name={inbox.name} color={productColor(inbox)} purpose={inbox.purpose} mode={inbox.mode} />
        <DoneRow
          icon={
            <span className="grid size-7 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground [&_svg]:size-4">
              <KindIcon kind={kind} />
            </span>
          }
          title={text[kind][0]}
          text={facts}
          action={
            <LinkButton variant="ghost" size="sm" to={settings}>
              <Trans>Settings</Trans>
            </LinkButton>
          }
        />
      </div>
      <InstallCode channel={channel} docs={docs} />
      <Verify channel={channel} onTry={channel.chat && !docs ? () => setTrying(true) : undefined} />
      <StepBox
        foot={
          <>
            <span className="me-auto">
              <Trans>If you add the code later, this step also stays in the channel settings.</Trans>
            </span>
            <LinkButton to={`/setup/${inbox.id}/${channel.id}/team`}>
              <Trans>Go to the team step</Trans>
            </LinkButton>
          </>
        }
      />
      <NextSteps from="install" />
    </SetupFrame>
  )
}

export function InstallStep() {
  const { inboxId, channelId } = useRoute("setup-inboxId-channelId").params
  const channel = useChannel(channelId)
  const inboxes = useInboxes()
  const inbox = inboxes.data?.find((i) => i.id === inboxId)
  const docs = useQueryParams().has("docs") ? "&docs=1" : ""
  if (channel.error) return <ListError error={channel.error} onRetry={() => void channel.refetch()} />
  if (!channel.data || inboxes.isPending) return <RowSkeletons count={4} />
  if (!inbox || (!channel.data.chat && !channel.data.app))
    return <Navigate to={`/settings/inboxes/${inboxId}/channels/${channelId}?tab=install${docs}`} replace />
  return <Install inbox={inbox} channel={channel.data} />
}
