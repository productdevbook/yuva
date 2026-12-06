import { plural } from "@lingui/core/macro"
import { Trans, useLingui } from "@lingui/react/macro"
import { LanguagesIcon } from "lucide-react"

import { Choices } from "@/components/Choices"
import { IconButton } from "@/components/IconButton"
import { useDesigner } from "@/features/designs/designer/context"
import { missing, versions } from "@/features/designs/versions"
import { useLanguageName } from "@/lib/format"

export function LanguageBar({ onEdit }: { onEdit?: () => void }) {
  const { t } = useLingui()
  const { original, locale, setLocale } = useDesigner()
  const name = useLanguageName()
  const tags = versions(original)
  if (tags.length === 0) return null
  const base = tags[0]
  const count = (tag: string) => (tag === base ? 0 : missing(original, tag).length)
  return (
    <div className="flex shrink-0 items-center gap-2 border-b px-3 py-2">
      <Choices
        size="sm"
        label={t`Languages`}
        value={locale ?? base}
        options={tags.map((tag) => {
          const gaps = count(tag)
          return [
            tag,
            <span key={tag} className="flex items-center gap-1.5">
              {name(tag)}
              {tag === base && (
                <span className="text-muted-foreground">
                  <Trans>Base</Trans>
                </span>
              )}
              {gaps > 0 && (
                <span
                  className="text-warn tabular-nums"
                  title={plural(gaps, { one: "# text not translated", other: "# texts not translated" })}
                >
                  {gaps}
                </span>
              )}
            </span>,
          ] as const
        })}
        onChange={(tag) => setLocale(tag === base ? null : tag)}
      />
      {onEdit && (
        <IconButton label={t`Language settings`} onClick={onEdit}>
          <LanguagesIcon />
        </IconButton>
      )}
    </div>
  )
}
