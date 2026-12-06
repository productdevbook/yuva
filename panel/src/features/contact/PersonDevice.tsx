import { Trans, useLingui } from "@lingui/react/macro"
import { CopyIcon } from "lucide-react"

import { Facts } from "@/components/Facts"
import { Button } from "@/components/ui/button"
import { Side } from "@/features/contact/Side"
import type { Contact } from "@/lib/api"
import { formatBytes, useLanguageName } from "@/lib/format"
import { toast } from "@/lib/toast"

const PLATFORMS: Record<string, string> = { ios: "iOS", android: "Android", web: "Web" }

const join = (parts: (string | undefined)[]) => parts.filter(Boolean).join(" ")

export function PersonDevice({ info }: { info: NonNullable<Contact["client_info"]> }) {
  const { t, i18n } = useLingui()
  const language = useLanguageName()
  const all: [string, string | undefined][] = [
    [t`App`, join([info.app_version, info.build && `(${info.build})`])],
    [t`System`, join([info.os ?? PLATFORMS[info.platform ?? ""], info.os_version])],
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
  return (
    <Side title={<Trans>Device</Trans>}>
      <Facts rows={rows} />
      <Button
        variant="outline"
        size="xs"
        className="self-start"
        aria-label={t`Copy device details`}
        onClick={() =>
          void navigator.clipboard.writeText(rows.map(([k, v]) => `${k}: ${v}`).join("\n")).then(
            () => toast(t`Copied`),
            () => toast(t`Could not copy`)
          )
        }
      >
        <CopyIcon data-icon="inline-start" />
        <Trans>Copy</Trans>
      </Button>
    </Side>
  )
}
