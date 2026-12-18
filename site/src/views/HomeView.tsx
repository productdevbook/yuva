import { headerCopy } from "#app/copy/header"
import { homeCopy } from "#app/copy/home"
import { i18nFor } from "#app/i18n"
import Base from "#app/shell/Base"
import Footer from "#app/shell/Footer"
import PageShell from "#app/shell/PageShell"
import { quickStart } from "#app/lib/docs"
import { absolute, home, links, VERSION, type Locale } from "#app/lib/routes"
import { shots } from "#app/lib/shots"
import Features from "#app/sections/Features"
import Hero from "#app/sections/Hero"
import Tour from "#app/sections/Tour"
import TopLinks from "#app/ui/TopLinks"
import type { NavRowGroup } from "#app/ui/NavRows"

interface Props {
  locale: Locale
}

export default function HomeView({ locale }: Props) {
  const i18n = i18nFor(locale)
  const c = homeCopy(i18n, quickStart(locale))
  const h = headerCopy(i18n, locale)
  const inPage = (url: string) => url.startsWith(`${home[locale]}#`)
  const groups: NavRowGroup[] = h.groups
    .map((g) => ({
      key: g.id,
      title: g.label,
      items: g.items.filter((i) => !inPage(i.href)).map((i) => ({ label: i.title, href: i.href })),
    }))
    .filter((g) => g.items.length > 0)
  const developers = c.features.items.find((f) => f.id === "developers")!
  const selfHosting = c.features.items.find((f) => f.id === "self-hosting")!
  const toc = [
    { href: "#overview", label: c.toc.overview },
    { href: "#channels", label: c.channels.title },
    { href: "#parts", label: c.parts.title },
    { href: "#developers", label: developers.title },
    { href: "#self-hosting", label: selfHosting.title },
  ]

  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: "Yuva",
      applicationCategory: "BusinessApplication",
      operatingSystem: "Linux, Docker",
      description: c.meta.description,
      url: absolute(home[locale]),
      license: "https://www.gnu.org/licenses/agpl-3.0.html",
      codeRepository: links.repo,
      sameAs: [links.repo, links.x],
      softwareVersion: VERSION,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    },
  ]
  return (
    <Base locale={locale} title={c.meta.title} description={c.meta.description} jsonLd={jsonLd} shell>
      <PageShell locale={locale} paths={home} label={h.sections} groups={groups} toc={toc} current>
        <div className="mb-6 hidden md:-mt-6 md:block">
          <TopLinks locale={locale} paths={home}>
            <span className="mx-1.5 h-[18px] w-px bg-rule" aria-hidden="true"></span>
            <a
              className="inline-flex h-8 items-center rounded-md px-3 text-sm font-medium text-ink-2 hover:bg-rule-soft hover:text-ink"
              href={c.hero.logInHref}
            >
              {c.hero.logIn}
            </a>
            <a
              className="inline-flex h-8 items-center rounded-md bg-brand px-3.5 text-sm font-medium text-white"
              href={c.hero.signUpHref}
            >
              {c.hero.startFree}
            </a>
          </TopLinks>
        </div>
        <Hero t={c.hero} locale={locale} />
        <Tour t={c.tour} shots={shots(locale)} locale={locale} />
        <Features t={c} />
        <Footer locale={locale} paths={home} inline />
      </PageShell>
    </Base>
  )
}
