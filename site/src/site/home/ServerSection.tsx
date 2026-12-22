import { bcp47, docsPath, languageName, locales, type Locale } from "#app/lib/routes"
import CodeBox from "#app/site/CodeBox"
import { site } from "#app/site/config"
import { fill, type Ctx } from "#app/site/ctx"
import More from "#app/site/More"
import Tabs from "#app/site/Tabs"

const palette = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#53399c", "#0f5f69", "#b4430f"]

const snippets = [
  {
    id: "compose",
    file: "Terminal · Docker Compose",
    code: `# compose.yaml: postgres:18 and ${site.image}\ndocker run --rm ${site.image} vapid-keys >> .env\ndocker compose up -d\ncurl -s http://127.0.0.1:8080/readyz     # {"status":"ok"}\n\ndocker compose exec yuva /yuva bootstrap \\\n  --email elif@kuzeyyazilim.com --workspace "Kuzey Yazılım" --name "Elif Kaya"`,
  },
  {
    id: "helm",
    file: "Terminal · Kubernetes",
    code: `# Postgres 16 or later; the database URL and the master key in a Secret\nhelm install yuva ${site.chart} \\\n  --version ${site.version} -n yuva -f values.yaml`,
  },
]

export default function ServerSection({ ctx, locale }: { ctx: Ctx; locale: Locale }) {
  const { m, s } = ctx
  const t = m.server
  const names = new Intl.DisplayNames([bcp47[locale]], { type: "language" })
  const nameOf = (l: string) => names.of(bcp47[l as Locale]) ?? languageName(l as Locale)
  return (
    <section className="sec dark" id="server">
      <div className="wrap sv">
        <div>
          <p className="kick">{t.kick}</p>
          <h2 className="h2">{t.title}</h2>
          <p className="lead" style={{ marginTop: 20 }}>
            {t.lead}
          </p>
          <Tabs
            name="sv"
            label={t.path}
            value="compose"
            style={{ marginTop: 32 }}
            items={[
              ["compose", "Docker Compose"],
              ["helm", "Helm"],
            ]}
          />
          <CodeBox
            name="sv"
            items={snippets}
            value="compose"
            copyLabel={s.copy}
            copiedLabel={s.copied}
            style={{ marginTop: 14 }}
          />
          <p className="sm-t" style={{ marginTop: 12 }}>
            {t.beta}
          </p>
          <p style={{ marginTop: 24 }}>
            <More href={docsPath("install/")[locale]}>{t.guide}</More>
          </p>
        </div>
        <div id="languages">
          <p className="sm-t" style={{ fontSize: 16, color: "#c4ccd6" }}>
            {fill(t.langs, String(site.languages))}
          </p>
          <div className="lsheet" role="group" aria-label={t.languages} data-pick="lang" style={{ marginTop: 16 }}>
            {locales.map((l, i) => (
              <button
                key={l}
                type="button"
                className="lst"
                style={{ ["--c" as string]: palette[i % palette.length] }}
                aria-pressed={l === locale}
                aria-label={nameOf(l)}
                data-value={l}
              >
                {l}
              </button>
            ))}
          </div>
          <p className="lcap" aria-live="polite">
            <b data-lang-code="">{locale}</b>
            <span data-lang-name="">{nameOf(locale)}</span>
          </p>
        </div>
      </div>
    </section>
  )
}
