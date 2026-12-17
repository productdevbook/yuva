import { useHead } from "@hamur/adapter-react"
import { msg } from "@lingui/core/macro"
import { i18nFor } from "#app/i18n"
import { bcp47, home } from "#app/lib/routes"
import Base from "#app/shell/Base"
import Logo from "#app/ui/Logo"
import script from "#app/shell/not-found.script.ts?script"

export default function NotFound() {
  const en = i18nFor("en")
  const tr = i18nFor("tr")
  const title = en._(msg`Page not found`)
  useHead({ script: [script] })
  return (
    <Base locale="en" title={`${title} · Yuva`} description={title} noindex>
      <section className="mx-auto grid min-h-[calc(100svh-12rem)] max-w-6xl content-center justify-items-center px-5 py-24 text-center sm:px-8">
        <div className="w-full max-w-md rounded-3xl bg-paper-deep p-3 text-start sm:p-4" aria-hidden="true">
          <div className="overflow-hidden rounded-2xl border border-rule bg-sheet">
            <div className="flex items-center gap-3 border-b border-rule px-5 py-3.5">
              <Logo size={28} />
              <p className="text-sm font-semibold">Yuva</p>
              <span className="ms-auto rounded-full bg-brand-wash px-2.5 py-0.5 text-xs font-medium text-brand">
                {en._(msg`Undeliverable`)}
              </span>
            </div>
            <div className="px-5 py-5">
              <p className="font-mono text-xs break-all text-ink-faint" data-path="">
                /
              </p>
              <p className="mt-2 rounded-2xl rounded-ss-md bg-paper-deep px-4 py-3 text-[0.95rem]">
                {en._(
                  msg`We looked in every inbox, but this page is not here. It may have moved, or the link may be wrong.`
                )}
              </p>
            </div>
          </div>
        </div>
        <p className="mt-10 text-sm font-medium text-brand">404</p>
        <h1 className="mt-2 text-4xl font-semibold tracking-tight sm:text-5xl">{title}</h1>
        <p className="mt-3 text-lg text-ink-soft" lang={bcp47.tr}>
          {tr._(msg`Page not found`)}
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <a
            className="inline-flex h-11 items-center rounded-full bg-signal px-5 text-[0.95rem] font-medium text-white transition-colors hover:bg-signal/90"
            href={home.en}
          >
            {en._(msg`Back to the home page`)}
          </a>
          <a
            className="inline-flex h-11 items-center rounded-full border border-rule-strong px-5 text-[0.95rem] font-medium transition-colors hover:bg-paper-deep"
            href={home.tr}
            lang={bcp47.tr}
          >
            {tr._(msg`Back to the home page`)}
          </a>
        </div>
      </section>
    </Base>
  )
}
