import { shadcnCopy } from "#app/copy/shadcn"
import { i18nFor } from "#app/i18n"
import type { Locale } from "#app/lib/routes"
import { installCommands } from "#app/lib/shadcn"
import ShadcnCode from "#app/ui/ShadcnCode"
import ShadcnTabs from "#app/ui/ShadcnTabs"

interface Props {
  locale: Locale
  name: string
}

export default function ShadcnInstall({ locale, name }: Props) {
  const t = shadcnCopy(i18nFor(locale))
  const commands = installCommands(name)
  return (
    <ShadcnTabs
      label={t.packageManager}
      sync
      tabs={commands.map((c) => ({
        id: c.id,
        label: c.id,
        panel: (
          <div className="mt-3">
            <ShadcnCode locale={locale} code={c.command} lang="sh" name="Shell" />
          </div>
        ),
      }))}
    />
  )
}
