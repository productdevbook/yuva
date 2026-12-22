import type { ReactNode } from "react"
import { appUrl, home, type Locale } from "#app/lib/routes"
import * as art from "#app/site/art"
import { site } from "#app/site/config"
import { fill, slot, type Ctx } from "#app/site/ctx"
import SiteHeader from "#app/site/SiteHeader"
import Svg from "#app/site/Svg"

type Ch = "mail" | "chat" | "app"

const products = {
  kuzey: { n: "Kuzey Bulut", c: "#257de0", l: "K" },
  sefer: { n: "Sefer", c: "#f47230", l: "S" },
  defterdar: { n: "Defterdar", c: "#00b894", l: "D" },
  kumsal: { n: "Kumsal Rezervasyon", c: "#f2a600", l: "K" },
  pusula: { n: "Pusula", c: "#ee7fac", l: "P" },
}

export default function Hero({ ctx, locale }: { ctx: Ctx; locale: Locale }) {
  const { c, s, num, upper, unit } = ctx
  const h = c.hero
  const letters: { who: string; p: keyof typeof products; ch: Ch; wait: number; sub: string; at: string }[] = [
    { who: "Merve Aydoğan", p: "kumsal", ch: "chat", wait: 412, sub: h.subjects.merve, at: "13:36" },
    { who: "Cem Yalçın", p: "sefer", ch: "mail", wait: 265, sub: h.subjects.cem, at: "13:41" },
    { who: "Ozan Erdem", p: "kuzey", ch: "mail", wait: 218, sub: h.subjects.ozan, at: "13:34" },
    {
      who: "Lukas Weber",
      p: "sefer",
      ch: "mail",
      wait: 148,
      sub: "Push-Benachrichtigungen kommen nicht an",
      at: "13:39",
    },
    { who: "Rıza Tunç", p: "defterdar", ch: "mail", wait: 96, sub: h.subjects.riza, at: "13:44" },
    { who: "Daniel Fischer", p: "pusula", ch: "chat", wait: 22, sub: h.subjects.daniel, at: "13:46" },
    { who: "Hüseyin Aslan", p: "sefer", ch: "app", wait: 9, sub: h.subjects.huseyin, at: "13:49" },
  ]
  const wait = (m: number) =>
    m >= 60 ? [unit(Math.floor(m / 60), "hour"), unit(m % 60, "minute")] : [unit(m, "minute"), ""]
  const tone = (m: number) => (m >= 360 ? "#b42318" : m >= 120 ? "#9a5b00" : "#1c2430")
  const chName = { mail: h.email, chat: h.chat, app: h.inApp }
  const icon = { mail: art.iconMail, chat: art.iconChat, app: art.iconPhone }
  const count = (ch: Ch | "all") => letters.filter((l) => ch === "all" || l.ch === ch).length
  const counter = (ch: Ch | "all") => <span data-count={ch}>{count(ch)}</span>
  const cell = (href: string, obj: string, title: string, note: ReactNode, hot = false) => (
    <a className="cell" href={href}>
      <span className="ob">
        <Svg html={obj} />
      </span>
      <span className="tx">
        <b>{title}</b>
        <i className={hot ? "hot" : undefined}>{note}</i>
      </span>
    </a>
  )
  return (
    <section className="wall hero">
      <SiteHeader locale={locale} paths={home} current="features" />
      <div className="wrap top">
        <div>
          <h1 className="h1 hh">{h.title}</h1>
          <p className="lead">{h.lead}</p>
          <div className="acts">
            <a className="btn white" href={appUrl(locale, { signup: "1" })}>
              {s.startFree}
            </a>
            <a className="btn ghost" href="#server">
              {h.selfHost}
            </a>
          </div>
          <p className="sm-t">{fill(h.small, String(site.languages))}</p>
        </div>
        <nav className="rack" id="features" aria-label={h.rack}>
          {cell("#email", art.rackMail, h.email, slot(h.waiting, counter("mail")), true)}
          {cell("#channels", art.rackChat, h.chat, slot(h.waiting, counter("chat")), true)}
          {cell("#channels", art.rackPhone, h.apps, slot(h.waiting, counter("app")), true)}
          {cell("#mcp", art.rackMcp, h.mcp, h.mcpNote)}
          {cell("#newsletters", art.rackNews, h.news, fill(h.subscribers, num(1248)))}
          {cell("#analytics", art.rackAnalytics, h.analytics, fill(h.visitors, num(3340)))}
          {cell("#migration", art.rackMigration, h.migration, fill(h.fromZendesk, num(4310)))}
          {cell("#pages", art.rackStatus, h.pages, h.resolved)}
          {cell("#team", art.rackTeam, h.team, h.teamNote)}
          {cell("#server", art.rackServer, h.server, h.serverNote)}
        </nav>
      </div>
      <div className="desk">
        <Svg html={art.heroBand} />
        <div className="wrap letters" data-letters="">
          {letters.map((l) => {
            const p = products[l.p]
            const w = wait(l.wait)
            const label = [l.who, p.n, chName[l.ch]].join(", ")
            const labelWait = fill(h.labelWait, w.filter(Boolean).join(" "), label)
            const labelDone = fill(h.labelDone, "", label)
            const stamp = (
              <>
                <Svg
                  className="sw-w"
                  html={art.texts(art.waitStamp, [h.waitingStamp, w[0]!, w[1]!], { fa: "14", col: tone(l.wait) })}
                />
                <Svg
                  className="sw-d"
                  html={art.texts(art.waitStamp, [upper(s.company), s.answered, l.at], { fa: "7.6", col: "#16803c" })}
                />
              </>
            )
            const st = (
              <span className="st" style={{ ["--c" as string]: p.c }}>
                <span>{p.l}</span>
              </span>
            )
            const to = (
              <span className="to">
                <b>{l.who}</b>
                <span>{l.sub}</span>
              </span>
            )
            const ok = (text: string) => (
              <span className="ok">
                <Svg html={art.check} />
                {text}
              </span>
            )
            return (
              <button
                key={l.who}
                type="button"
                className={`lt ${l.ch}`}
                aria-pressed="false"
                aria-label={labelWait}
                data-ch={l.ch}
                data-label-wait={labelWait}
                data-label-done={labelDone}
              >
                {l.ch === "app" ? (
                  <span className="scr">
                    {st}
                    {stamp}
                    {to}
                    {ok(l.at)}
                  </span>
                ) : (
                  <>
                    <span className="ch">
                      <Svg html={icon[l.ch]} />
                      {chName[l.ch]}
                    </span>
                    {st}
                    {stamp}
                    {to}
                    {ok(fill(h.sent, l.at))}
                  </>
                )}
              </button>
            )
          })}
        </div>
      </div>
      <div className="foot">
        <div className="wrap fr" role="group" aria-label={h.from} data-pick="from">
          <span className="fl">{h.from}</span>
          {(["all", "mail", "chat", "app"] as const).map((ch) => (
            <button key={ch} type="button" className="chip" aria-pressed={ch === "all"} data-value={ch}>
              {ch === "all" ? h.all : chName[ch]} <span className="k num">{counter(ch)}</span>
            </button>
          ))}
          <span className="hint">{h.hint}</span>
        </div>
      </div>
    </section>
  )
}
