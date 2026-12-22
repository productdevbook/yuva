import { useHead } from "@hamur/adapter-react"
import { siteCopy } from "#app/copy/site"
import { i18nFor } from "#app/i18n"
import { ai, appUrl, bcp47, blog, home, languageName, locales, pricing, type Locale } from "#app/lib/routes"
import { globe, menu } from "#app/site/art"
import Svg from "#app/site/Svg"
import Logo from "#app/ui/Logo"
import script from "./site.script.ts?script"
import "#app/styles/site/base.css"

export type Section = "features" | "ai" | "pricing" | "blog"

interface Props {
  locale: Locale
  paths: Record<Locale, string>
  current?: Section
  tone?: "wall" | "solid" | "none"
}

export default function SiteHeader({ locale, paths, current, tone = "none" }: Props) {
  const t = siteCopy(i18nFor(locale))
  useHead({ script: [script] })
  const nav: [Section, string, string][] = [
    ["features", t.features, `${home[locale]}#features`],
    ["ai", t.assistants, ai[locale]],
    ["pricing", t.pricing, pricing[locale]],
    ["blog", t.blog, blog[locale]],
  ]
  const links = nav.map(([id, label, href]) => (
    <a key={id} href={href} aria-current={current === id ? "page" : undefined}>
      {label}
    </a>
  ))
  return (
    <header className={tone === "none" ? "hd" : `hd ${tone}`}>
      <div className="wrap bar">
        <a className="logo" href={home[locale]} aria-label={t.home}>
          <Logo size={30} />
          <span>Yuva</span>
        </a>
        <nav className="nav" aria-label={t.nav}>
          {links}
        </nav>
        <div className="hr">
          <details className="lang lang-m" data-lang="" data-close="">
            <summary>
              <Svg html={globe} />
              {languageName(locale)}
            </summary>
            <ul>
              {locales.map((l) => (
                <li key={l}>
                  <a href={paths[l]} hrefLang={l} lang={bcp47[l]} aria-current={l === locale ? "true" : undefined}>
                    {languageName(l)}
                  </a>
                </li>
              ))}
            </ul>
          </details>
          <a className="signin" href={appUrl(locale)}>
            {t.signIn}
          </a>
          <a className={tone === "solid" ? "btn sm brand" : "btn sm white"} href={appUrl(locale, { signup: "1" })}>
            {t.signUp}
          </a>
          <details className="mnav" data-close="">
            <summary className="menu" aria-label={t.menu}>
              <Svg html={menu} />
            </summary>
            <div className="panel">
              {links}
              <hr />
              <a href={appUrl(locale)}>{t.signIn}</a>
              <hr />
              <p className="langs">
                {locales.map((l) => (
                  <a
                    key={l}
                    href={paths[l]}
                    hrefLang={l}
                    lang={bcp47[l]}
                    aria-current={l === locale ? "true" : undefined}
                  >
                    {languageName(l)}
                  </a>
                ))}
              </p>
            </div>
          </details>
        </div>
      </div>
    </header>
  )
}
