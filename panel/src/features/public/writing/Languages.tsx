import { Trans } from "@lingui/react/macro"

import { Side } from "@/components/Side"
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
    <Side title={<Trans>Languages</Trans>}>
      <ul className="-mx-2 flex flex-col">
        {all.map((l) => {
          const text = texts.find((x) => x.locale === l)
          return (
            <li key={l}>
              <button
                type="button"
                aria-current={l === locale ? "true" : undefined}
                onClick={() => onLocale(l)}
                className={cn(
                  "flex min-h-9 w-full items-center gap-2 rounded-md px-2 py-1 text-start outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
                  l === locale && "bg-muted"
                )}
              >
                <span className="w-6 shrink-0 rounded border text-center text-[11px] font-medium uppercase">
                  {l.split("-")[0]}
                </span>
                <span className="min-w-0 flex-1 truncate">
                  {language(l)}
                  {l === page.default_locale && (
                    <span className="text-muted-foreground">
                      , <Trans>main</Trans>
                    </span>
                  )}
                </span>
                <span
                  className={cn(
                    "shrink-0 text-xs text-muted-foreground",
                    text?.outdated && "text-warn",
                    !text && "italic"
                  )}
                >
                  {state(text)}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </Side>
  )
}
