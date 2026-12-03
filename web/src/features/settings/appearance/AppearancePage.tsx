import { Trans, useLingui } from "@lingui/react/macro"

import { SettingsGroup, SettingsRow } from "@/components/common/SettingsGroup"
import { ChoiceSelect, Rows, Section } from "@/components/common/FormParts"
import { SettingsHeader } from "@/components/common/SettingsShell"
import { setEmailView, useEmailView, type EmailView } from "@/lib/emailView"
import { setTheme, useTheme, type Theme } from "@/lib/theme"

export function AppearancePage() {
  const { t } = useLingui()
  const theme = useTheme()
  const emailView = useEmailView()
  return (
    <>
      <SettingsHeader title={<Trans>Appearance</Trans>} />
      <Section description={<Trans>These choices are kept on this device only.</Trans>}>
        <SettingsGroup flush>
          <Rows>
            <SettingsRow
              title={<Trans>Theme</Trans>}
              description={<Trans>System follows your device</Trans>}
              htmlFor="theme"
            >
              <ChoiceSelect<Theme>
                id="theme"
                label={t`Theme`}
                value={theme}
                onChange={setTheme}
                options={[
                  ["system", t`System`],
                  ["light", t`Light`],
                  ["dark", t`Dark`],
                ]}
              />
            </SettingsRow>
            <SettingsRow
              title={<Trans>E-mail view</Trans>}
              description={<Trans>How HTML e-mails open. You can still switch each message.</Trans>}
              htmlFor="email-view"
            >
              <ChoiceSelect<EmailView>
                id="email-view"
                label={t`E-mail view`}
                value={emailView}
                onChange={setEmailView}
                options={[
                  ["original", t`Original`],
                  ["reading", t`Reading`],
                ]}
              />
            </SettingsRow>
          </Rows>
        </SettingsGroup>
      </Section>
    </>
  )
}
