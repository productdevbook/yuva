import { docsPath, type Locale } from "#app/lib/routes"
import { check } from "#app/site/art"
import { fill, type Ctx } from "#app/site/ctx"
import More from "#app/site/More"
import Svg from "#app/site/Svg"
import Tabs from "#app/site/Tabs"

const days = ["2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20", "2026-12-21"]
const visits = {
  web: [2410, 2630, 2580, 2290, 1320, 1180, 2560],
  ios: [520, 560, 540, 510, 430, 410, 540],
  android: [230, 250, 240, 220, 190, 180, 240],
}
const support = [41, 46, 39, 37, 18, 15, 44]
const platforms = ["all", "web", "ios", "android"] as const

export default function AnalyticsSection({ ctx, locale }: { ctx: Ctx; locale: Locale }) {
  const { c, num, day, range } = ctx
  const t = c.analytics
  const span = range(days[0]!, days[6]!)
  const values = (p: (typeof platforms)[number]) =>
    days.map((_, i) => (p === "all" ? visits.web[i]! + visits.ios[i]! + visits.android[i]! : visits[p][i]!))
  const pages: [string, number, number][] = [
    [t.paths.checkout, 1940, 27],
    [t.paths.docs, 2880, 31],
    [t.paths.pricing, 3210, 22],
    ["/blog", 2300, 3],
  ]
  return (
    <section className="sec" id="analytics">
      <div className="wrap an">
        <div className="chart" data-state="sup" data-v="on">
          <div className="chd">
            <div>
              <b>{t.site}</b>
              <p className="sm-t">{fill(t.daily, span)}</p>
              {platforms.map((p) => (
                <p key={p} className="big num" data-for="plat" data-when={p} hidden={p !== "all"}>
                  {fill(t.total, num(values(p).reduce((a, b) => a + b, 0)))}
                </p>
              ))}
            </div>
            <Tabs
              name="plat"
              label={t.platform}
              value="all"
              items={[
                ["all", t.all],
                ["web", "Web"],
                ["ios", "iOS"],
                ["android", "Android"],
              ]}
            />
          </div>
          {platforms.map((p) => {
            const vals = values(p)
            const max = p === "all" || p === "web" ? 4000 : 800
            return (
              <div key={p} data-for="plat" data-when={p} hidden={p !== "all"}>
                <svg className="c" viewBox="0 0 640 230" role="img" aria-label={fill(t.chart, span)}>
                  <line x1="0" y1="200" x2="640" y2="200" stroke="#c9d0d9" strokeWidth="1.5"></line>
                  <line x1="0" y1="100" x2="640" y2="100" stroke="#eef0f3" strokeWidth="1"></line>
                  <text x="0" y="94" fontFamily="Inter,system-ui,sans-serif" fontSize="11" fill="#6a7686">
                    {num(max / 2)}
                  </text>
                  {vals.map((v, i) => {
                    const h = Math.round((v / max) * 190)
                    const x = 74 + i * 84
                    return (
                      <g key={days[i]}>
                        <rect x={48 + i * 84} y={200 - h} width="52" height={h} rx="3" fill="#0f5f69"></rect>
                        <text
                          x={x}
                          y="220"
                          textAnchor="middle"
                          fontFamily="Inter,system-ui,sans-serif"
                          fontSize="12"
                          fill="#465264"
                        >
                          {day(days[i]!, { weekday: "short", day: "numeric" })}
                        </text>
                        <g className="sup">
                          <circle
                            cx={x}
                            cy={200 - support[i]! * 3.6}
                            r="5"
                            fill="#b4430f"
                            stroke="#fff"
                            strokeWidth="2"
                          ></circle>
                          <text
                            x={x}
                            y={188 - support[i]! * 3.6}
                            textAnchor="middle"
                            fontFamily="Inter,system-ui,sans-serif"
                            fontSize="11.5"
                            fontWeight="700"
                            fill="#b4430f"
                            stroke="#fff"
                            strokeWidth="4"
                            strokeLinejoin="round"
                            paintOrder="stroke"
                          >
                            {num(support[i]!)}
                          </text>
                        </g>
                      </g>
                    )
                  })}
                </svg>
              </div>
            )
          })}
          <button type="button" className="tg" aria-pressed="true" data-toggle="sup">
            <span className="bx">
              <Svg html={check} />
            </span>
            {t.support}
          </button>
          <div className="pages">
            <p className="pr h">
              <span>{t.page}</span>
              <span>{t.views}</span>
              <span>{t.conversations}</span>
              <span>{fill(t.per, num(1000))}</span>
            </p>
            {pages.map(([path, v, n]) => {
              const r = (n / v) * 1000
              return (
                <p key={path} className="pr">
                  <span className="mono">{path}</span>
                  <span className="num">{num(v)}</span>
                  <span className="num">{num(n)}</span>
                  <span className="num">
                    <i className="bar" style={{ width: Math.round(r * 5) }}></i>
                    {num(r, 1)}
                  </span>
                </p>
              )
            })}
          </div>
        </div>
        <div>
          <p className="kick">{t.kick}</p>
          <h2 className="h2">{t.title}</h2>
          <p className="lead" style={{ marginTop: 20 }}>
            {t.lead}
          </p>
          <div className="dt">
            <h4>{t.does}</h4>
            <h4>{t.doesNot}</h4>
            {t.rows.map(([yes, no]) => (
              <Pair key={yes} yes={yes!} no={no!} />
            ))}
          </div>
          <p style={{ marginTop: 28 }}>
            <More href={docsPath("analytics/")[locale]}>{t.guide}</More>
          </p>
        </div>
      </div>
    </section>
  )
}

function Pair({ yes, no }: { yes: string; no: string }) {
  return (
    <>
      <p>{yes}</p>
      <p className="n">{no}</p>
    </>
  )
}
