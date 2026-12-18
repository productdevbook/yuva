import { clsx } from "clsx"
import { msg } from "@lingui/core/macro"
import type { ReactNode } from "react"
import { docsCopy } from "#app/copy/docs"
import { i18nFor } from "#app/i18n"
import Base from "#app/shell/Base"
import PageShell from "#app/shell/PageShell"
import { href, neighbours, nav } from "#app/lib/docs"
import { docsPath, home as homePage, links, type Locale } from "#app/lib/routes"
import TopLinks from "#app/ui/TopLinks"
import { useHead } from "@hamur/adapter-react"
import script from "./DocsLayout.script.ts?script"

type Heading = { depth: number; slug: string; text: string }

interface Props {
  children: ReactNode
  locale: Locale
  title: string
  description: string
  slug: string
  rel: string
  headings?: Heading[]
  meta?: string[]
  edit?: string
  image?: string
  wideContent?: boolean
  english?: boolean
  home?: boolean
}

export default function DocsLayout({
  locale,
  title,
  description,
  slug,
  rel,
  headings = [],
  meta = [],
  edit,
  image,
  wideContent = false,
  english = locale !== "en",
  home = false,
  children,
}: Props) {
  const i18n = i18nFor(locale)
  const t = docsCopy(i18n)
  const groups = nav(locale)
  const { prev, next } = neighbours(slug, locale)
  const toc = headings
    .filter((h) => h.depth === 2 || h.depth === 3)
    .map((h) => ({ href: `#${h.slug}`, label: h.text, depth: h.depth }))
  const group = groups.find((g) => g.items.some((i) => i.slug === slug))
  const rows = groups.map((g) => ({
    key: g.key,
    title: g.title,
    items: g.items.map((i) => ({ label: i.title, href: href(locale, i.rel), current: i.slug === slug })),
  }))
  const sections = [
    { label: t.guides, sub: i18n._(msg`Set up and run`), href: href(locale), current: true },
    { label: t.apiReference, sub: i18n._(msg`REST and MCP`), href: href(locale, "api/"), current: false },
  ]
  const aside = "text-ink-2 underline-offset-4 hover:underline"
  useHead({ script: [script] })
  const head = (
    <>
      <div className="flex flex-col gap-0.5 px-2.5">
        <a
          className="inline-flex items-center gap-1.5 self-start text-xs leading-[18px] text-ink-soft hover:text-ink"
          href={homePage[locale]}
        >
          <span aria-hidden="true" className="rtl:-scale-x-100">
            ←
          </span>
          {i18n._(msg`Home`)}
        </a>
        <p className="text-xl leading-7 font-semibold tracking-[-0.01em]">{t.docs}</p>
      </div>
      <nav
        className="grid grid-cols-2 gap-0.5 rounded-lg border border-rule bg-seg p-[3px]"
        aria-label={t.documentation}
      >
        {sections.map((s) => (
          <a
            key={s.href}
            className="flex flex-col gap-px rounded-md border border-transparent px-2.5 py-1.5 aria-[current=page]:border-rule aria-[current=page]:bg-paper aria-[current=page]:shadow-[0_1px_2px_rgb(0_0_0/6%)]"
            href={s.href}
            aria-current={s.current ? "page" : undefined}
          >
            <span className="text-sm leading-[18px] font-medium">{s.label}</span>
            <span className="text-[11px] leading-[14px] text-ink-soft">{s.sub}</span>
          </a>
        ))}
      </nav>
    </>
  )
  const side = (meta.length > 0 || edit) && (
    <div className="mt-6 flex flex-col gap-1.5 border-t border-rule-soft pt-3.5 text-[13px]">
      {meta.slice(0, 1).map((m) => (
        <p key={m} className="text-ink-faint">
          {m}
        </p>
      ))}
      {edit && (
        <a className={aside} href={edit}>
          {t.edit}
        </a>
      )}
      <a className={aside} href={links.issues}>
        {i18n._(msg`Report an issue`)}
      </a>
    </div>
  )
  return (
    <Base
      locale={locale}
      title={`${title} · Yuva docs`}
      description={description}
      paths={docsPath(rel)}
      image={image}
      shell
    >
      <PageShell
        locale={locale}
        paths={docsPath(rel)}
        label={t.documentation}
        groups={rows}
        toc={toc}
        head={head}
        aside={side}
      >
        <div className="mb-3 flex items-center gap-2">
          <p className="flex min-w-0 flex-1 items-center gap-2 font-mono text-xs tracking-[0.04em] text-ink-faint uppercase">
            <span>{t.docs}</span>
            {group && !home && (
              <>
                <span className="text-rule-strong" aria-hidden="true">
                  ·
                </span>
                <span className="size-[7px] shrink-0 rounded-full bg-brand" aria-hidden="true"></span>
                <span className="truncate text-ink">{group.title}</span>
              </>
            )}
          </p>
          <TopLinks locale={locale} paths={docsPath(rel)} />
        </div>

        <div className={clsx(!wideContent && "max-w-[720px]")}>
          {!home && (
            <h1 className="text-[30px] leading-[38px] font-semibold tracking-[-0.02em] sm:text-4xl sm:leading-[44px]">
              {title}
            </h1>
          )}
          {english && <p className="mt-3 text-sm text-ink-faint">{t.english}</p>}
          <article className={clsx("docs-content", !home && "mt-4")} data-copy={t.copy} data-copied={t.copied}>
            {children}
          </article>

          {!home && (prev || next) && (
            <div className="mt-16 flex flex-wrap gap-3">
              {prev && (
                <a
                  className="flex flex-[1_1_240px] flex-col gap-1 rounded-[10px] border border-rule px-4 py-3.5 hover:bg-paper-deep"
                  href={href(locale, prev.rel)}
                >
                  <span className="text-xs text-ink-soft">{t.previous}</span>
                  <span className="text-[15px] font-medium">{prev.title}</span>
                </a>
              )}
              {next && (
                <a
                  className="flex flex-[1_1_240px] flex-col items-end gap-1 rounded-[10px] border border-rule px-4 py-3.5 text-end hover:bg-paper-deep"
                  href={href(locale, next.rel)}
                >
                  <span className="text-xs text-ink-soft">{t.next}</span>
                  <span className="text-[15px] font-medium">{next.title}</span>
                </a>
              )}
            </div>
          )}
          {edit && (
            <p className="mt-10 text-sm min-[1180px]:hidden">
              <a className={aside} href={edit}>
                {t.edit}
              </a>
            </p>
          )}
        </div>
      </PageShell>
    </Base>
  )
}
