import type { ReactNode } from "react"
import { clsx } from "clsx"
import { docsCopy } from "#app/copy/docs"
import { headerCopy } from "#app/copy/header"
import { i18nFor } from "#app/i18n"
import { appUrl, bcp47, home, languageName, locales, VERSION, type Locale } from "#app/lib/routes"
import DocsSearch from "#app/ui/DocsSearch"
import Logo from "#app/ui/Logo"
import NavRows, { type NavRowGroup } from "#app/ui/NavRows"
import ThemeToggle from "#app/ui/ThemeToggle"
import { useHead } from "@hamur/adapter-react"
import script from "./PageShell.script.ts?script"

type TocItem = { href: string; label: string; depth?: number }

interface Props {
  head?: ReactNode
  aside?: ReactNode
  children: ReactNode
  locale: Locale
  paths: Record<Locale, string>
  label: string
  groups: NavRowGroup[]
  toc?: TocItem[]
  current?: boolean
}

export default function PageShell({
  locale,
  paths,
  label,
  groups,
  toc = [],
  current = false,
  head,
  aside,
  children,
}: Props) {
  const t = docsCopy(i18nFor(locale))
  const h = headerCopy(i18nFor(locale), locale)
  useHead({ script: [script] })
  return (
    <>
      <div className="h-0.5 bg-brand"></div>

      <div className="sticky top-0 z-50 border-b border-rule-soft bg-paper md:hidden">
        <div className="flex h-14 items-center gap-3 px-4">
          <a
            className="flex items-center gap-2.5 font-semibold tracking-[-0.01em]"
            href={home[locale]}
            aria-label={h.home}
          >
            <Logo size={22} />
            Yuva
          </a>
          <span className="ms-auto">
            <DocsSearch locale={locale} compact />
          </span>
          <details className="group" data-shell-menu="">
            <summary
              className="grid size-9 cursor-pointer list-none place-content-center gap-[5px] rounded-md [&::-webkit-details-marker]:hidden"
              aria-label={h.menu}
            >
              <span className="h-[1.5px] w-4 rounded-full bg-ink transition duration-200 group-open:translate-y-[3.25px] group-open:rotate-45"></span>
              <span className="h-[1.5px] w-4 rounded-full bg-ink transition duration-200 group-open:-translate-y-[3.25px] group-open:-rotate-45"></span>
            </summary>
            <div className="fixed inset-x-0 top-[3.625rem] bottom-0 flex flex-col gap-6 overflow-y-auto bg-paper px-4 pt-4 pb-8">
              <div className="grid grid-cols-2 gap-3">
                <a
                  className="inline-flex h-10 items-center justify-center rounded-md border border-rule-strong text-sm font-medium"
                  href={appUrl(locale)}
                >
                  {h.logIn}
                </a>
                <a
                  className="inline-flex h-10 items-center justify-center rounded-md bg-brand text-sm font-medium text-white"
                  href={appUrl(locale, { signup: "1" })}
                >
                  {h.startFree}
                </a>
              </div>
              <NavRows groups={groups} label={label} />
              <ThemeToggle locale={locale} className="self-start" />
              <ul className="flex flex-wrap gap-x-4 gap-y-2 px-2.5 text-sm">
                {locales
                  .filter((l) => l !== locale)
                  .map((l) => (
                    <li key={l}>
                      <a className="text-ink-2 hover:underline" href={paths[l]} hrefLang={l} lang={bcp47[l]}>
                        {languageName(l)}
                      </a>
                    </li>
                  ))}
              </ul>
            </div>
          </details>
        </div>
      </div>

      <div className="mx-auto flex w-full max-w-[1440px] items-stretch">
        <aside className="hidden w-60 flex-none flex-col gap-5 border-e border-rule-soft pt-6 pe-4 pb-12 ps-6 md:flex">
          <a
            className="flex items-center gap-2.5 px-2.5 py-1 text-base font-semibold tracking-[-0.01em]"
            href={home[locale]}
            aria-label={h.home}
            aria-current={current ? "page" : undefined}
          >
            <Logo size={22} />
            Yuva
            <span className="ms-auto rounded border border-rule-strong px-[5px] font-mono text-[11px] font-normal text-ink-soft">
              {VERSION}
            </span>
          </a>
          {head}
          <DocsSearch locale={locale} />
          <NavRows groups={groups} label={label} />
        </aside>

        <main id="main" className="min-w-0 flex-[999_1_560px] px-4 pt-8 pb-24 md:ps-12 md:pe-8 md:pt-12">
          {children}
        </main>

        <aside className="hidden w-60 flex-none pt-12 pe-6 pb-12 ps-2 min-[1180px]:block">
          <div className="mb-3 flex justify-end">
            <ThemeToggle locale={locale} />
          </div>
          {toc.length > 0 && (
            <nav aria-label={t.onThisPage} data-toc="">
              <p className="pb-1.5 text-xs font-medium text-ink-faint">{t.onThisPage}</p>
              <ol>
                {toc.map((i) => (
                  <li key={i.href}>
                    <a
                      className={clsx(
                        "block py-[3px] text-[13px] leading-5 text-ink-2 no-underline underline-offset-4 hover:underline aria-[current=location]:font-medium aria-[current=location]:text-ink",
                        i.depth === 3 && "ps-3"
                      )}
                      href={i.href}
                    >
                      {i.label}
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
          )}
          {aside}
        </aside>
      </div>
    </>
  )
}
