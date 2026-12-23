import { Trans } from "@lingui/react/macro"

import { useTextState } from "@/features/public/writing/states"
import type { Written } from "@/features/public/writing/useWriting"
import { useLanguageName } from "@/lib/format"
import { cn } from "@/lib/utils"

export function Languages<T extends Written & { updated_at?: string }>({
  page,
  texts,
  locale,
  onLocale,
}: {
  page: { locales: string[]; default_locale: string }
  texts: T[]
  locale: string
  onLocale: (locale: string) => void
}) {
  const language = useLanguageName()
  const state = useTextState()
  const all = [...new Set([page.default_locale, ...page.locales, ...texts.map((x) => x.locale)])]
  return (
    <div className="y-sec">
      <h3>
        <Trans>Languages</Trans>
      </h3>
      <dl className="y-fa">
        {all.map((l) => {
          const text = texts.find((x) => x.locale === l)
          const here = l === locale
          return (
            <div key={l} className="contents">
              <dt>
                <button
                  type="button"
                  aria-current={here ? "true" : undefined}
                  onClick={() => onLocale(l)}
                  className={cn("text-start hover:underline", here && "y-b6 text-(--m)")}
                >
                  {language(l)}
                </button>
              </dt>
              <dd className={cn(text?.outdated && "y-tn-wa")}>
                {text ? (
                  state(text)
                ) : (
                  <button type="button" className="y-lk" onClick={() => onLocale(l)}>
                    <Trans>Add a translation</Trans>
                  </button>
                )}
              </dd>
            </div>
          )
        })}
      </dl>
    </div>
  )
}
