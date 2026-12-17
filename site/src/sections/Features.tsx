import type { HomeCopy } from "#app/copy/home"

interface Props {
  t: HomeCopy
}

export default function Features({ t }: Props) {
  const byId = Object.fromEntries(t.features.items.map((f) => [f.id, f]))
  const rows = t.features.items.filter((f) => !["inbox", "channels", "developers", "self-hosting"].includes(f.id))
  const developers = byId["developers"]!
  const selfHosting = byId["self-hosting"]!
  const h2 = "mt-[72px] mb-2 scroll-mt-6 text-[22px] leading-7 font-semibold tracking-[-0.01em]"
  const lead = "mb-5 max-w-[680px] text-[15px] leading-6 text-ink-soft"
  const more = "text-sm font-medium text-ink underline-offset-4 hover:underline"
  return (
    <>
      <section aria-labelledby="channels">
        <h2 id="channels" className={h2}>
          {t.channels.title}
        </h2>
        <p className={lead}>{t.channels.lead}</p>
        <ul className="grid [grid-template-columns:repeat(auto-fit,minmax(200px,1fr))] overflow-hidden rounded-[10px] border border-rule">
          {t.channels.cells.map((c) => (
            <li key={c.href} className="-me-px -mb-px border-e border-b border-rule-soft">
              <a className="flex h-full flex-col gap-2 p-[18px] hover:bg-paper-deep" href={c.href}>
                <span className="text-[15px] font-semibold">{c.name}</span>
                <code className="font-mono text-xs text-brand" dir="ltr">
                  {c.code}
                </code>
                <span className="text-[13px] leading-[19px] text-ink-soft">{c.text}</span>
              </a>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="parts">
        <h2 id="parts" className={h2}>
          {t.parts.title}
        </h2>
        <p className={lead}>{t.parts.lead}</p>
        <div className="border-t border-rule-soft">
          {rows.map((f) => (
            <div
              key={f.id}
              id={f.id}
              className="flex scroll-mt-6 flex-wrap gap-x-6 gap-y-1.5 border-b border-rule-soft py-[18px]"
            >
              <h3 className="flex-[0_0_200px] text-[15px] font-semibold">{f.title}</h3>
              <p className="flex-[1_1_320px] text-[15px] leading-6 text-ink-soft">
                {f.body}{" "}
                <a className={more} href={f.href}>
                  {f.link ?? t.features.guide} →
                </a>
              </p>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="developers">
        <h2 id="developers" className={h2}>
          {developers.title}
        </h2>
        <p className={lead}>{developers.body}</p>
        <div className="overflow-hidden rounded-[10px] border border-rule">
          <div className="flex h-10 items-center gap-4 border-b border-rule px-4 font-mono text-[13px] text-ink">
            curl
          </div>
          <pre
            className="m-0 overflow-x-auto bg-paper-deep px-[18px] py-4 font-mono text-[13px] leading-[21px]"
            dir="ltr"
          >
            {t.build.curl}
          </pre>
        </div>
        <dl className="mt-4 grid [grid-template-columns:repeat(auto-fit,minmax(200px,1fr))] gap-x-6 gap-y-2 text-sm">
          {developers.points.map((p) => (
            <div key={p.term}>
              <dt className="font-semibold">{p.term}</dt>
              <dd className="text-ink-soft">{p.text}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4">
          <a className={more} href={developers.href}>
            {developers.link} →
          </a>
        </p>
      </section>

      <section aria-labelledby="self-hosting">
        <h2 id="self-hosting" className={h2}>
          {selfHosting.title}
        </h2>
        <p className={lead}>{selfHosting.body}</p>
        <ul className="grid [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))] gap-4">
          {selfHosting.points.map((p) => (
            <li key={p.term} className="rounded-[10px] border border-rule p-[18px]">
              <p className="text-[15px] font-semibold">{p.term}</p>
              <p className="mt-1.5 text-sm leading-[21px] text-ink-soft">{p.text}</p>
            </li>
          ))}
        </ul>
        <p className="mt-4">
          <a className={more} href={selfHosting.href}>
            {t.hero.quickStart} →
          </a>
        </p>
      </section>
    </>
  )
}
