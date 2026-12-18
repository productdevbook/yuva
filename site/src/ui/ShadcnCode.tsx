import { clsx } from "clsx"
import { docsCopy } from "#app/copy/docs"
import { i18nFor } from "#app/i18n"
import { highlight } from "#app/lib/markdown"
import type { Locale } from "#app/lib/routes"

interface Props {
  locale: Locale
  code: string
  lang?: string
  name?: string
  plain?: boolean
}

export default function ShadcnCode({ locale, code, lang = "tsx", name, plain = false }: Props) {
  const d = docsCopy(i18nFor(locale))
  return (
    <div data-code="" className={clsx("overflow-hidden bg-paper-deep", plain ? "" : "rounded-xl border border-rule")}>
      <div className="flex items-center justify-between border-b border-rule px-4 py-2 text-xs text-ink-faint">
        <span>{name ?? lang}</span>
        <button
          type="button"
          data-copy-code=""
          className="rounded-md px-2 py-1 font-medium text-ink-soft hover:bg-rule hover:text-ink"
        >
          {d.copy}
        </button>
      </div>
      <div className="contents" dangerouslySetInnerHTML={{ __html: highlight(code, lang) }} />
    </div>
  )
}
