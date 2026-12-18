import { clsx } from "clsx"
import { docsCopy } from "#app/copy/docs"
import { i18nFor } from "#app/i18n"
import type { Doc } from "#app/lib/content"
import DocsLayout from "#app/shell/DocsLayout"
import {
  description,
  docRel,
  editHref,
  localeOf,
  minutes,
  proseClass,
  slugOf,
  title,
  translation,
  updated,
} from "#app/lib/docs"
import { bcp47, docsRoot, type Locale } from "#app/lib/routes"
import { renderMarkdownAst } from "hamur/markdown"

interface Props {
  entry: Doc
  locale: Locale
}

export default function DocPageView({ entry, locale }: Props) {
  const t = docsCopy(i18nFor(locale))
  const { headings } = entry
  const html = renderMarkdownAst(entry.body, { html: true })
    .replace(/<h1[^>]*>[\s\S]*?<\/h1>/, "")
    .replaceAll('href="/docs/', `href="${docsRoot(locale)}`)
    .replace(/<h3 id="([^"]+)">(\d+)\.\s*/g, '<h3 id="$1" class="step" data-step="$2">')
  const sections = headings.filter((h) => h.depth === 2).length
  const slug = slugOf(entry)
  const state = translation(entry, locale)
  const note =
    state.status === "missing"
      ? t.notTranslated
      : state.status === "english-only"
        ? t.englishOnly
        : state.newer
          ? t.englishNewer
          : undefined
  const day = updated(entry)
  const date = day
    ? new Intl.DateTimeFormat(bcp47[locale], { dateStyle: "long", timeZone: "UTC" }).format(
        new Date(`${day}T00:00:00Z`)
      )
    : undefined
  const meta = [
    t.readTime(minutes(entry)),
    sections > 1 ? t.sectionCount(sections) : undefined,
    date ? t.lastUpdated(date) : undefined,
  ].filter(Boolean)
  return (
    <DocsLayout
      locale={locale}
      title={title(entry)}
      description={description(entry)}
      slug={slug}
      rel={docRel(slug)}
      headings={headings}
      meta={meta as string[]}
      edit={editHref(entry)}
      english={false}
    >
      {note && (
        <p
          className="mb-8 rounded-xl border border-rule bg-paper-deep px-4 py-3 text-sm text-ink-soft"
          data-translation={state.status}
        >
          {note}
          {state.newer && (
            <>
              {" "}
              <a
                className="font-medium text-brand hover:underline"
                href={`${docsRoot("en")}${docRel(slug)}`}
                hrefLang="en"
              >
                {t.readEnglish} →
              </a>
            </>
          )}
        </p>
      )}
      <div
        className={clsx(proseClass, "docs-body")}
        lang={localeOf(entry)}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </DocsLayout>
  )
}
