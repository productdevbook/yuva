import { clsx } from "clsx"
import { msg } from "@lingui/core/macro"
import { i18nFor } from "#app/i18n"
import { bcp47, languageName, locales, type Locale } from "#app/lib/routes"
import { useHead } from "@hamur/adapter-react"
import script from "./LangMenu.script.ts?script"

interface Props {
  locale: Locale
  paths: Record<Locale, string>
  up?: boolean
  className?: string
}

export default function LangMenu({ locale, paths, up = false, className }: Props) {
  const label = i18nFor(locale)._(msg`Language`)
  useHead({ script: [script] })
  return (
    <details className={clsx("group relative", className)} data-lang="">
      <summary
        className="flex cursor-pointer list-none items-center gap-1.5 rounded-md py-1.5 text-sm text-ink-soft transition-colors hover:text-ink [&::-webkit-details-marker]:hidden"
        aria-label={label}
      >
        <svg
          className="size-4"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.3"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <circle cx="8" cy="8" r="6"></circle>
          <path d="M2 8h12M8 2c1.7 1.6 2.5 3.6 2.5 6S9.7 12.4 8 14C6.3 12.4 5.5 10.4 5.5 8S6.3 3.6 8 2Z"></path>
        </svg>
        {languageName(locale)}
        <svg
          className="size-3 transition-transform group-open:rotate-180"
          viewBox="0 0 12 12"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="m3 4.5 3 3 3-3"></path>
        </svg>
      </summary>
      <ul
        className={clsx(
          "absolute end-0 z-[60] max-h-[70svh] min-w-40 overflow-y-auto rounded-xl border border-rule bg-sheet p-1.5 shadow-[0_16px_40px_-12px_rgb(15_23_42/0.28)]",
          up ? "bottom-full mb-2" : "top-full mt-2"
        )}
      >
        {locales.map((l) => (
          <li key={l}>
            <a
              className="flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm hover:bg-paper-deep aria-[current=true]:font-semibold"
              href={paths[l]}
              hrefLang={l}
              lang={bcp47[l]}
              aria-current={l === locale ? "true" : undefined}
            >
              {languageName(l)}
              {l === locale && <span className="text-brand">✓</span>}
            </a>
          </li>
        ))}
      </ul>
    </details>
  )
}
