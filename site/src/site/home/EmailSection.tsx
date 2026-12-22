import { docsPath, type Locale } from "#app/lib/routes"
import * as art from "#app/site/art"
import { fill, type Ctx } from "#app/site/ctx"
import More from "#app/site/More"
import Svg from "#app/site/Svg"
import Tabs from "#app/site/Tabs"

const papers = [
  {
    id: "mail",
    shape: "",
    c: "#257de0",
    l: "K",
    who: "Ozan Erdem",
    product: "Kuzey Bulut",
    time: "09:52",
    at: "13:34",
  },
  {
    id: "chat",
    shape: "chat",
    c: "#f2a600",
    l: "K",
    who: "Merve Aydoğan",
    product: "Kumsal Rezervasyon",
    time: "06:38",
    at: "13:36",
  },
  { id: "app", shape: "", c: "#f47230", l: "S", who: "Hüseyin Aslan", product: "Sefer", time: "13:21", at: "13:49" },
] as const

export default function EmailSection({ ctx, locale }: { ctx: Ctx; locale: Locale }) {
  const { c } = ctx
  const e = c.email
  return (
    <section className="sec" id="email">
      <div className="wrap split">
        <div>
          <p className="kick">
            <Svg html={art.iconMail} /> {e.kick}
          </p>
          <h2 className="h2">{e.title}</h2>
          <p className="lead" style={{ marginTop: 22 }}>
            {e.lead}
          </p>
          <ul className="facts">
            <li>
              <Svg html={art.iconMail} />
              <span>
                <b>{e.ownB}</b> {fill(e.own, "destek@kuzeyyazilim.com")}
              </span>
            </li>
            <li>
              <Svg html={art.iconMail} />
              <span>
                <b>{e.teamB}</b> {e.team}
              </span>
            </li>
            <li>
              <Svg html={art.check} />
              <span>
                <b>{e.checkB}</b> {e.check}
                <span className="pm4">
                  {["SPF", "DKIM", "DMARC", "MX"].map((k) => (
                    <Svg key={k} html={art.texts(art.postmark, [k, "✓", e.passed])} />
                  ))}
                </span>
              </span>
            </li>
          </ul>
          <p style={{ marginTop: 28 }}>
            <More href={docsPath("email/")[locale]}>{e.guide}</More>
          </p>
        </div>
        <div>
          <Tabs
            name="paper"
            label={e.switch}
            className="pswitch"
            value="mail"
            items={[
              ["mail", c.hero.email],
              ["chat", c.hero.chat],
              ["app", c.hero.inApp],
            ]}
          />
          {papers.map((p) => {
            const t = e.papers[p.id]
            return (
              <div key={p.id} className="papers" data-for="paper" data-when={p.id} hidden={p.id !== "mail"}>
                <div className={`sheet letter ${p.shape}`}>
                  <p className="who">
                    <span className="st" style={{ ["--c" as string]: p.c }}>
                      <span>{p.l}</span>
                    </span>
                    <span>
                      <b>{p.who}</b> · {[p.product, t.channel, p.time].join(" · ")}
                    </span>
                  </p>
                  <p>{t.msg}</p>
                </div>
                <div className="sheet note">
                  <p className="who" style={{ color: "#6b5a12" }}>
                    <b style={{ color: "#4a3d06" }}>Deniz Aksoy</b> · {e.noteBy}
                  </p>
                  <p>{t.note}</p>
                </div>
                <div className="sheet draft">
                  <p className="who" style={{ color: "#6a7686" }}>
                    <b style={{ color: "#465264" }}>{e.draftBy}</b> · {e.reviewing}
                  </p>
                  <p>{t.draft}</p>
                </div>
                <div className="sheet reply">
                  <span className="pm">
                    <Svg html={art.texts(art.sentMark, [t.stamp, e.sentStamp, p.at])} />
                  </span>
                  <p className="who" style={{ color: "#8a4a2a" }}>
                    <b style={{ color: "#5c2208" }}>Elif Kaya</b> · {e.reply}
                  </p>
                  <p>{t.reply}</p>
                  <p className="via">{t.via}</p>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
