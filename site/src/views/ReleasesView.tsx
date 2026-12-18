import { clsx } from "clsx"
import { releasesCopy } from "#app/copy/pages"
import { i18nFor } from "#app/i18n"
import Base from "#app/shell/Base"
import type { Release } from "#app/lib/changelog"
import { bcp47, docsRoot, links, releases, type Locale } from "#app/lib/routes"

interface Props {
  locale: Locale
  all: Release[]
}

export default function ReleasesView({ locale, all }: Props) {
  const t = releasesCopy(i18nFor(locale))
  const latest = all[0]?.version
  const timeline = [...all].reverse()
  const short = new Intl.DateTimeFormat(bcp47[locale], {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  })
  const long = new Intl.DateTimeFormat(bcp47[locale], { dateStyle: "long", timeZone: "UTC" })
  const at = (d: string) => new Date(`${d}T00:00:00Z`)
  const dot: Record<string, string> = {
    Added: "bg-emerald-500",
    Changed: "bg-sky-500",
    Deprecated: "bg-amber-500",
    Removed: "bg-zinc-400",
    Fixed: "bg-violet-500",
    Security: "bg-brand",
    Performance: "bg-orange-500",
    "Breaking Changes": "bg-red-500",
  }
  const count = (r: (typeof all)[number]) => r.groups.reduce((n, g) => n + g.items.length, 0)
  const link = "font-medium text-brand hover:underline"
  const chip =
    "inline-flex items-center gap-1.5 rounded-full border border-rule bg-sheet px-2.5 py-1 text-xs text-ink-soft"
  const inline =
    "[&_a]:font-medium [&_a]:text-brand [&_a]:underline-offset-4 hover:[&_a]:underline [&_code]:rounded-md [&_code]:bg-paper-deep [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.84em] [&_code]:text-ink [overflow-wrap:anywhere]"
  return (
    <Base locale={locale} title={t.metaTitle} description={t.description} paths={releases}>
      <div className="mx-auto max-w-6xl px-5 pt-16 pb-24 sm:px-8 sm:pt-24">
        <header className="max-w-2xl">
          <p className="text-sm font-medium text-brand">{t.kicker}</p>
          <h1 className="mt-3 text-4xl font-semibold tracking-[-0.03em] sm:text-5xl">{t.title}</h1>
          <p className="mt-4 text-lg leading-relaxed text-ink-soft">{t.lead}</p>
          <p className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm">
            <a className={link} href={links.changelog}>
              {t.changelog}
            </a>
            <a className={link} href={links.releasesOnGitHub}>
              {t.all}
            </a>
          </p>
          {locale !== "en" && <p className="mt-3 text-sm text-ink-faint">{t.english}</p>}
        </header>

        <nav className="mt-14 overflow-x-auto rounded-3xl bg-paper-deep" aria-label={t.track}>
          <ol className="flex min-w-max px-6 pt-8 pb-7 sm:px-10">
            {timeline.map((r) => (
              <li key={r.version} className="relative w-56 shrink-0 pe-6">
                <span className="absolute start-3 end-0 top-[0.6875rem] h-px bg-rule-strong" aria-hidden="true" />
                <a className="group relative block" href={`#v${r.version}`}>
                  <span
                    className={clsx(
                      "relative block size-6 rounded-full border-2",
                      r.version === latest
                        ? "border-brand bg-brand shadow-[0_0_0_5px_var(--brand-wash)]"
                        : "border-ink bg-paper-deep"
                    )}
                    aria-hidden="true"
                  />
                  <span className="mt-4 flex items-center gap-2">
                    <span className="text-xl font-semibold tracking-tight group-hover:text-brand">{r.version}</span>
                    {r.version === latest && (
                      <span className="rounded-full bg-brand px-2 py-0.5 text-[0.7rem] font-medium text-white">
                        {t.latest}
                      </span>
                    )}
                  </span>
                  <time className="mt-0.5 block text-sm text-ink-faint" dateTime={r.date}>
                    {short.format(at(r.date))}
                  </time>
                  <span className="mt-3 flex flex-wrap gap-1.5">
                    {r.groups.map((g) => (
                      <span key={g.kind} className={chip}>
                        <span className={clsx("size-1.5 rounded-full", dot[g.kind] ?? "bg-ink-faint")} />
                        {t.kinds[g.kind] ?? g.kind}
                        <span className="text-ink-faint">{g.items.length}</span>
                      </span>
                    ))}
                  </span>
                </a>
              </li>
            ))}
            <li className="w-48 shrink-0">
              <a className="group block" href={`${docsRoot(locale)}roadmap/`}>
                <span
                  className="block size-6 rounded-full border-2 border-dashed border-rule-strong bg-paper-deep"
                  aria-hidden="true"
                ></span>
                <span className="mt-4 block text-xl font-semibold tracking-tight text-ink-faint group-hover:text-ink">
                  {t.next}
                </span>
                <span className="mt-0.5 block text-sm text-ink-faint group-hover:text-brand">{t.nextBody} →</span>
              </a>
            </li>
          </ol>
        </nav>

        <ol className="mt-16">
          {all.map((r) => (
            <li
              key={r.version}
              className="grid gap-8 border-t border-rule py-14 md:grid-cols-[13rem_minmax(0,1fr)] md:gap-12"
              id={`v${r.version}`}
            >
              <div className="md:sticky md:top-24 md:self-start">
                <h2 className="flex items-center gap-2.5">
                  <a className="text-3xl font-semibold tracking-[-0.03em] hover:text-brand" href={`#v${r.version}`}>
                    {r.version}
                  </a>
                  {r.version === latest && (
                    <span className="rounded-full bg-brand-wash px-2 py-0.5 text-xs font-medium text-brand">
                      {t.latest}
                    </span>
                  )}
                </h2>
                <time className="mt-1.5 block text-ink-soft" dateTime={r.date}>
                  {long.format(at(r.date))}
                </time>
                <p className="mt-1 text-sm text-ink-faint">{t.changes(count(r))}</p>
                <p className="mt-5 flex flex-col gap-1.5 text-sm">
                  <a className={link} href={r.tag}>
                    {t.tag} →
                  </a>
                  {r.compare && r.compare !== r.tag && (
                    <a className={link} href={r.compare}>
                      {t.compare} →
                    </a>
                  )}
                </p>
              </div>

              <div className="min-w-0" lang="en">
                {r.intro && (
                  <p
                    className={clsx("mb-8 rounded-2xl border border-rule bg-paper-deep px-5 py-4 text-ink", inline)}
                    dangerouslySetInnerHTML={{ __html: r.intro }}
                  />
                )}
                <div className="grid gap-10">
                  {r.groups.map((g) => (
                    <section key={g.kind}>
                      <h3 className="flex items-center gap-2 text-sm font-semibold" lang={bcp47[locale]}>
                        <span className={clsx("size-2 rounded-full", dot[g.kind] ?? "bg-ink-faint")} />
                        {t.kinds[g.kind] ?? g.kind}
                        <span className="font-normal text-ink-faint">{g.items.length}</span>
                      </h3>
                      <ul className="mt-3 divide-y divide-rule rounded-2xl border border-rule">
                        {g.items.map((item) => (
                          <li key={item.html} className="min-w-0 px-5 py-4">
                            {item.title && <p className="font-medium">{item.title}</p>}
                            <p
                              className={clsx("leading-relaxed text-ink-soft", item.title && "mt-1", inline)}
                              dangerouslySetInnerHTML={{ __html: item.html }}
                            />
                          </li>
                        ))}
                      </ul>
                    </section>
                  ))}
                </div>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </Base>
  )
}
