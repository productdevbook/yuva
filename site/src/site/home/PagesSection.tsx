import { docsPath, type Locale } from "#app/lib/routes"
import * as art from "#app/site/art"
import { fill, type Ctx } from "#app/site/ctx"
import More from "#app/site/More"
import Svg from "#app/site/Svg"
import Tabs from "#app/site/Tabs"

const ids = ["status", "help", "docs", "news", "road"] as const
const urls = {
  status: "destek.kuzeyyazilim.com/status/kuzey",
  help: "destek.kuzeyyazilim.com/help/kuzey",
  docs: "kuzeyyazilim.com/belgeler/api-anahtarlari",
  news: "destek.kuzeyyazilim.com/whats-new/kuzey",
  road: "destek.kuzeyyazilim.com/roadmap/kuzey",
}
const guides = {
  status: "status-pages/",
  help: "help-center/",
  docs: "documentation-pages/",
  news: "whats-new/",
  road: "roadmap-board/",
}

export default function PagesSection({ ctx, locale }: { ctx: Ctx; locale: Locale }) {
  const { m, num, day } = ctx
  const t = m.pages
  const view = {
    status: (
      <>
        <h3>{t.status.h}</h3>
        <p className="ov">
          <i></i>
          {t.status.ok}
        </p>
        <div className="comp">
          {(
            [
              ["Kuzey Bulut API", t.status.outage, art.barsOutage],
              ["Sefer", t.status.last, art.barsOk],
              ["Defterdar", t.status.last, art.barsOk2],
              ["Kumsal Rezervasyon", t.status.last, art.barsOk],
            ] as const
          ).map(([n, sub, bars]) => (
            <div key={n}>
              <p className="cn">
                {n}
                <span>{sub}</span>
              </p>
              <Svg html={bars} />
            </div>
          ))}
        </div>
        <div className="inc">
          <b>{t.status.incident}</b>
          {fill(t.status.incidentBody, `${day("2026-12-22")} 13:30`)}
        </div>
      </>
    ),
    help: (
      <>
        <h3>{t.help.h}</h3>
        <div className="srch">
          ⌕ <span>{t.help.query}</span>
        </div>
        <div className="hits">
          {t.help.hits.map(([a, b]) => (
            <p key={a}>
              {a}
              <span>{b}</span>
            </p>
          ))}
        </div>
        <div className="colls">
          {t.help.colls.map(([a, n]) => (
            <div key={a}>
              {a}
              <span>{fill(t.help.articles, num(n))}</span>
            </div>
          ))}
        </div>
        <p className="gap">
          <b>{t.help.gapB}</b> {t.help.gap}
        </p>
      </>
    ),
    docs: (
      <>
        <h3>{t.docs.h}</h3>
        <p style={{ marginTop: 10, color: "var(--soft)" }}>{t.docs.sub}</p>
        <div
          className="ln"
          style={{ height: 9, borderRadius: 5, background: "#e6eaef", marginTop: 16, width: "94%" }}
        ></div>
        <div style={{ height: 9, borderRadius: 5, background: "#e6eaef", marginTop: 10, width: "80%" }}></div>
        <div className="helpful" data-rate="">
          <span>{t.docs.helpful}</span>
          <button type="button" aria-pressed="false" data-base="41">
            {t.docs.yes} · <span data-num="">{num(41)}</span>
          </button>
          <button type="button" aria-pressed="false" data-base="3">
            {t.docs.no} · <span data-num="">{num(3)}</span>
          </button>
        </div>
        <div className="thr">
          <div className="p">
            <small>{t.docs.reader}</small>
            {t.docs.question}
          </div>
          <div className="p acc">
            <small>{t.docs.accepted}</small>
            {t.docs.answer}
          </div>
        </div>
      </>
    ),
    news: (
      <>
        <h3>{t.news.h}</h3>
        <div className="ent">
          {(
            [
              ["2026-12-22", t.news.fixed, "#fdecea", "#b42318", t.news.e1],
              ["2026-12-18", t.news.added, "#e8f0fb", "#1f4e96", t.news.e2],
              ["2026-12-11", t.news.improved, "#eaf6ee", "#11612e", t.news.e3],
            ] as const
          ).map(([d, label, bg, fg, text]) => (
            <p key={d}>
              <span className="sm-t">{day(d)}</span>
              <span className="lab" style={{ background: bg, color: fg }}>
                {label}
              </span>
              <span>{text}</span>
            </p>
          ))}
        </div>
        <p className="sm-t" style={{ marginTop: 14 }}>
          {t.news.li.join(" · ")}
        </p>
      </>
    ),
    road: (
      <>
        <h3>{t.road.h}</h3>
        <div className="stg">
          {t.road.stages.map((s, i) => (
            <span key={s} className={i === 1 ? "on" : undefined}>
              {fill(s, num([9, 4, 2, 11][i]!))}
            </span>
          ))}
        </div>
        <div className="ideas">
          {(
            [
              [48, t.road.ideas[0], fill(t.road.linked, num(14))],
              [31, t.road.ideas[1], fill(t.road.linkedShort, num(6))],
              [17, t.road.ideas[2], fill(t.road.linkedShort, num(3))],
            ] as const
          ).map(([v, idea, small]) => (
            <p key={v}>
              <b className="v">
                {num(v)}
                <br />▲
              </b>
              <span>
                {idea}
                <small>{small}</small>
              </span>
            </p>
          ))}
        </div>
      </>
    ),
  }
  return (
    <section className="sec" id="pages">
      <div className="wrap">
        <p className="kick">{t.kick}</p>
        <h2 className="h2">{t.title}</h2>
        <p className="lead" style={{ marginTop: 18 }}>
          {t.lead}
        </p>
        <Tabs
          name="pub"
          label={t.page}
          value="status"
          style={{ marginTop: 36 }}
          items={ids.map((id) => [id, t[id].tab])}
        />
        {ids.map((id) => (
          <div key={id} className="pub" data-for="pub" data-when={id} hidden={id !== "status"}>
            <div className="pubf">
              <div className="bt">
                <i></i>
                <i></i>
                <i></i>
                <span>{urls[id]}</span>
              </div>
              <div className="pg">{view[id]}</div>
            </div>
            <div className="pubt">
              <h3 className="h3">{t[id].tab}</h3>
              <p>{t[id].p}</p>
              <ul>
                {t[id].li.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
              <p style={{ marginTop: 22 }}>
                <More href={docsPath(guides[id])[locale]} style={{ color: "var(--ink)" }}>
                  {t[id].link}
                </More>
              </p>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
