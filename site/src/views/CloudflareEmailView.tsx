import { clsx } from "clsx"
import { cloudflareEmailCopy } from "#app/copy/cloudflare-email"
import { i18nFor } from "#app/i18n"
import Base from "#app/shell/Base"
import { cloudflareEmailFilm } from "#app/lib/promo"
import { cloudflareEmail, docsPath, links, type Locale } from "#app/lib/routes"
import { Icon } from "@hamur/icon/react"

interface Props {
  locale: Locale
}

export default function CloudflareEmailView({ locale }: Props) {
  const t = cloudflareEmailCopy(i18nFor(locale))
  const card = "min-w-0 rounded-3xl border border-night-rule bg-night-sheet p-5 sm:p-8"
  const num =
    "flex size-8 shrink-0 items-center justify-center rounded-full bg-glow font-mono text-sm font-semibold text-night"
  const link =
    "inline-flex items-center gap-2 font-medium text-night-ink underline decoration-night-rule underline-offset-4 hover:decoration-glow"
  const emailGuide = `${docsPath("email/")[locale]}#cloudflare-email-worker`
  const edgeReadme = `${links.repo}/blob/main/edge/README.md`
  const contract = `${edgeReadme}#ingress-contract`
  return (
    <Base locale={locale} title={t.meta.title} description={t.meta.description} paths={cloudflareEmail}>
      <div className="relative isolate overflow-hidden bg-night text-night-ink">
        <div
          className="pointer-events-none absolute inset-x-0 -top-40 -z-10 h-[34rem] bg-[radial-gradient(60%_60%_at_50%_0%,rgb(255_176_143/0.28),transparent_70%)]"
          aria-hidden="true"
        ></div>
        <div className="mx-auto max-w-5xl px-5 pt-20 pb-24 sm:px-8 sm:pt-28">
          <header className="max-w-3xl">
            <p className="inline-flex items-center gap-2 rounded-full border border-night-rule px-3 py-1 text-sm text-night-soft">
              <Icon name="lucide:mail" className="size-4 shrink-0 text-glow" />
              {t.kicker}
            </p>
            <h1 className="mt-6 text-[clamp(2.4rem,1.3rem+3.6vw,4.2rem)] leading-[1.04] font-semibold tracking-[-0.035em]">
              {t.title}
              <span className="block text-glow">{t.titleAccent}</span>
            </h1>
            <p className="mt-6 max-w-2xl text-lg leading-relaxed text-pretty text-night-soft">{t.lead}</p>
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
              <a
                href={emailGuide}
                className="inline-flex h-11 items-center rounded-full bg-glow px-5 text-[0.95rem] font-medium text-night transition-opacity hover:opacity-90"
              >
                {t.guide}
              </a>
              <a href={`${links.repo}/tree/main/edge`} className={link}>
                {t.source} →
              </a>
            </div>
          </header>

          {cloudflareEmailFilm.src && (
            <figure className="mt-14 overflow-hidden rounded-3xl border border-night-rule bg-night-sheet">
              <video
                className="aspect-video w-full"
                controls
                playsInline
                preload="none"
                poster={cloudflareEmailFilm.poster || undefined}
                aria-label={t.video.label}
              >
                <source src={cloudflareEmailFilm.src} />
              </video>
            </figure>
          )}

          <section className="mt-20" aria-labelledby="cf-what">
            <h2 id="cf-what" className="text-2xl font-semibold tracking-tight">
              {t.whatTitle}
            </h2>
            <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
              {t.what.map((w) => (
                <div key={w.title} className={card}>
                  <h3 className="text-lg font-semibold">{w.title}</h3>
                  <p className="mt-3 leading-relaxed text-night-soft">{w.body}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="mt-20" aria-labelledby="cf-how">
            <h2 id="cf-how" className="text-2xl font-semibold tracking-tight">
              {t.howTitle}
            </h2>
            <ol className="mt-6 grid max-w-3xl gap-5">
              {t.how.map((step, i) => (
                <li key={step} className="flex gap-4">
                  <span className={num}>{i + 1}</span>
                  <span className="min-w-0 pt-0.5 leading-relaxed text-night-soft">{step}</span>
                </li>
              ))}
            </ol>
            <div className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className={card}>
                <h3 className="text-lg font-semibold">{t.refusedTitle}</h3>
                <p className="mt-3 leading-relaxed text-night-soft">{t.refused}</p>
              </div>
              <div className={card}>
                <h3 className="text-lg font-semibold">{t.fallbackTitle}</h3>
                <p className="mt-3 leading-relaxed text-night-soft">{t.fallback}</p>
              </div>
            </div>
          </section>

          <section className="mt-20" aria-labelledby="cf-setup">
            <h2 id="cf-setup" className="text-2xl font-semibold tracking-tight">
              {t.setupTitle}
            </h2>
            <p className="mt-3 text-night-soft">{t.setupLead}</p>
            <ol className="mt-6 grid max-w-3xl grid-cols-1 gap-6">
              {t.setup.map((s, i) => (
                <li key={s.text} className="flex min-w-0 gap-4">
                  <span className={num}>{i + 1}</span>
                  <div className="min-w-0 flex-1 pt-0.5">
                    <p className="leading-relaxed text-night-soft">{s.text}</p>
                    {s.code && (
                      <pre className="mt-3 overflow-x-auto rounded-2xl border border-night-rule bg-night p-4 font-mono text-[0.85rem] leading-relaxed text-night-ink">
                        {s.code}
                      </pre>
                    )}
                  </div>
                </li>
              ))}
            </ol>
            <p className="mt-6 max-w-3xl text-sm text-night-soft">{t.setupNote}</p>
            <a href={emailGuide} className={clsx(link, "mt-4")}>
              {t.guide} →
            </a>
          </section>

          <section className="mt-20" aria-labelledby="cf-open">
            <h2 id="cf-open" className="text-2xl font-semibold tracking-tight">
              {t.openTitle}
            </h2>
            <p className="mt-3 max-w-3xl leading-relaxed text-night-soft">{t.open}</p>
            <div className="mt-5 flex flex-wrap gap-x-6 gap-y-3">
              <a href={contract} className={link}>
                {t.contract} →
              </a>
              <a href={`${docsPath("email/")[locale]}`} className={link}>
                {t.mta} →
              </a>
            </div>
          </section>

          <section className="mt-20" aria-labelledby="cf-faq">
            <h2 id="cf-faq" className="text-2xl font-semibold tracking-tight">
              {t.faqTitle}
            </h2>
            <div className="mt-6 max-w-3xl border-t border-night-rule">
              {t.faq.map((f) => (
                <details key={f.q} className="group border-b border-night-rule">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-5 text-lg leading-snug font-semibold tracking-tight [&::-webkit-details-marker]:hidden">
                    <span>{f.q}</span>
                    <span
                      className="relative size-8 shrink-0 rounded-full border border-night-rule group-open:rotate-45 before:absolute before:top-1/2 before:left-1/2 before:h-[1.5px] before:w-3 before:-translate-1/2 before:bg-night-ink after:absolute after:top-1/2 after:left-1/2 after:h-3 after:w-[1.5px] after:-translate-1/2 after:bg-night-ink"
                      aria-hidden="true"
                    />
                  </summary>
                  <p className="max-w-2xl pb-6 leading-relaxed text-night-soft">{f.a}</p>
                </details>
              ))}
            </div>
          </section>

          <p className="mt-20 max-w-3xl text-xs leading-relaxed text-night-soft">{t.trademark}</p>
        </div>
      </div>
    </Base>
  )
}
