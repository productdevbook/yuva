import { clsx } from "clsx"
import { aiCopy, SERVER_TOKEN } from "#app/copy/ai"
import { i18nFor } from "#app/i18n"
import Base from "#app/shell/Base"
import { ai, APP_URL, docsPath, type Locale } from "#app/lib/routes"
import { Icon } from "@hamur/icon/react"
import { useHead } from "@hamur/adapter-react"
import script from "./AiView.script.ts?script"

interface Props {
  locale: Locale
}

export default function AiView({ locale }: Props) {
  const t = aiCopy(i18nFor(locale))
  const fill = (s: string) => s.replaceAll(SERVER_TOKEN, APP_URL)
  const first = t.assistants[0]!
  const card = "min-w-0 rounded-3xl border border-night-rule bg-night-sheet p-5 sm:p-8"
  const step =
    "flex size-8 shrink-0 items-center justify-center rounded-full bg-glow font-mono text-sm font-semibold text-night"
  const pill =
    "inline-flex cursor-pointer select-none items-center gap-2 rounded-full border border-night-rule px-4 py-2 text-sm text-night-soft transition-colors hover:text-night-ink has-checked:border-glow has-checked:bg-glow/10 has-checked:text-night-ink has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-glow"
  const copyBtn =
    "shrink-0 rounded-full border border-night-rule px-3 py-1 text-xs font-medium text-night-soft transition-colors hover:border-glow hover:text-night-ink"
  useHead({ script: [script] })
  return (
    <Base locale={locale} title={t.meta.title} description={t.meta.description} paths={ai}>
      <div className="relative isolate overflow-hidden bg-night text-night-ink">
        <div
          className="pointer-events-none absolute inset-x-0 -top-40 -z-10 h-[34rem] bg-[radial-gradient(60%_60%_at_50%_0%,rgb(255_176_143/0.28),transparent_70%)]"
          aria-hidden="true"
        ></div>
        <div className="mx-auto max-w-5xl px-5 pt-20 pb-24 sm:px-8 sm:pt-28">
          <header className="max-w-3xl">
            <p className="inline-flex items-center gap-2 rounded-full border border-night-rule px-3 py-1 text-sm text-night-soft">
              <Icon name="lucide:sparkles" className="size-4 shrink-0 text-glow" />
              {t.kicker}
            </p>
            <h1 className="mt-6 text-[clamp(2.4rem,1.3rem+3.6vw,4.2rem)] leading-[1.04] font-semibold tracking-[-0.035em]">
              {t.title}
              <span className="block text-glow">{t.titleAccent}</span>
            </h1>
            <p className="mt-6 max-w-2xl text-lg leading-relaxed text-pretty text-night-soft">{t.lead}</p>
          </header>

          <form className="mt-14 grid grid-cols-1 gap-6" data-ai="">
            <section className={card} aria-labelledby="ai-server">
              <h2 id="ai-server" className="text-sm font-medium text-night-soft">
                {t.server.label}
              </h2>
              <div className="mt-4 flex flex-wrap gap-2" role="radiogroup" aria-labelledby="ai-server">
                <label className={pill}>
                  <input type="radio" name="server" value="hosted" className="sr-only" defaultChecked />
                  {t.server.hosted} <span className="font-mono text-xs opacity-70">app.useyuva.com</span>
                </label>
                <label className={pill}>
                  <input type="radio" name="server" value="own" className="sr-only" />
                  {t.server.own}
                </label>
              </div>
              <div className="mt-4 hidden" data-own="">
                <input
                  type="url"
                  inputMode="url"
                  autoComplete="url"
                  spellCheck="false"
                  placeholder={t.server.placeholder}
                  aria-label={t.server.own}
                  className="w-full rounded-xl border border-night-rule bg-night px-4 py-3 font-mono text-sm text-night-ink outline-none placeholder:text-night-soft/60 focus:border-glow"
                  data-server=""
                />
                <p className="mt-2 text-xs text-night-soft">{t.server.hint}</p>
              </div>
            </section>

            <section className={card} aria-labelledby="ai-pick">
              <div className="flex items-center gap-3">
                <span className={step}>1</span>
                <h2 id="ai-pick" className="text-xl font-semibold">
                  {t.pick}
                </h2>
              </div>
              <div className="mt-5 flex flex-wrap gap-2" role="radiogroup" aria-labelledby="ai-pick">
                {t.assistants.map((a) => (
                  <label key={a.id} className={pill}>
                    <input
                      type="radio"
                      name="assistant"
                      value={a.id}
                      className="sr-only"
                      defaultChecked={a.id === first.id}
                    />
                    {a.name}
                  </label>
                ))}
              </div>
            </section>

            <section className={card} aria-labelledby="ai-connect">
              <div className="flex items-center gap-3">
                <span className={step}>2</span>
                <h2 id="ai-connect" className="text-xl font-semibold">
                  {t.connect}
                </h2>
              </div>
              {t.assistants.map((a) => (
                <ol
                  key={a.id}
                  className={clsx("mt-5 grid grid-cols-1 gap-4", a.id !== first.id && "hidden")}
                  data-panel={a.id}
                >
                  {a.steps.map((s) => (
                    <li key={s.text} className="grid min-w-0 grid-cols-1 gap-2">
                      <p className="text-night-soft">{s.text}</p>
                      {s.code && (
                        <div className="flex min-w-0 items-start gap-3 rounded-2xl border border-night-rule bg-night p-4">
                          <pre
                            className="m-0 min-w-0 flex-1 overflow-x-auto font-mono text-[0.85rem] leading-relaxed text-night-ink"
                            data-template={s.code}
                          >
                            {fill(s.code)}
                          </pre>
                          <button type="button" className={copyBtn} data-copy-from="" data-done={t.copied}>
                            {t.copy}
                          </button>
                        </div>
                      )}
                    </li>
                  ))}
                  {a.note && <li className="text-sm text-night-soft">{a.note}</li>}
                </ol>
              ))}
            </section>

            <section className={card} aria-labelledby="ai-say">
              <div className="flex items-center gap-3">
                <span className={step}>3</span>
                <h2 id="ai-say" className="text-xl font-semibold">
                  {t.say}
                </h2>
              </div>
              <p className="mt-3 text-night-soft">{t.sayLead}</p>
              {t.assistants.map(
                (a) =>
                  a.say && (
                    <div key={a.id} className={clsx("mt-5", a.id !== first.id && "hidden")} data-panel={a.id}>
                      <div className="flex min-w-0 items-center gap-3 rounded-2xl border border-glow/40 bg-night p-4">
                        <pre className="m-0 min-w-0 flex-1 overflow-x-auto font-mono text-base text-glow">{a.say}</pre>
                        <button type="button" className={copyBtn} data-copy-from="" data-done={t.copied}>
                          {t.copy}
                        </button>
                      </div>
                      <p className="mt-4 text-sm text-night-soft">{t.orSentence}</p>
                    </div>
                  )
              )}
              <div className="mt-4 flex items-start gap-3 rounded-2xl border border-night-rule bg-night p-5">
                <p className="min-w-0 flex-1 text-lg leading-relaxed text-pretty" data-sentence="">
                  {t.sentence}
                </p>
                <button type="button" className={copyBtn} data-copy-from="[data-sentence]" data-done={t.copied}>
                  {t.copy}
                </button>
              </div>
              <h3 className="mt-8 text-sm font-medium text-night-soft">{t.moreTitle}</h3>
              <ul className="mt-3 flex flex-wrap gap-2">
                {t.more.map((m) => (
                  <li key={m}>
                    <button
                      type="button"
                      className="rounded-full border border-night-rule px-4 py-2 text-start text-sm text-night-ink transition-colors hover:border-glow"
                      data-copy={m}
                      data-done={t.copied}
                    >
                      {m}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          </form>

          <div className="mt-16 grid grid-cols-1 gap-6 md:grid-cols-2">
            <section aria-labelledby="ai-flow">
              <h2 id="ai-flow" className="text-xl font-semibold">
                {t.flowTitle}
              </h2>
              <ol className="mt-5 grid gap-4">
                {t.flow.map((f, i) => (
                  <li key={f} className="flex gap-3">
                    <span className="mt-0.5 font-mono text-sm text-glow">{String(i + 1).padStart(2, "0")}</span>
                    <span className="text-night-soft">{f}</span>
                  </li>
                ))}
              </ol>
            </section>
            <section aria-labelledby="ai-safety">
              <h2 id="ai-safety" className="text-xl font-semibold">
                {t.safetyTitle}
              </h2>
              <ul className="mt-5 grid gap-4">
                {t.safety.map((s) => (
                  <li key={s} className="flex gap-3">
                    <span className="mt-2 size-1.5 shrink-0 rounded-full bg-glow" aria-hidden="true"></span>
                    <span className="text-night-soft">{s}</span>
                  </li>
                ))}
              </ul>
              <a
                href={docsPath("mcp/")[locale]}
                className="mt-6 inline-flex items-center gap-2 font-medium text-night-ink underline decoration-night-rule underline-offset-4 hover:decoration-glow"
              >
                {t.guide} →
              </a>
            </section>
          </div>
        </div>
      </div>
    </Base>
  )
}
