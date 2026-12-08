import { Trans, useLingui } from "@lingui/react/macro"

import { PickSelect } from "@/components/PickSelect"
import { Card } from "@/components/SettingsCard"
import { Lead, RadioList, Segments } from "@/components/SettingsBlocks"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { locales, type Locale } from "@/i18n"
import { setEmailView, useEmailView, type EmailView } from "@/lib/emailView"
import { setTheme, useTheme, type Theme } from "@/lib/theme"
import { useChangeLocale } from "@/lib/useChangeLocale"

export function AppearancePage() {
  const { t, i18n } = useLingui()
  const changeLocale = useChangeLocale()
  const theme = useTheme()
  const view = useEmailView()
  return (
    <SettingsPage part="appearance" intro={<Trans>The panel's theme, how e-mails open, and its language.</Trans>}>
      <Lead>
        <Trans>
          Changes apply as you choose them; the theme and the e-mail view stay in <b>this browser</b> only.
        </Trans>
      </Lead>
      <Card title={<Trans>Theme</Trans>} text={<Trans>System follows your device's light or dark setting.</Trans>}>
        <Segments<Theme>
          label={t`Theme`}
          value={theme}
          options={[
            ["system", t`System`],
            ["light", t`Light`],
            ["dark", t`Dark`],
          ]}
          onChange={setTheme}
        />
      </Card>
      <Card
        title={<Trans>E-mail view</Trans>}
        text={<Trans>How HTML e-mails open. You can still switch each message.</Trans>}
      >
        <RadioList<EmailView>
          id="email-view"
          label={t`E-mail view`}
          value={view}
          options={[
            { value: "original", title: t`Original`, hint: t`As it was sent` },
            { value: "reading", title: t`Reading`, hint: t`In the panel's font and colours` },
          ]}
          onChange={setEmailView}
        />
      </Card>
      <Card
        title={<Trans>Panel language</Trans>}
        text={<Trans>Menus, buttons and messages show in this language.</Trans>}
        foot={
          <p>
            <Trans>
              Applies in all your workspaces and on all your devices, and to sign-in and notification e-mails.
            </Trans>
          </p>
        }
      >
        <div className="max-w-[400px]">
          <PickSelect
            label={t`Panel language`}
            value={i18n.locale}
            options={Object.entries(locales) as [Locale, string][]}
            onChange={(v) => changeLocale(v as Locale)}
          />
        </div>
      </Card>
    </SettingsPage>
  )
}
