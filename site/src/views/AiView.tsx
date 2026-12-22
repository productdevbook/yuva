import { aiCopy } from "#app/copy/ai"
import { i18nFor } from "#app/i18n"
import { ai, type Locale } from "#app/lib/routes"
import Base from "#app/shell/Base"
import * as art from "#app/site/art"
import { clients } from "#app/site/clients"
import CodeBox from "#app/site/CodeBox"
import { site } from "#app/site/config"
import { copyFor, fill, slot } from "#app/site/ctx"
import EndStrip from "#app/site/EndStrip"
import { clientNotes } from "#app/site/home/McpSection"
import SiteFooter from "#app/site/SiteFooter"
import SiteHeader from "#app/site/SiteHeader"
import Svg from "#app/site/Svg"
import Tabs from "#app/site/Tabs"
import "#app/styles/site/ai.css"

export default function AiView({ locale }: { locale: Locale }) {
  const ctx = copyFor(locale)
  const { s, num } = ctx
  const t = aiCopy(i18nFor(locale))
  const notes = clientNotes(ctx)
  const first = t.questions[0]!.id
  const limitBody = (i: number, text: string) =>
    i === 0
      ? slot(text, <span className="mono">customer_content</span>)
      : i === 2
        ? fill(text, num(site.limits.refreshDays))
        : i === 4
          ? slot(text, <span className="mono">YUVA_MCP=off</span>)
          : i === 5
            ? slot(text, <span className="mono">{site.registry}</span>)
            : text
  return (
    <Base locale={locale} title={t.meta.title} description={t.meta.description} paths={ai} shell>
      <div className="s s-ai">
        <main id="main">
          <section className="wall purple mhero">
            <SiteHeader locale={locale} paths={ai} current="ai" />
            <div className="wrap top">
              <div>
                <p className="kick">{t.kick}</p>
                <h1 className="h1 mh1">{t.title}</h1>
                <p className="lead" style={{ marginTop: 18 }}>
                  {t.lead}
                </p>
                <div className="qs" role="group" aria-label={t.pick} data-pick="q">
                  {t.questions.map((q) => (
                    <button key={q.id} type="button" className="q" aria-pressed={q.id === first} data-value={q.id}>
                      <Svg html={art.iconChat} />
                      <span>{q.short}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div aria-live="polite">
                {t.questions.map((q) => (
                  <div key={q.id} className="conv" data-for="q" data-when={q.id} hidden={q.id !== first}>
                    <div className="bub me">
                      <small>Deniz Aksoy · {s.company}</small>
                      {q.q}
                    </div>
                    <div className="bub">
                      <small>{t.connected}</small>
                      {q.text}
                      <div className="calls">
                        {q.calls.map((c) => (
                          <span key={c} className="mono">
                            {c}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="mfoot">
              <div className="wrap">
                <span>{t.foot}</span>
              </div>
            </div>
          </section>
          <section className="sec">
            <div className="wrap">
              <h2 className="h2">{t.stepsTitle}</h2>
              <div className="steps3">
                <div>
                  <h3 className="h3">{t.step1}</h3>
                  <p>
                    <b>{t.oauthB}</b> {t.oauth} <b>{t.keyB}</b> {t.key}
                  </p>
                </div>
                <div>
                  <h3 className="h3">{t.step2}</h3>
                  <Tabs
                    name="client"
                    label={t.assistant}
                    value="cc"
                    style={{ marginTop: 14 }}
                    items={clients.map((x) => [x.id, x.name])}
                  />
                  <CodeBox name="client" items={[...clients]} value="cc" copyLabel={s.copy} copiedLabel={s.copied} />
                  {clients.map((x) => (
                    <p key={x.id} data-for="client" data-when={x.id} hidden={x.id !== "cc"}>
                      {notes[x.id]}
                    </p>
                  ))}
                </div>
                <div>
                  <h3 className="h3">{t.step3}</h3>
                  <p>{slot(t.step3p, <span className="mono">init</span>)}</p>
                </div>
              </div>
            </div>
          </section>
          <section className="sec grey">
            <div className="wrap">
              <h2 className="h2">{t.doesTitle}</h2>
              <div className="cc2">
                <div>
                  <h3 className="h3">
                    <Svg html={art.check} /> {t.does}
                  </h3>
                  <ul>
                    {t.doesList.map((x, i) => (
                      <li key={x}>{i === 1 ? fill(x, num(site.limits.helpCards)) : x}</li>
                    ))}
                  </ul>
                </div>
                <div className="no">
                  <h3 className="h3">
                    <Svg html={art.cross} /> {t.doesNot}
                  </h3>
                  <ul>
                    {t.doesNotList.map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </section>
          <section className="sec dark">
            <div className="wrap">
              <h2 className="h2">{t.limitsTitle}</h2>
              <div className="lim">
                {t.limits.map(([b, text], i) => (
                  <p key={b}>
                    <b>{i === 1 ? fill(b, num(site.limits.mcpPerMinute)) : b}</b> {limitBody(i, text)}
                  </p>
                ))}
              </div>
            </div>
          </section>
          <section className="sec">
            <div className="wrap">
              <h2 className="h2">{t.promptsTitle}</h2>
              <p className="lead" style={{ marginTop: 16 }}>
                {t.promptsLead}
              </p>
              <ul className="prm">
                {t.prompts.map(([name, text]) => (
                  <li key={name}>
                    <code className="mono">{name}</code>
                    <span>{text}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>
          <EndStrip locale={locale} title={t.endTitle} lead={t.endLead} band={art.endBandAi} />
        </main>
        <SiteFooter locale={locale} />
      </div>
    </Base>
  )
}
