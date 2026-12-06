import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { Choices } from "@/components/Choices"
import { CopyText } from "@/components/CopyText"
import { LinkButton } from "@/components/LinkButton"
import { SettingsPart } from "@/components/SettingsPart"
import { Button } from "@/components/ui/button"
import { useConversations } from "@/features/inbox/queries"
import { Note, OutLink } from "@/features/settings/Note"
import { useChannelAction } from "@/features/settings/products/channelQueries"
import { LiveChat } from "@/features/settings/products/LiveChat"
import { RotatedValue } from "@/features/settings/products/RotatedValue"
import { chatLines, docsLines, sdkLines, type DocsStack, type SdkPlatform } from "@/features/settings/products/snippets"
import { useAddress } from "@/hooks/use-address"
import { api, unwrap, useVersion, type Channel } from "@/lib/api"

const DOCS = "https://github.com/productdevbook/yuva/blob/main/docs"

export function FirstMessage({ channel }: { channel: Channel }) {
  const list = useConversations({ inbox_id: channel.inbox_id, channel_kind: [channel.kind] })
  const first = list.data?.pages.flatMap((p) => p.items).find((c) => c.channel_id === channel.id)
  return (
    <Note title={first ? <Trans>Receiving</Trans> : <Trans>Waiting</Trans>}>
      {first ? (
        <Trans>The first message arrived. This channel works.</Trans>
      ) : (
        <Trans>Waiting for the first message. It shows up here as soon as it reaches Yuva.</Trans>
      )}
      {first && (
        <LinkButton variant="outline" size="sm" className="no-underline!" to={`/inbox/${first.id}`}>
          <Trans>Open the conversation</Trans>
        </LinkButton>
      )}
    </Note>
  )
}

function PublicKey({ channel }: { channel: Channel }) {
  const chat = !!channel.chat
  const rotate = useChannelAction(channel, () =>
    unwrap(api.POST("/v1/channels/{channelId}/public-key", { params: { path: { channelId: channel.id } } }))
  )
  return (
    <RotatedValue
      label={<Trans>Public key</Trans>}
      hint={
        chat ? (
          <Trans>
            Not a secret: it is part of your web pages. Rotate it to stop old embeds from starting new chats.
          </Trans>
        ) : (
          <Trans>
            Not a secret: it ships inside your app. Native apps send no origin, so the key is not tied to one.
          </Trans>
        )
      }
      value={channel.chat?.public_key ?? channel.app?.public_key ?? ""}
      ask={<Trans>Rotate the public key?</Trans>}
      warning={
        chat ? (
          <Trans>
            Pages that embed the old key can no longer start chats until you update the snippet. Visitors already
            chatting keep their session.
          </Trans>
        ) : (
          <Trans>
            App builds with the old key can no longer start sessions until you ship one with the new key. People already
            signed in keep their session.
          </Trans>
        )
      }
      busy={rotate.isPending}
      error={rotate.error}
      onRotate={() => rotate.mutate()}
    />
  )
}

function Docs({ publicKey }: { publicKey: string }) {
  const { t } = useLingui()
  const [stack, setStack] = useState<DocsStack>("html")
  return (
    <>
      <p className="text-sm text-muted-foreground">
        <Trans>
          Readers sign in with their e-mail address on this server to write. Discussions start moderated: a reader's
          first post waits for you in Docs › Waiting for approval, later ones publish at once. Turn them off or open
          them to everyone in the inbox settings, under the site's channel.
        </Trans>
      </p>
      <Choices
        label={t`Site generator`}
        value={stack}
        options={[
          ["html", "HTML"],
          ["nuxt", "Nuxt"],
          ["react", t`Fumadocs / React`],
        ]}
        onChange={setStack}
      />
      <CopyText value={docsLines(stack, window.location.origin, publicKey)} />
      <OutLink href={`${DOCS}/documentation-pages.md`}>
        <Trans>Full guide, with Starlight, VitePress, Docusaurus and the options</Trans>
      </OutLink>
    </>
  )
}

function ChatInstall({ channel }: { channel: Channel }) {
  const { t } = useLingui()
  const { params, set } = useAddress()
  const [trying, setTrying] = useState(false)
  const publicKey = channel.chat!.public_key
  const docs = params.has("docs")
  return (
    <>
      <Choices
        label={t`Install`}
        value={docs ? "docs" : "chat"}
        options={[
          ["chat", t`Website chat`],
          ["docs", t`Documentation site`],
        ]}
        onChange={(v) => set({ docs: v === "docs" ? "1" : "" })}
      />
      {docs ? (
        <Docs publicKey={publicKey} />
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            <Trans>Paste it before the closing body tag of every page that should show the chat.</Trans>
          </p>
          <CopyText value={chatLines(window.location.origin, publicKey)} />
          {trying ? (
            <LiveChat publicKey={publicKey} />
          ) : (
            <Button variant="outline" className="self-start" onClick={() => setTrying(true)}>
              <Trans>Try the chat here</Trans>
            </Button>
          )}
        </>
      )}
    </>
  )
}

function AppInstall({ channel }: { channel: Channel }) {
  const { t } = useLingui()
  const app = channel.app!
  const version = useVersion().data?.version
  const names: Record<SdkPlatform, string> = { ios: "iOS", android: "Android", js: "JavaScript" }
  const platforms: SdkPlatform[] = [...app.platforms, "js"]
  const [platform, setPlatform] = useState(platforms[0])
  return (
    <>
      <Choices
        label={t`Platform`}
        value={platform}
        options={platforms.map((p) => [p, names[p]] as const)}
        onChange={setPlatform}
      />
      <CopyText value={sdkLines(platform, window.location.origin, app.public_key, version)} />
      <p className="text-sm text-muted-foreground">
        <Trans>Put the SDK's conversations view behind a Help button in your app, then send a message from it.</Trans>{" "}
        <Trans>
          For signed-in users, your backend signs an identity token with the inbox's identity secret and the app passes
          it to the SDK.
        </Trans>
      </p>
      <OutLink href={`${DOCS}/mobile.md`}>
        <Trans>Full guide, with the screens and push notifications</Trans>
      </OutLink>
    </>
  )
}

export function Install({ channel }: { channel: Channel }) {
  return (
    <SettingsPart
      title={
        <span id="install">
          <Trans>Install</Trans>
        </span>
      }
    >
      <FirstMessage channel={channel} />
      {channel.chat ? <ChatInstall channel={channel} /> : <AppInstall channel={channel} />}
      <PublicKey channel={channel} />
    </SettingsPart>
  )
}
