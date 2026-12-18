import { homeCopy } from "#app/copy/home"
import { blogCopy } from "#app/copy/pages"
import { i18nFor } from "#app/i18n"
import Base from "#app/shell/Base"
import { isoDay, listFor, localesOf, minutes, slugOf } from "#app/lib/blog"
import { quickStart } from "#app/lib/docs"
import type { Post } from "#app/lib/content"
import { absolute, bcp47, blog, post, type Locale } from "#app/lib/routes"
import Logo from "#app/ui/Logo"
import PostCover from "#app/ui/PostCover"
import StartCards from "#app/ui/StartCards"
import Stop from "#app/ui/Stop"
import { useHead } from "@hamur/adapter-react"
import { getImage } from "@hamur/image/react"
import type { ImageMeta } from "hamur"
import { renderMarkdownAst } from "hamur/markdown"
import script from "./BlogPostView.script.ts?script"

const shots = import.meta.glob<ImageMeta>("../assets/shots/*.webp", { eager: true, query: "?meta", import: "default" })

const postHtml = (entry: Post) =>
  renderMarkdownAst(entry.body, { html: true }).replace(/<img src="(?:\.\.\/)*([^"]+)"/g, (tag, file: string) => {
    const image = shots[`../${file}`]
    if (!image) return tag
    return `<img src="${getImage(image).url}" width="${image.width}" height="${image.height}" loading="lazy" decoding="async"`
  })

interface Props {
  entry: Post
  locale: Locale
}

export default function BlogPostView({ entry, locale }: Props) {
  const slug = slugOf(entry.id)
  const i18n = i18nFor(locale)
  const t = blogCopy(i18n)
  const hero = homeCopy(i18n, quickStart(locale)).hero
  const toc = entry.headings.filter((h) => h.depth === 2)
  const others = listFor(locale)
    .filter((p) => p.slug !== slug)
    .slice(0, 3)
  const available = localesOf(slug)
  const paths = Object.fromEntries(
    Object.entries(blog).map(([l, rel]) => [l, available.includes(l as Locale) ? post(slug, l as Locale) : rel])
  ) as typeof blog
  const date = new Intl.DateTimeFormat(bcp47[locale], { dateStyle: "long", timeZone: "UTC" })
  const url = absolute(post(slug, locale))
  const share = [
    {
      label: "X",
      href: `https://x.com/intent/post?text=${encodeURIComponent(entry.title)}&url=${encodeURIComponent(url)}`,
    },
    { label: "LinkedIn", href: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}` },
  ]
  const pill =
    "inline-flex h-9 items-center rounded-full border border-rule-strong px-4 text-sm font-medium transition-colors hover:border-ink/40 hover:bg-paper-deep"
  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "BlogPosting",
      headline: entry.title,
      description: entry.description,
      datePublished: entry.date,
      author: { "@type": "Person", name: entry.author },
      image: absolute(`/og/blog/${entry.id}.png`),
      inLanguage: bcp47[locale],
      mainEntityOfPage: url,
    },
  ]
  useHead({ script: [script] })
  return (
    <Base
      locale={locale}
      title={`${entry.title} · Yuva`}
      description={entry.description}
      paths={paths}
      translated={false}
      type="article"
      image={`/og/blog/${entry.id}.png`}
      jsonLd={jsonLd}
    >
      <article>
        <header className="px-5 pt-12 pb-16 text-center sm:px-8 sm:pt-16">
          <a className="text-sm text-ink-soft transition-colors hover:text-ink" href={blog[locale]}>
            ← {t.back}
          </a>
          <p className="mt-8 text-sm text-ink-faint">
            <time dateTime={isoDay(entry.date)}>{date.format(new Date(entry.date))}</time>
            <span> · {t.readTime(minutes(entry))}</span>
          </p>
          <h1 className="mx-auto mt-4 max-w-3xl text-[clamp(2.3rem,1.5rem+3vw,3.6rem)] leading-[1.05] font-semibold tracking-[-0.035em]">
            {entry.title}
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-lg leading-relaxed text-ink-soft">{entry.description}</p>
          <p className="mt-6 inline-flex items-center gap-2.5 text-sm">
            <Logo size={28} />
            <span className="font-medium">{entry.author}</span>
          </p>
        </header>

        <Stop flush>
          <PostCover title={entry.title} />
        </Stop>

        <Stop>
          <div className="mx-auto grid max-w-5xl gap-12 lg:grid-cols-[minmax(0,1fr)_14rem]">
            <div className="min-w-0">
              <div
                className="prose-yuva prose max-w-none prose-headings:scroll-mt-24 prose-headings:tracking-tight prose-h2:mt-12 prose-a:font-medium prose-a:underline-offset-4 prose-code:before:content-none prose-code:after:content-none prose-li:my-1.5"
                dangerouslySetInnerHTML={{ __html: postHtml(entry) }}
              />

              <div className="mt-14 flex flex-wrap items-center gap-2 border-t border-rule pt-8">
                <span className="me-2 text-sm font-medium text-ink-faint">{t.share}</span>
                <button type="button" className={pill} data-copy-link={url} data-done={t.copied}>
                  {t.copyLink}
                </button>
                {share.map((s) => (
                  <a key={s.href} className={pill} href={s.href} rel="noopener" target="_blank">
                    {s.label}
                  </a>
                ))}
              </div>

              <div className="mt-8 flex items-center gap-4 border border-rule p-5">
                <Logo size={44} />
                <div>
                  <p className="font-semibold">{entry.author}</p>
                  <p className="text-sm text-ink-soft">{t.role}</p>
                </div>
              </div>
            </div>

            {toc.length > 0 && (
              <nav className="hidden lg:block" aria-labelledby="toc-title">
                <div className="sticky top-24">
                  <p id="toc-title" className="text-sm font-semibold">
                    {t.onThisPage}
                  </p>
                  <ol className="mt-3 grid gap-2 border-s border-rule text-sm">
                    {toc.map((h) => (
                      <li key={h.id}>
                        <a
                          className="-ms-px block border-s border-transparent ps-4 text-ink-soft transition-colors hover:border-ink hover:text-ink"
                          href={`#${h.id}`}
                        >
                          {h.text}
                        </a>
                      </li>
                    ))}
                  </ol>
                </div>
              </nav>
            )}
          </div>
        </Stop>
      </article>

      <Stop labelledby="try-title" tone="deep">
        <div className="mx-auto max-w-5xl">
          <h2 id="try-title" className="text-2xl font-semibold tracking-tight">
            {t.tryTitle}
          </h2>
          <p className="mt-2 text-ink-soft">{t.tryBody}</p>
          <StartCards t={hero} locale={locale} className="mt-6" />
        </div>
      </Stop>

      {others.length > 0 && (
        <Stop labelledby="more-title" label={t.more} headed flush>
          <ul className="-me-px -mb-px grid sm:grid-cols-3">
            {others.map((p) => (
              <li key={p.slug} className="min-w-0 border-e border-b border-rule">
                <a className="group block p-5 sm:p-6" href={post(p.slug, p.lang)} hrefLang={p.lang} lang={p.lang}>
                  <PostCover title={p.entry.title} size="sm" />
                  <p className="mt-4 text-sm text-ink-faint">{date.format(new Date(p.entry.date))}</p>
                  <h3 className="mt-1 font-semibold group-hover:text-brand">{p.entry.title}</h3>
                </a>
              </li>
            ))}
          </ul>
        </Stop>
      )}
    </Base>
  )
}
