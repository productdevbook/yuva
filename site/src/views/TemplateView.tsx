import { templatesCopy } from "#app/copy/templates"
import { i18nFor } from "#app/i18n"
import Base from "#app/shell/Base"
import { appUrl, links, template as pagePaths, templates as galleryPaths, type Locale } from "#app/lib/routes"
import { previewHtml, previewLocale, text, type Template } from "#app/lib/templates"
import { useHead } from "@hamur/adapter-react"
import script from "./TemplateView.script.ts?script"

interface Props {
  locale: Locale
  entry: Template
}

export default function TemplateView({ locale, entry }: Props) {
  const t = templatesCopy(i18nFor(locale))
  const name = text(entry.name, locale)
  const preview = previewLocale(entry, locale)
  const seg = "inline-flex rounded-full border border-rule-strong p-0.5"
  const segButton =
    "h-8 rounded-full px-3.5 text-sm font-medium text-ink-soft transition-colors hover:text-ink aria-pressed:bg-ink aria-pressed:text-paper disabled:cursor-not-allowed disabled:opacity-40"
  const link = "font-medium text-brand hover:underline"
  useHead({ script: [script] })
  return (
    <Base
      locale={locale}
      title={`${name} · ${t.metaTitle}`}
      description={t.pageDescription(name, text(entry.description, locale))}
      paths={pagePaths(entry.slug)}
    >
      <div className="mx-auto max-w-6xl px-5 pt-12 pb-24 sm:px-8 sm:pt-16">
        <a className="text-sm font-medium text-ink-soft hover:text-ink" href={galleryPaths[locale]}>
          ← {t.back}
        </a>
        <header className="mt-6 max-w-2xl">
          <p className="text-sm font-medium text-brand">{t.category(entry.category)}</p>
          <h1 className="mt-2 text-4xl font-semibold tracking-[-0.03em] sm:text-5xl">{name}</h1>
          <p className="mt-4 text-lg leading-relaxed text-ink-soft">{text(entry.description, locale)}</p>
        </header>

        <div
          className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem]"
          data-template=""
          data-slug={entry.slug}
          data-locale={preview}
          data-invalid={t.serverInvalid}
        >
          <section className="min-w-0" aria-label={t.live}>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
              <div className={seg} role="group" aria-label={t.width}>
                <button type="button" className={segButton} aria-pressed="true" data-width="desktop">
                  {t.desktop}
                </button>
                <button type="button" className={segButton} aria-pressed="false" data-width="phone">
                  {t.phone}
                </button>
              </div>
              <div className={seg} role="group" aria-label={t.scheme}>
                <button type="button" className={segButton} aria-pressed="true" data-scheme="light">
                  {t.light}
                </button>
                <button type="button" className={segButton} aria-pressed="false" data-scheme="dark">
                  {t.dark}
                </button>
              </div>
            </div>
            <p className="mt-3 text-sm text-ink-faint" data-dark-note="" hidden>
              {t.darkUnsupported}
            </p>
            <div className="mt-4 overflow-hidden rounded-2xl border border-rule bg-paper-deep p-0 sm:p-6">
              <iframe
                className="mx-auto block h-[min(80vh,56rem)] w-full max-w-[40rem] border-0 bg-white sm:rounded-lg"
                style={{ colorScheme: "light" }}
                title={t.frameTitle(name)}
                src={previewHtml(entry.slug, preview)}
                sandbox=""
                loading="lazy"
                data-frame=""
              ></iframe>
            </div>
          </section>

          <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start">
            <div className="rounded-2xl border border-rule p-5">
              <a
                className="inline-flex h-11 w-full items-center justify-center rounded-full bg-signal px-5 text-[0.95rem] font-medium text-white transition-colors hover:bg-signal/90"
                href={appUrl(locale, { template: entry.slug, locale: preview }, "/broadcasts/designs/new")}
              >
                {t.use}
              </a>
              <p className="mt-3 text-sm leading-relaxed text-ink-soft">{t.useBody}</p>
            </div>

            <form className="mt-4 rounded-2xl border border-rule p-5" data-server="" noValidate>
              <h2 className="font-semibold tracking-tight">{t.ownServer}</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">{t.ownServerBody}</p>
              <label className="mt-4 block text-sm font-medium" htmlFor="server-url">
                {t.serverLabel}
              </label>
              <input
                id="server-url"
                className="mt-1.5 h-10 w-full rounded-lg border border-rule-strong bg-sheet px-3 text-sm outline-none focus-visible:border-brand"
                type="text"
                inputMode="url"
                autoComplete="url"
                autoCapitalize="none"
                spellCheck="false"
                placeholder={t.serverPlaceholder}
                aria-describedby="server-error"
                data-server-input=""
              />
              <p className="mt-2 text-sm text-signal" id="server-error" role="alert" data-server-error="" hidden>
                {t.serverInvalid}
              </p>
              <button
                type="submit"
                className="mt-3 inline-flex h-10 w-full items-center justify-center rounded-full border border-rule-strong px-5 text-sm font-medium transition-colors hover:border-ink/40 hover:bg-paper-deep"
              >
                {t.serverOpen}
              </button>
            </form>

            <div className="mt-4 text-sm leading-relaxed text-ink-soft">
              <p>
                {t.license}{" "}
                <a className={link} href={links.templatesLicense}>
                  {t.licenseLink}
                </a>
              </p>
              <p className="mt-2">
                {t.add}{" "}
                <a className={link} href={links.templatesGuide}>
                  {t.addLink}
                </a>
              </p>
            </div>
          </aside>
        </div>
      </div>
    </Base>
  )
}
