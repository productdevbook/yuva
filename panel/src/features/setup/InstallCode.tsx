import { Trans, useLingui } from "@lingui/react/macro"
import { ExternalLinkIcon, KeyRoundIcon, MailIcon, ShieldIcon } from "lucide-react"
import { useState } from "react"

import { Choices } from "@/components/Choices"
import { CopyText } from "@/components/CopyText"
import { chatLines, docsLines, sdkLines, type DocsStack, type SdkPlatform } from "@/features/settings/products/snippets"
import { useVersion, type Channel } from "@/lib/api"

const DOCS = "https://github.com/productdevbook/yuva/blob/main/docs"

function mailto(subject: string, text: string, code: string) {
  return `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(`${text}\n\n${code}\n`)}`
}

function Line({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2.5 border-t px-4 py-3 text-sm text-muted-foreground sm:px-5 [&>svg]:mt-0.5 [&>svg]:size-4 [&>svg]:shrink-0">
      {icon}
      <span className="min-w-0 break-words">{children}</span>
    </p>
  )
}

function Guide({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer noopener"
      className="flex items-center gap-1.5 font-medium text-foreground hover:underline"
    >
      {children}
      <ExternalLinkIcon className="size-3.5" />
    </a>
  )
}

function Box({ children, foot }: { children: React.ReactNode; foot: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-xl border bg-card">
      {children}
      <footer className="flex flex-wrap items-center justify-between gap-3 border-t bg-band px-4 py-3 text-sm text-muted-foreground sm:px-5">
        {foot}
      </footer>
    </section>
  )
}

export function InstallCode({ channel, docs }: { channel: Channel; docs: boolean }) {
  const { t } = useLingui()
  const server = window.location.origin
  const host = window.location.host
  const version = useVersion().data?.version
  const [stack, setStack] = useState<DocsStack>("html")
  const app = channel.app
  const platforms: SdkPlatform[] = app ? [...app.platforms, "js"] : ["js"]
  const [platform, setPlatform] = useState(platforms[0])
  const key = channel.chat?.public_key ?? app?.public_key ?? ""
  const names: Record<SdkPlatform, string> = { ios: "iOS", android: "Android", js: "JavaScript" }
  const guide = `${DOCS}/${app ? "mobile" : docs ? "documentation-pages" : "widget"}.md`
  const code = app
    ? sdkLines(platform, server, key, version)
    : docs
      ? docsLines(stack, server, key)
      : chatLines(server, key)
  return (
    <Box
      foot={
        <>
          {!app && (
            <span>
              <Trans>
                Package for React, Next.js and Nuxt: <code className="text-foreground">npm install useyuva</code>
              </Trans>
            </span>
          )}
          <Guide href={guide}>
            <Trans>Full guide</Trans>
          </Guide>
        </>
      }
    >
      <div className="flex flex-col gap-3 p-4 sm:p-5">
        <h2 className="font-medium">
          <Trans>Code</Trans>
        </h2>
        {app ? (
          <Choices
            label={t`Platform`}
            size="sm"
            value={platform}
            options={platforms.map((p) => [p, names[p]] as const)}
            onChange={setPlatform}
          />
        ) : (
          docs && (
            <Choices
              label={t`Site generator`}
              size="sm"
              value={stack}
              options={[
                ["html", "HTML"],
                ["nuxt", "Nuxt"],
                ["react", t`Fumadocs / React`],
              ]}
              onChange={setStack}
            />
          )
        )}
        <CopyText value={code} />
        <a
          href={mailto(
            t`The code for our Yuva chat`,
            app
              ? t`Please add the Yuva SDK to our app with this code. The guide: ${guide}`
              : t`Please paste this code before the closing body tag of every page that should show our support chat. The guide: ${guide}`,
            code
          )}
          className="flex items-center gap-1.5 self-start text-sm font-medium text-primary hover:underline max-md:min-h-10"
        >
          <MailIcon className="size-4" />
          <Trans>Send the code to your developer</Trans>
        </a>
        <p className="text-sm text-muted-foreground">
          {app ? (
            <Trans>
              Put the SDK's conversations view behind a Help button in your app, then send a message from it.
            </Trans>
          ) : (
            <Trans>Paste it before the closing body tag of every page that should show the chat.</Trans>
          )}
        </p>
      </div>
      {!app && (
        <Line icon={<ShieldIcon />}>
          <Trans>
            If your site has a content security policy (CSP), add <code>https://{host}</code> to script-src and
            connect-src, and <code>wss://{host}</code> to connect-src.
          </Trans>
        </Line>
      )}
      <Line icon={<KeyRoundIcon />}>
        <Trans>
          The channel key <code>{key}</code> is not a secret; it is part of your pages and apps. Rotate it in the
          channel settings to stop old embeds from starting new chats.
        </Trans>
      </Line>
    </Box>
  )
}
