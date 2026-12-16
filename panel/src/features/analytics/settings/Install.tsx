import { Trans, useLingui } from "@lingui/react/macro"

import { CopyText } from "@/components/CopyText"
import { ErrorAlert } from "@/components/ErrorAlert"
import { PickSelect } from "@/components/PickSelect"
import { SettingsPart } from "@/components/SettingsPart"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { FirstEvent } from "@/features/analytics/FirstEvent"
import { useRotateKey } from "@/features/analytics/queries"
import { SnippetHint } from "@/features/analytics/settings/SnippetHint"
import { examplePage, snippet, tabsFor, type SnippetTab } from "@/features/analytics/settings/snippets"
import { useAddress } from "@/hooks/use-address"
import { useNow } from "@/hooks/use-now"
import { useVersion, type AnalyticsProperty } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { formatDateTime } from "@/lib/format"
import { useSession } from "@/lib/session"

function PlatformOff({ tab, p }: { tab: SnippetTab; p: AnalyticsProperty }) {
  const { canManage } = useSession()
  const platform = tab === "swift" ? "ios" : tab === "kotlin" ? "android" : null
  if (!platform || p.platforms.includes(platform)) return null
  const name = platform === "ios" ? "iOS" : "Android"
  return (
    <Alert>
      <AlertDescription>
        {canManage ? (
          <Trans>
            Turn on {name} under Platforms in the general settings first. Until then the server refuses the app’s
            events.
          </Trans>
        ) : (
          <Trans>
            {name} is not one of this property’s platforms, so the server refuses the app’s events. An owner or admin
            can turn it on.
          </Trans>
        )}
      </AlertDescription>
    </Alert>
  )
}

function Snippets({ p }: { p: AnalyticsProperty }) {
  const { t } = useLingui()
  const { params, set } = useAddress()
  const versionData = useVersion().data
  const version = versionData?.version
  const tabs = tabsFor(p)
  const tab = tabs.find((x) => x === params.get("snippet")) ?? tabs[0]
  const names: Record<SnippetTab, string> = {
    html: "HTML",
    react: "React, Next.js",
    nuxt: "Nuxt",
    other: t`Vue, Astro, other`,
    swift: "Swift",
    kotlin: "Kotlin",
    go: "Go",
    curl: "curl",
    events: t`Events`,
    optout: t`Opt-out link`,
    consent: t`Consent mode`,
    domain: t`Own domain`,
  }
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="w-56">
        <PickSelect
          label={t`How to install`}
          value={tab}
          options={tabs.map((v) => [v, names[v]])}
          onChange={(v) => set({ snippet: v })}
        />
      </div>
      <PlatformOff tab={tab} p={p} />
      <div dir="ltr">
        <CopyText
          value={snippet(tab, {
            server: window.location.origin,
            key: p.public_key,
            id: p.id,
            page: examplePage(p),
            release: version && /^\d+\.\d+\.\d+$/.test(version) ? version : null,
            scripts: versionData?.analytics_scripts,
            optOut: t`Do not count my visits`,
            optIn: t`Count my visits again`,
          })}
        />
      </div>
      <p className="text-sm text-muted-foreground">
        <SnippetHint tab={tab} />
      </p>
    </div>
  )
}

export function Install({ p }: { p: AnalyticsProperty }) {
  const { i18n } = useLingui()
  const { canManage } = useSession()
  const rotate = useRotateKey(p.id)
  const [confirm, dialog] = useConfirm()
  const now = useNow(60_000)
  const until = p.previous_key_expires_at
  const at = until ? formatDateTime(until, i18n.locale) : ""
  return (
    <>
      <SettingsPart title={<Trans>Install</Trans>}>
        <Snippets p={p} />
        <FirstEvent propertyId={p.id} />
      </SettingsPart>
      <SettingsPart
        title={<Trans>Key</Trans>}
        text={
          <Trans>
            The key is public, like a chat key: every page carries it, and it only works on the property’s domains.
          </Trans>
        }
      >
        <CopyText value={p.public_key} />
        {until && Date.parse(until) > now && (
          <Alert>
            <AlertDescription>
              <Trans>The previous key keeps working until {at}. Update every page and app before then.</Trans>
            </AlertDescription>
          </Alert>
        )}
        {canManage && (
          <Button
            variant="outline"
            className="self-start"
            disabled={rotate.isPending}
            onClick={() =>
              confirm({
                title: <Trans>Make a new key?</Trans>,
                description: (
                  <Trans>
                    The current key keeps working for 24 hours, so you can update your pages without losing events.
                    Making another key within that time ends the old one at once.
                  </Trans>
                ),
                confirm: <Trans>Make a new key</Trans>,
                run: () => rotate.mutate(),
              })
            }
          >
            <Trans>Make a new key</Trans>
          </Button>
        )}
        <ErrorAlert error={rotate.error} />
      </SettingsPart>
      {dialog}
    </>
  )
}
