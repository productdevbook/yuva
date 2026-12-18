import { templatesCopy } from "#app/copy/templates"
import { i18nFor } from "#app/i18n"
import Base from "#app/shell/Base"
import { links, template, templates as galleryPaths, type Locale } from "#app/lib/routes"
import { previewImage, previewLocale, templates, text } from "#app/lib/templates"

interface Props {
  locale: Locale
}

export default function TemplatesView({ locale }: Props) {
  const t = templatesCopy(i18nFor(locale))
  const list = templates()
  return (
    <Base locale={locale} title={t.metaTitle} description={t.description} paths={galleryPaths}>
      <div className="mx-auto max-w-6xl px-5 pt-16 pb-24 sm:px-8 sm:pt-24">
        <header className="max-w-2xl">
          <p className="text-sm font-medium text-brand">{t.kicker}</p>
          <h1 className="mt-3 text-4xl font-semibold tracking-[-0.03em] sm:text-5xl">{t.title}</h1>
          <p className="mt-4 text-lg leading-relaxed text-ink-soft">{t.lead}</p>
        </header>

        <ul className="mt-14 grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((x) => (
            <li key={x.slug} className="min-w-0">
              <a className="group block" href={template(x.slug)[locale]}>
                <span className="block aspect-[4/5] overflow-hidden rounded-2xl border border-rule bg-paper-deep transition-colors group-hover:border-rule-strong">
                  <img
                    className="size-full object-cover object-top"
                    src={previewImage(x.slug, previewLocale(x, locale))}
                    alt={t.previewOf(text(x.name, locale))}
                    loading="lazy"
                    decoding="async"
                  />
                </span>
                <span className="mt-4 flex items-center gap-2">
                  <h2 className="text-lg font-semibold tracking-tight group-hover:text-brand">
                    {text(x.name, locale)}
                  </h2>
                  <span className="rounded-full bg-brand-wash px-2 py-0.5 text-xs font-medium text-brand">
                    {t.category(x.category)}
                  </span>
                </span>
                <span className="mt-1.5 block leading-relaxed text-ink-soft">{text(x.description, locale)}</span>
                <span className="mt-3 block text-sm font-medium text-brand">{t.openCard} →</span>
              </a>
            </li>
          ))}
        </ul>

        <section className="mt-20 max-w-2xl border-t border-rule pt-10 text-sm leading-relaxed text-ink-soft">
          <h2 className="text-base font-semibold text-ink">{t.licenseTitle}</h2>
          <p className="mt-2">
            {t.license}{" "}
            <a className="font-medium text-brand hover:underline" href={links.templatesLicense}>
              {t.licenseLink}
            </a>
          </p>
          <p className="mt-2">
            {t.add}{" "}
            <a className="font-medium text-brand hover:underline" href={links.templatesGuide}>
              {t.addLink}
            </a>
          </p>
        </section>
      </div>
    </Base>
  )
}
