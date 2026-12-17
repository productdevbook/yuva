import { Island } from "@hamur/adapter-react"
import type { ComponentType } from "react"
import { shadcnCopy } from "#app/copy/shadcn"
import { i18nFor } from "#app/i18n"
import type { Locale } from "#app/lib/routes"
import ShadcnCode from "#app/ui/ShadcnCode"
import ShadcnTabs from "#app/ui/ShadcnTabs"

const previews = import.meta.glob<ComponentType>("../islands/*.tsx", { eager: true, import: "default" })

interface Props {
  locale: Locale
  name: string
  example: string
}

export default function ShadcnPreview({ locale, name, example }: Props) {
  const t = shadcnCopy(i18nFor(locale))
  const file = `../islands/${name}.tsx`
  const preview = (
    <div className="mt-3">
      <div
        className="shadcn-theme flex min-h-80 items-center justify-center overflow-x-auto bg-background p-4 text-foreground sm:p-8"
        style={{
          backgroundImage: "radial-gradient(var(--border) 1px, transparent 1px)",
          backgroundSize: "16px 16px",
        }}
      >
        {file in previews && <Island component={previews[file]!} on="visible" />}
      </div>
      <p className="mt-2 text-xs text-ink-faint">{t.previewNote}</p>
    </div>
  )
  const code = (
    <div className="mt-3">
      <ShadcnCode locale={locale} code={example} plain />
    </div>
  )
  return (
    <ShadcnTabs
      label={t.preview}
      tabs={[
        { id: "preview", label: t.preview, panel: preview },
        { id: "code", label: t.code, panel: code },
      ]}
    />
  )
}
