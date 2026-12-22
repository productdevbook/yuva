import { docsPath, templates, type Locale } from "#app/lib/routes"
import * as art from "#app/site/art"
import { site } from "#app/site/config"
import { fill, type Ctx } from "#app/site/ctx"
import More from "#app/site/More"
import Svg from "#app/site/Svg"

const kinds = [
  ["newsletter", "#1f4e96"],
  ["product", "#b4430f"],
  ["announcement", "#53399c"],
  ["welcome", "#1c6a45"],
  ["event", "#0f5f69"],
  ["digest", "#8a330c"],
] as const

export default function NewsSection({ ctx, locale }: { ctx: Ctx; locale: Locale }) {
  const { c, num, day } = ctx
  const t = c.news
  return (
    <section className="sec wall blue" id="newsletters">
      <div className="wrap">
        <p className="kick">{t.kick}</p>
        <h2 className="h2">{t.title}</h2>
        <p className="lead" style={{ marginTop: 18 }}>
          {t.lead}
        </p>
        <div className="tpls" role="group" aria-label={t.templates} data-pick="tpl">
          <Svg html={art.tplBand} />
          {kinds.map(([id, color]) => (
            <button
              key={id}
              type="button"
              className="tp"
              aria-pressed={id === "newsletter"}
              data-value={id}
              style={{ ["--c" as string]: color }}
            >
              <span className="sw"></span>
              <b>{t.tpl[id].n}</b>
            </button>
          ))}
        </div>
        <div className="bc">
          <div>
            {kinds.map(([id, color]) => {
              const x = t.tpl[id]
              return (
                <div
                  key={id}
                  className="mailp"
                  style={{ ["--c" as string]: color }}
                  data-for="tpl"
                  data-when={id}
                  hidden={id !== "newsletter"}
                >
                  <div className="mh">
                    <span>
                      <b>Kuzey Yazılım</b> &lt;haber@kuzeyyazilim.com&gt;
                    </span>
                    <span>{fill(t.subject, x.subject)}</span>
                  </div>
                  <div className="bn">{x.band}</div>
                  <div className="bd">
                    <h3>{x.h}</h3>
                    <div className="ln" style={{ width: "92%" }}></div>
                    <div className="ln" style={{ width: "84%" }}></div>
                    <div className="ln" style={{ width: "60%" }}></div>
                    <span className="cta">{x.cta}</span>
                  </div>
                  <div className="ft">{t.footer}</div>
                </div>
              )
            })}
          </div>
          <div>
            <div className="rv">
              <h3>{t.review}</h3>
              <ul>
                <li>
                  <span>{t.list}</span>
                  <b>{fill(t.listValue, num(1248))}</b>
                </li>
                <li>
                  <span>{t.identity}</span>
                  <b className="g">{t.ok}</b>
                </li>
                <li>
                  <span>{t.dkim}</span>
                  <b className="g">{t.ok}</b>
                </li>
                <li>
                  <span>{t.unsub}</span>
                  <b className="g">{t.ok}</b>
                </li>
                <li>
                  <span>{t.pace}</span>
                  <b>{fill(t.paceValue, num(site.limits.broadcastPerSecond))}</b>
                </li>
              </ul>
              <p className="k" style={{ marginTop: 18, fontSize: 13, fontWeight: 650, color: "var(--soft)" }}>
                {fill(t.after, day("2026-12-15"))}
              </p>
              <div className="sent">
                {(
                  [
                    [1248, t.sent],
                    [312, t.clicked],
                    [6, t.left],
                    [14, t.replied],
                  ] as const
                ).map(([v, label]) => (
                  <div key={label}>
                    <b>{num(v)}</b>
                    <span>{label}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="bfacts">
              {t.facts.map((f) => (
                <p key={f}>{f}</p>
              ))}
            </div>
            <p style={{ marginTop: 24, display: "flex", gap: 24, flexWrap: "wrap" }}>
              <More href={docsPath("broadcasts/")[locale]}>{t.guide}</More>
              <More href={templates[locale]}>{t.gallery}</More>
            </p>
          </div>
        </div>
      </div>
    </section>
  )
}
