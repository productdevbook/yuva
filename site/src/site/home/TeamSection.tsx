import { site } from "#app/site/config"
import { fill, type Ctx } from "#app/site/ctx"

const steps: [string, string, string | null][] = [
  ["09:52", "#257de0", null],
  ["09:52", "#b4430f", '{"trigger": "conversation_created",\n "actions": [{"type": "add_labels", …}]}'],
  ["09:52", "#53399c", '{"assignment_mode": "least_open",\n "assignment_cap": 20}'],
  ["09:52", "#9a5b00", '{"first_reply_minutes": 240,\n "warn_minutes": 15}'],
  ["09:53", "#1c2430", null],
  ["13:30", "#c2a43a", null],
  ["13:34", "#16803c", "sla_state: met"],
  [
    "13:34",
    "#0f5f69",
    "POST https://api.kuzeyyazilim.com/yuva/webhook\nwebhook-id, webhook-timestamp, webhook-signature",
  ],
  ["13:40", "#1f4e96", '{"key": "product_area", "type": "select",\n "required_on_close": true}'],
]

export default function TeamSection({ ctx }: { ctx: Ctx }) {
  const { m, day, num } = ctx
  const t = m.team
  const first = 2
  return (
    <section className="sec grey" id="team">
      <div className="wrap">
        <p className="kick">{t.kick}</p>
        <h2 className="h2">{t.title}</h2>
        <p className="lead" style={{ marginTop: 18 }}>
          {t.lead}
        </p>
        <div className="tw">
          <div className="rslip">
            <div className="hd2">
              <b>{t.slip}</b>
              <span>Kuzey Bulut · {day("2026-12-22")}</span>
            </div>
            <div data-pick="step">
              {steps.map(([time, color], i) => (
                <button
                  key={i}
                  type="button"
                  className="stp"
                  aria-pressed={i === first}
                  data-value={String(i)}
                  style={{ ["--c" as string]: color }}
                >
                  <span className="t">{time}</span>
                  <span className="dot"></span>
                  <span>
                    <b>{t.steps[i]!.h}</b>
                    <span className="d">{t.steps[i]!.d}</span>
                  </span>
                </button>
              ))}
            </div>
            {steps.map(([, , code], i) => (
              <div
                key={i}
                className="det"
                aria-live="polite"
                data-for="step"
                data-when={String(i)}
                hidden={i !== first}
              >
                <p>{t.steps[i]!.p}</p>
                <pre className="mono" dir="ltr">
                  {code ?? ("code" in t.steps[i]! ? t.steps[i]!.code : "")}
                </pre>
              </div>
            ))}
          </div>
          <div>
            <h3 className="h3">{t.devTitle}</h3>
            <ul className="devl" style={{ marginTop: 16 }}>
              {t.dev.map(([b, text], i) => (
                <li key={b}>
                  <b>{b}</b>
                  <span>
                    {i === 1
                      ? fill(text, num(site.limits.webhookSeconds))
                      : i === 5
                        ? fill(text, num(site.limits.reportMonths))
                        : text}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  )
}
