import { siteCopy } from "#app/copy/site"
import { i18nFor } from "#app/i18n"
import {
  ai,
  blog,
  brand,
  contact,
  docsPath,
  docsRoot,
  home,
  links,
  localized,
  pricing,
  releases,
  type Locale,
} from "#app/lib/routes"
import Logo from "#app/ui/Logo"

const year = new Date().getUTCFullYear()

export default function SiteFooter({ locale }: { locale: Locale }) {
  const t = siteCopy(i18nFor(locale))
  const h = home[locale]
  const cols: [string, [string, string][]][] = [
    [
      t.product,
      [
        [t.emailLink, `${h}#email`],
        [t.chatLink, `${h}#channels`],
        [t.aiLink, ai[locale]],
        [t.newsLink, `${h}#newsletters`],
        [t.analyticsLink, `${h}#analytics`],
        [t.migrationLink, `${h}#migration`],
        [t.pagesLink, `${h}#pages`],
        [t.pricing, pricing[locale]],
      ],
    ],
    [
      t.developers,
      [
        [t.docs, docsRoot(locale)],
        [t.api, docsPath("api/")[locale]],
        [t.mobile, docsPath("mobile/")[locale]],
        [t.shadcn, localized("/shadcn/")[locale]],
        [t.install, docsPath("install/")[locale]],
        [t.releases, releases[locale]],
        ["GitHub", links.repo],
      ],
    ],
    [
      "Yuva",
      [
        [t.blog, blog[locale]],
        [t.contact, contact[locale]],
        [t.brand, brand[locale]],
        [t.license, links.license],
      ],
    ],
  ]
  return (
    <footer className="dark">
      <div className="wrap">
        <div className="cols">
          <div>
            <a className="logo" href={h} aria-label={t.home} style={{ color: "#fff" }}>
              <Logo size={30} />
              <span>Yuva</span>
            </a>
            <p style={{ marginTop: 16, fontSize: 16, maxWidth: 360, lineHeight: 1.55 }}>{t.blurb}</p>
          </div>
          {cols.map(([title, items]) => (
            <div key={title}>
              <h4>{title}</h4>
              <ul>
                {items.map(([label, href]) => (
                  <li key={href}>
                    <a href={href}>{label}</a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="copy">© {year} productdevbook</div>
      </div>
    </footer>
  )
}
