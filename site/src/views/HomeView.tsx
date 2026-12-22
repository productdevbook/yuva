import Base from "#app/shell/Base"
import { absolute, home, links, pricing, VERSION, type Locale } from "#app/lib/routes"
import * as art from "#app/site/art"
import { copyFor } from "#app/site/ctx"
import EndStrip from "#app/site/EndStrip"
import Faq from "#app/site/Faq"
import { fill } from "#app/site/ctx"
import AnalyticsSection from "#app/site/home/AnalyticsSection"
import ChannelsSection from "#app/site/home/ChannelsSection"
import EmailSection from "#app/site/home/EmailSection"
import Hero from "#app/site/home/Hero"
import McpSection from "#app/site/home/McpSection"
import MigrationSection from "#app/site/home/MigrationSection"
import NewsSection from "#app/site/home/NewsSection"
import PagesSection from "#app/site/home/PagesSection"
import ServerSection from "#app/site/home/ServerSection"
import TeamSection from "#app/site/home/TeamSection"
import More from "#app/site/More"
import Plans from "#app/site/Plans"
import SiteFooter from "#app/site/SiteFooter"
import { site } from "#app/site/config"
import "#app/styles/site/home.css"

export default function HomeView({ locale }: { locale: Locale }) {
  const ctx = copyFor(locale)
  const { c, m } = ctx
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
  const faq = m.faq.items.map(([q, a], i) => [q, i === 4 ? fill(a, String(site.languages)) : a] as [string, string])
  return (
    <Base locale={locale} title={c.meta.title} description={c.meta.description} jsonLd={jsonLd} shell>
      <div className="s s-home">
        <main id="main">
          <Hero ctx={ctx} locale={locale} />
          <EmailSection ctx={ctx} locale={locale} />
          <ChannelsSection ctx={ctx} locale={locale} />
          <McpSection ctx={ctx} locale={locale} />
          <NewsSection ctx={ctx} locale={locale} />
          <AnalyticsSection ctx={ctx} locale={locale} />
          <MigrationSection ctx={ctx} locale={locale} />
          <PagesSection ctx={ctx} locale={locale} />
          <TeamSection ctx={ctx} />
          <ServerSection ctx={ctx} locale={locale} />
          <section className="sec wall green" id="plans">
            <div className="wrap">
              <h2 className="h2">{m.plans.title}</h2>
              <p className="lead" style={{ marginTop: 18 }}>
                {m.plans.lead}
              </p>
              <Plans ctx={ctx} band={art.stampsBand} />
              <p style={{ marginTop: 40 }}>
                <More href={pricing[locale]} style={{ fontSize: 18 }}>
                  {m.plans.compare}
                </More>
              </p>
            </div>
          </section>
          <section className="sec">
            <Faq className="wrap" title={m.faq.title} items={faq} />
          </section>
          <EndStrip locale={locale} title={m.end.title} lead={m.end.lead} />
        </main>
        <SiteFooter locale={locale} />
      </div>
    </Base>
  )
}
