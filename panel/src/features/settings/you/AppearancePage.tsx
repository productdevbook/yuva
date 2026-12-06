import { Trans, useLingui } from "@lingui/react/macro"

import { FieldGroup } from "@/components/ui/field"
import { PickField } from "@/features/settings/inputs"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { locales, type Locale } from "@/i18n"
import { setEmailView, useEmailView, type EmailView } from "@/lib/emailView"
import { setTheme, useTheme, type Theme } from "@/lib/theme"
import { useChangeLocale } from "@/lib/useChangeLocale"

export function AppearancePage() {
  const { t, i18n } = useLingui()
  const changeLocale = useChangeLocale()
  return (
    <SettingsPage part="appearance">
      <FieldGroup>
        <PickField<Theme>
          id="theme"
          label={<Trans>Theme</Trans>}
          hint={<Trans>System follows your device</Trans>}
          value={useTheme()}
          options={[
            ["system", t`System`],
            ["light", t`Light`],
            ["dark", t`Dark`],
          ]}
          onChange={setTheme}
        />
        <PickField<EmailView>
          id="email-view"
          label={<Trans>E-mail view</Trans>}
          hint={<Trans>How HTML e-mails open. You can still switch each message.</Trans>}
          value={useEmailView()}
          options={[
            ["original", t`Original`],
            ["reading", t`Reading`],
          ]}
          onChange={setEmailView}
        />
        <PickField<Locale>
          id="locale"
          label={<Trans>Panel language</Trans>}
          hint={<Trans>Also for sign-in and notification e-mails</Trans>}
          value={i18n.locale as Locale}
          options={Object.entries(locales) as [Locale, string][]}
          onChange={changeLocale}
        />
      </FieldGroup>
    </SettingsPage>
  )
}
