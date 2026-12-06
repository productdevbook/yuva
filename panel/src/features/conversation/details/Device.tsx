import { Trans, useLingui } from "@lingui/react/macro"
import { CopyIcon } from "lucide-react"

import { Facts } from "@/components/Facts"
import { Button } from "@/components/ui/button"
import { useCurrent } from "@/features/conversation/current"
import { Section } from "@/features/conversation/details/Section"
import { formatBytes, useLanguageName } from "@/lib/format"
import { toast } from "@/lib/toast"

const PLATFORMS: Record<string, string> = { ios: "iOS", android: "Android", web: "Web" }

const join = (parts: (string | undefined)[]) => parts.filter(Boolean).join(" ")

export function Device() {
  const { t, i18n } = useLingui()
  const language = useLanguageName()
  const { c, contact } = useCurrent()
  const info = c.client_info ?? contact?.client_info
  if (!info) return null
  const platform = info.platform ? PLATFORMS[info.platform] : undefined
  const all: [string, string | undefined][] = [
    [t`App`, join([info.app_version, info.build && `(${info.build})`])],
    [t`System`, join([info.os ?? platform, info.os_version])],
    [t`Device`, join([info.device_manufacturer, info.device_model])],
    [t`SDK`, join([info.sdk_name, info.sdk_version])],
    [t`App language`, info.app_locale && language(info.app_locale)],
    [t`Device language`, info.device_locale && language(info.device_locale)],
    [t`Time zone`, info.timezone],
    [t`Screen`, info.screen],
    [
      t`Free storage`,
      info.free_storage_mb === undefined ? undefined : formatBytes(info.free_storage_mb * 1024 * 1024, i18n.locale),
    ],
  ]
  const rows = all.filter((r): r is [string, string] => !!r[1])
  if (rows.length === 0) return null
  const copy = () =>
    void navigator.clipboard.writeText(rows.map(([k, v]) => `${k}: ${v}`).join("\n")).then(
      () => toast(t`Copied`),
      () => toast(t`Could not copy`)
    )
  return (
    <Section title={<Trans>Device</Trans>}>
      <Facts end rows={rows} />
      <Button variant="outline" size="xs" className="self-start" onClick={copy} aria-label={t`Copy device details`}>
        <CopyIcon data-icon="inline-start" />
        <Trans>Copy</Trans>
      </Button>
    </Section>
  )
}
