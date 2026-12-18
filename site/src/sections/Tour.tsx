import type { HomeCopy } from "#app/copy/home"
import type { Locale } from "#app/lib/routes"
import type { Shots } from "#app/lib/shots"
import { stack } from "#app/lib/stack"
import Shot from "#app/ui/Shot"
import { useHead } from "@hamur/adapter-react"
import script from "./Tour.script.ts?script"

interface Props {
  t: HomeCopy["tour"]
  shots: Shots
  locale: Locale
}

export default function Tour({ t, shots: s, locale }: Props) {
  const panels = [
    { id: "widget", shot: s.widget },
    { id: "feedback", shot: s.feedback },
    { id: "broadcast", shot: s.broadcast },
    { id: "analytics", shot: s.analytics },
    { id: "migration", shot: s.migration },
  ] as const
  const sizes = "(min-width: 1440px) 860px, (min-width: 768px) calc(100vw - 380px), calc(100vw - 32px)"
  useHead({ script: [script] })
  return (
    <section
      id="inbox"
      className="mt-12 overflow-hidden rounded-[10px] border border-rule"
      aria-label={t.title}
      data-tabs=""
    >
      <div
        className="flex flex-wrap items-stretch gap-x-[22px] border-b border-rule px-4"
        role="tablist"
        aria-label={t.label}
      >
        {t.tabs.map((tab, i) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`tab-${tab.id}`}
            aria-controls={`panel-${tab.id}`}
            aria-selected={i === 0 ? "true" : "false"}
            tabIndex={i === 0 ? 0 : -1}
            className="-mb-px flex h-12 shrink-0 cursor-pointer items-center border-b-2 border-transparent px-0.5 text-sm font-medium whitespace-nowrap text-ink-soft hover:text-ink aria-selected:border-brand aria-selected:font-semibold aria-selected:text-ink"
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div className="bg-paper-deep bg-[radial-gradient(var(--rule-strong)_1px,transparent_1px)] [background-size:18px_18px] px-3 pt-6 pb-5 sm:px-6 sm:pt-8">
        <div className="overflow-hidden rounded-[10px] border border-rule bg-paper shadow-[0_1px_2px_rgb(0_0_0/4%)]">
          <div role="tabpanel" id="panel-inbox" aria-labelledby="tab-inbox" tabIndex={0}>
            <Shot
              light={s.thread.light}
              dark={s.thread.dark}
              alt={t.alts.inbox}
              widths={[720, 1080, 1440, 2160]}
              sizes={sizes}
              small={{ light: s.phoneThread.light, dark: s.phoneThread.dark, widths: [390, 585, 780], sizes: "300px" }}
              eager
            />
          </div>
          {panels.map((p) => (
            <div key={p.id} role="tabpanel" id={`panel-${p.id}`} aria-labelledby={`tab-${p.id}`} tabIndex={0} hidden>
              <Shot
                light={p.shot.light}
                dark={p.shot.dark}
                alt={t.alts[p.id]}
                widths={[720, 1080, 1440, 2160]}
                sizes={sizes}
              />
            </div>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-ink-soft">
          <span className="inline-flex items-center gap-[7px]">
            <span className="size-[7px] rounded-full bg-moss" aria-hidden="true"></span>
            {t.worksWith}
          </span>
          <ul className="flex flex-wrap items-center gap-1.5">
            {stack.map((item) => (
              <li key={item.name}>
                <a
                  href={item.href[locale]}
                  className="inline-flex h-7 items-center gap-1.5 rounded-md border border-rule bg-paper px-2 text-xs text-ink-2 hover:border-rule-strong hover:text-ink"
                >
                  {item.path && (
                    <svg
                      viewBox={item.viewBox ?? "0 0 24 24"}
                      className="size-3.5 shrink-0 fill-current"
                      aria-hidden="true"
                    >
                      <path d={item.path} fillRule={item.viewBox ? "evenodd" : undefined} />
                    </svg>
                  )}
                  {item.name}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}
