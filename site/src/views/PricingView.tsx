import { pricingCopy } from "#app/copy/pricing"
import { i18nFor } from "#app/i18n"
import { appUrl, contact, docsPath, pricing, type Locale } from "#app/lib/routes"
import Base from "#app/shell/Base"
import * as art from "#app/site/art"
import { site } from "#app/site/config"
import { copyFor, fill } from "#app/site/ctx"
import EndStrip from "#app/site/EndStrip"
import Faq from "#app/site/Faq"
import Plans from "#app/site/Plans"
import SiteFooter from "#app/site/SiteFooter"
import SiteHeader from "#app/site/SiteHeader"
import Tabs from "#app/site/Tabs"
import "#app/styles/site/pricing.css"

type Group = "ch" | "ai" | "bc" | "pg" | "tm" | "mg" | "sv"
type Row = [Group, string, string, string, string, string]

export default function PricingView({ locale }: { locale: Locale }) {
  const ctx = copyFor(locale)
  const { m, s, num } = ctx
  const t = pricingCopy(i18nFor(locale))
  const r = t.rows
  const y = t.yes
  const all = [y, y, y]
  const row = (g: Group, [n, d]: string[], [a, b, c]: string[]): Row => [g, n!, d!, a!, b!, c!]
  const rows: Row[] = [
    row("ch", r.email, all),
    row("ch", r.team, all),
    row("ch", r.chat, all),
    row("ch", r.sdk, all),
    row("ch", r.push, [r.pushHosted, t.same, t.same]),
    row("ai", r.mcp, [y, r.mcpSelf, t.same]),
    row("ai", r.send, [r.sendHosted, t.same, t.same]),
    row("bc", r.lists, [r.listsHosted, r.listsSelf, r.listsSelf]),
    row("bc", [r.designer[0]!, fill(r.designer[1]!, "6")], all),
    row("bc", r.events, [fill(r.eventsHosted, num(site.limits.analyticsEvents)), r.eventsSelf, t.yours]),
    row("bc", r.sites, [num(site.limits.analyticsProperties), t.yours, t.yours]),
    row("pg", r.help, all),
    row("pg", r.status, all),
    row("pg", r.docs, all),
    row("pg", r.news, all),
    row("tm", r.work, all),
    row("tm", [r.reports[0]!, fill(r.reports[1]!, num(site.limits.reportMonths))], all),
    row("tm", r.trackers, all),
    row("tm", r.api, all),
    row("tm", r.sso, all),
    row("mg", r.migrate, all),
    row("sv", [r.price, ""], [m.plans.free, m.plans.free, m.plans.quote]),
    row("sv", [r.server, ""], [r.serverHosted, r.serverSelf, r.serverCommercial]),
    row("sv", [r.updates, ""], [r.updatesHosted, r.updatesSelf, r.updatesCommercial]),
    row("sv", r.languages, [String(site.languages), String(site.languages), String(site.languages)]),
    row("sv", [r.license, ""], [r.licenseOpen, r.licenseOpen, r.licenseCommercial]),
  ]
  const groups = Object.keys(t.groups) as Group[]
  const cols = [m.plans.hosted, m.plans.self, m.plans.commercial]
  const faq = t.faq.map(([q, a], i) => [q, i === 0 ? fill(a, num(site.limits.analyticsEvents)) : a] as [string, string])
  return (
    <Base locale={locale} title={t.meta.title} description={t.meta.description} paths={pricing} shell>
      <div className="s s-pricing">
        <main id="main">
          <section className="wall green phero">
            <SiteHeader locale={locale} paths={pricing} current="pricing" />
            <div className="wrap top">
              <h1 className="h1 phh">{m.plans.title}</h1>
              <p className="lead" style={{ marginTop: 22 }}>
                {t.lead}
              </p>
              <Plans
                ctx={ctx}
                band={art.pricingBand}
                actions={[
                  <a key="h" className="btn white" href={appUrl(locale, { signup: "1" })}>
                    {s.signUp}
                  </a>,
                  <a key="s" className="btn ghost" href={docsPath("install/")[locale]}>
                    {s.readSetup}
                  </a>,
                  <a key="c" className="btn ghost" href={contact[locale]}>
                    {s.contact}
                  </a>,
                ]}
              />
            </div>
          </section>
          <section className="sec">
            <div className="wrap">
              <div className="cmp-h">
                <div>
                  <h2 className="h2">{t.title}</h2>
                  <p className="lead" style={{ marginTop: 16 }}>
                    {t.sub}
                  </p>
                </div>
                <Tabs
                  name="part"
                  label={t.filter}
                  value="all"
                  items={[
                    ["all", t.tabs.all],
                    ...groups.map((g): [string, string] => [
                      g,
                      g in t.tabs ? t.tabs[g as keyof typeof t.tabs] : t.groups[g],
                    ]),
                  ]}
                />
              </div>
              <div className="cmp" role="table" aria-label={t.table}>
                <div className="cr hd" role="row">
                  <span role="columnheader">{t.filter}</span>
                  {cols.map((c, i) => (
                    <span key={c} className={i === 0 ? "v rec" : "v"} role="columnheader">
                      {c}
                    </span>
                  ))}
                </div>
                {groups.map((g) => (
                  <div key={g} style={{ display: "contents" }}>
                    <div className="cr g" role="row" data-for="part" data-when="all">
                      <b role="rowheader">{t.groups[g]}</b>
                    </div>
                    {rows
                      .filter((x) => x[0] === g)
                      .map(([, n, d, ...vals]) => (
                        <div key={n} className="cr" role="row" data-for="part" data-when={`all ${g}`}>
                          <span className="pn" role="rowheader">
                            <b>{n}</b>
                            {d && <span>{d}</span>}
                          </span>
                          {vals.map((v, i) => (
                            <span key={i} className={i === 0 ? "v rec" : "v"} role="cell">
                              <i className="vl">{cols[i]}</i>
                              <span className={v === y ? "y" : undefined}>{v}</span>
                            </span>
                          ))}
                        </div>
                      ))}
                  </div>
                ))}
              </div>
            </div>
          </section>
          <section className="sec grey">
            <Faq className="wrap pfaq" title={t.faqTitle} items={faq} />
          </section>
          <EndStrip locale={locale} title={t.endTitle} lead={t.endLead} band={art.endBandPricing} />
        </main>
        <SiteFooter locale={locale} />
      </div>
    </Base>
  )
}
