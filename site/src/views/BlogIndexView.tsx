import { clsx } from "clsx"
import { blogCopy } from "#app/copy/pages"
import { i18nFor } from "#app/i18n"
import Base from "#app/shell/Base"
import { isoDay, listFor, minutes } from "#app/lib/blog"
import { bcp47, blog, post, type Locale } from "#app/lib/routes"
import Logo from "#app/ui/Logo"
import PostCover from "#app/ui/PostCover"
import { Icon } from "@hamur/icon/react"
import Stop from "#app/ui/Stop"

interface Props {
  locale: Locale
}

export default function BlogIndexView({ locale }: Props) {
  const t = blogCopy(i18nFor(locale))
  const [first, ...rest] = listFor(locale)
  const date = new Intl.DateTimeFormat(bcp47[locale], { dateStyle: "long", timeZone: "UTC" })
  const rss =
    "inline-flex h-9 items-center gap-2 rounded-full border border-rule-strong px-4 text-sm font-medium transition-colors hover:border-ink/40 hover:bg-paper-deep"
  return (
    <Base locale={locale} title={t.metaTitle} description={t.description} paths={blog}>
      <header className="flex flex-col gap-6 px-5 pt-16 pb-12 sm:px-8 sm:pt-24 md:flex-row md:items-end md:justify-between">
        <div className="max-w-2xl">
          <p className="text-sm font-medium text-brand">{t.kicker}</p>
          <h1 className="mt-3 text-4xl font-semibold tracking-[-0.03em] sm:text-5xl">{t.title}</h1>
          <p className="mt-4 text-lg leading-relaxed text-ink-soft">{t.lead}</p>
          {locale !== "en" && rest.concat(first ?? []).some((p) => p.lang === "en") && (
            <p className="mt-3 text-sm text-ink-faint">{t.english}</p>
          )}
        </div>
        <a className={rss} href="/blog/rss.xml">
          <Icon name="yuva:rss" size={15} />
          {t.rss}
        </a>
      </header>

      {first && (
        <Stop labelledby="latest-title" index="01" label={t.latest} headed flush>
          <a
            className="group grid items-center lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]"
            href={post(first.slug, first.lang)}
            hrefLang={first.lang}
          >
            <PostCover
              title={first.entry.title}
              className="border-b border-rule transition-opacity group-hover:opacity-95 lg:border-e lg:border-b-0"
            />
            <div className="px-5 py-10 sm:px-8" lang={first.lang}>
              <p className="text-sm text-ink-faint">
                <time dateTime={isoDay(first.entry.date)}>{date.format(new Date(first.entry.date))}</time>
                <span> · {t.readTime(minutes(first.entry))}</span>
              </p>
              <h3 className="mt-3 text-3xl leading-tight font-semibold tracking-[-0.025em] group-hover:text-brand">
                {first.entry.title}
              </h3>
              <p className="mt-4 text-lg leading-relaxed text-ink-soft">{first.entry.description}</p>
              <p className="mt-6 flex items-center gap-3 text-sm">
                <Logo size={28} />
                <span className="font-medium">{first.entry.author}</span>
              </p>
            </div>
          </a>
        </Stop>
      )}

      {rest.length > 0 && (
        <Stop labelledby="more-title" index="02" label={t.more} headed flush>
          <ul className="-me-px -mb-px grid sm:grid-cols-2 lg:grid-cols-3">
            {rest.map((p) => (
              <li key={p.slug} className="min-w-0 border-e border-b border-rule">
                <a className="group block p-5 sm:p-8" href={post(p.slug, p.lang)} hrefLang={p.lang}>
                  <PostCover title={p.entry.title} size="sm" />
                  <p className="mt-5 text-sm text-ink-faint">
                    <time dateTime={isoDay(p.entry.date)}>{date.format(new Date(p.entry.date))}</time>
                    <span> · {t.readTime(minutes(p.entry))}</span>
                  </p>
                  <h3
                    className="mt-2 text-xl leading-snug font-semibold tracking-tight group-hover:text-brand"
                    lang={p.lang}
                  >
                    {p.entry.title}
                  </h3>
                  <p className="mt-2 line-clamp-2 text-ink-soft" lang={p.lang}>
                    {p.entry.description}
                  </p>
                </a>
              </li>
            ))}
          </ul>
        </Stop>
      )}

      <Stop labelledby="follow-title" tone="deep">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 id="follow-title" className="font-semibold tracking-tight">
              {t.follow}
            </h2>
            <p className="mt-1 text-ink-soft">{t.followBody}</p>
          </div>
          <a className={clsx(rss, "self-start bg-sheet sm:self-auto")} href="/blog/rss.xml">
            <Icon name="yuva:rss" size={15} />
            {t.rss}
          </a>
        </div>
      </Stop>
    </Base>
  )
}
