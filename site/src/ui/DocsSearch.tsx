import { clsx } from "clsx"
import { docsCopy } from "#app/copy/docs"
import { i18nFor } from "#app/i18n"
import { docsRoot, type Locale } from "#app/lib/routes"
import { useHead } from "@hamur/adapter-react"
import script from "./DocsSearch.script.ts?script"

interface Props {
  locale: Locale
  compact?: boolean
}

export default function DocsSearch({ locale, compact = false }: Props) {
  const t = docsCopy(i18nFor(locale))
  useHead({ script: [script] })
  return (
    <button
      type="button"
      className={clsx(
        "flex cursor-pointer items-center gap-2 rounded-md text-sm text-ink-soft transition-colors hover:text-ink",
        compact ? "size-9 justify-center" : "h-9 w-full border border-rule bg-paper-deep px-3.5 hover:bg-raise"
      )}
      data-search-open=""
      data-base={docsRoot(locale)}
      data-label={t.searchTheDocs}
      data-empty={t.noResults}
      data-hint={t.searchHint}
      aria-label={t.searchTheDocs}
    >
      <svg
        className="size-4 shrink-0"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <circle cx="7" cy="7" r="4.5"></circle>
        <path d="m10.5 10.5 3 3"></path>
      </svg>
      {!compact && (
        <>
          <span className="flex-1 text-start">{t.searchDocs}</span>
          <kbd className="rounded border border-rule-strong bg-paper px-[5px] font-mono text-[11px]">⌘K</kbd>
        </>
      )}
    </button>
  )
}
