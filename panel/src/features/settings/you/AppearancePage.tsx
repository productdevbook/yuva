import { Trans, useLingui } from "@lingui/react/macro"

import { PickSelect } from "@/components/PickSelect"
import { SettingCard, SettingRow } from "@/components/SettingRow"
import { Segments } from "@/components/SettingsBlocks"
import { Switch } from "@/components/ui/switch"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { locales, type Locale } from "@/i18n"
import { setDensity, useDensity, type Density } from "@/lib/density"
import { setEmailView, useEmailView, type EmailView } from "@/lib/emailView"
import { setSingleKeys, useSingleKeys } from "@/lib/singleKeys"
import { setTheme, useTheme, type Theme } from "@/lib/theme"
import { useChangeLocale } from "@/lib/useChangeLocale"

export function AppearancePage() {
  const { t, i18n } = useLingui()
  const changeLocale = useChangeLocale()
  const theme = useTheme()
  const view = useEmailView()
  const density = useDensity()
  const single = useSingleKeys()
  return (
    <SettingsPage part="appearance" wide intro={<Trans>How the panel looks for you.</Trans>}>
      <SettingCard label={t`Appearance`}>
        <SettingRow
          name={<Trans>Theme</Trans>}
          value={
            <Segments<Theme>
              label={t`Theme`}
              value={theme}
              options={[
                ["light", t`Light`],
                ["dark", t`Dark`],
                ["system", t`System`],
              ]}
              onChange={setTheme}
            />
          }
          hint={<Trans>System follows your device's setting. Kept in this browser.</Trans>}
        />
        <SettingRow
          name={<Trans>E-mail view</Trans>}
          value={
            <Segments<EmailView>
              label={t`E-mail view`}
              value={view}
              options={[
                ["original", t`Original`],
                ["reading", t`Reading`],
              ]}
              onChange={setEmailView}
            />
          }
          hint={<Trans>How HTML e-mails open. You can still switch each message.</Trans>}
        />
        <SettingRow
          name={<Trans>Panel language</Trans>}
          value={
            <div className="max-w-[400px]">
              <PickSelect
                label={t`Panel language`}
                value={i18n.locale}
                options={Object.entries(locales) as [Locale, string][]}
                onChange={(v) => changeLocale(v as Locale)}
              />
            </div>
          }
          hint={<Trans>Sign-in and notification e-mails come in this language too, in all your workspaces.</Trans>}
        />
        <SettingRow
          name={<Trans>Density</Trans>}
          value={
            <Segments<Density>
              label={t`Density`}
              value={density}
              options={[
                ["comfortable", t`Comfortable`],
                ["compact", t`Compact`],
              ]}
              onChange={setDensity}
            />
          }
          hint={
            density === "compact" ? (
              <Trans>More conversations on one screen. Kept in this browser.</Trans>
            ) : (
              <Trans>Each row shows a preview of the message. Kept in this browser.</Trans>
            )
          }
        />
        <SettingRow
          name={<Trans>Single-key shortcuts</Trans>}
          value={
            <Switch aria-label={t`Single-key shortcuts`} checked={single} onCheckedChange={(on) => setSingleKeys(on)} />
          }
          hint={<Trans>When off, Esc, Enter, the arrow keys and shortcuts with a modifier still work.</Trans>}
        />
      </SettingCard>
    </SettingsPage>
  )
}
