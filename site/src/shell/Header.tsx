import { clsx } from "clsx"
import { headerCopy } from "#app/copy/header"
import { i18nFor } from "#app/i18n"
import { appUrl, bcp47, brand, brandAssets, home, languageName, links, locales, type Locale } from "#app/lib/routes"
import Icon from "#app/ui/Icon"
import Cross from "#app/ui/Cross"
import GitHubIcon from "#app/ui/GitHubIcon"
import XIcon from "#app/ui/XIcon"
import ThemeToggle from "#app/ui/ThemeToggle"
import LangMenu from "#app/ui/LangMenu"
import Logo from "#app/ui/Logo"
import { useHead } from "@hamur/adapter-react"
import script from "./Header.script.ts?script"

interface Props {
  locale: Locale
  paths: Record<Locale, string>
  wide?: boolean
}

export default function Header({ locale, paths, wide = false }: Props) {
  const t = headerCopy(i18nFor(locale), locale)
  const item =
    "flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-start text-sm outline-none hover:bg-paper-deep focus-visible:bg-paper-deep"
  useHead({ script: [script] })
  return (
    <>
      <div className="h-0.5 bg-brand"></div>

      <header className="sticky top-0 z-50 border-b border-rule before:absolute before:inset-0 before:-z-10 before:bg-paper/80 before:backdrop-blur-lg">
        <div
          className={clsx(
            "relative mx-auto flex h-16 items-center gap-4 px-5 sm:px-8 lg:gap-8",
            wide ? "max-w-none lg:px-6" : "max-w-6xl border-x border-rule"
          )}
        >
          {!wide && <Cross className="-start-[6px] -bottom-[6px]" />}
          {!wide && <Cross className="-end-[6px] -bottom-[6px]" />}
          <a className="flex shrink-0 items-center gap-2.5" href={home[locale]} aria-label={t.home} data-logo="">
            <Logo size={26} />
            <span className="text-[1.02rem] font-semibold tracking-tight">Yuva</span>
          </a>
          <div
            className="fixed z-[60] min-w-60 rounded-xl border border-rule bg-sheet p-1.5 shadow-[0_16px_40px_-12px_rgb(15_23_42/0.28)]"
            role="menu"
            aria-label={t.logoMenu}
            hidden
            data-logo-menu=""
          >
            <button
              type="button"
              role="menuitem"
              className={item}
              data-copy-url={brandAssets.icon}
              data-done={t.copied}
            >
              <Logo size={16} />
              <span>{t.copyLogo}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              className={item}
              data-copy-url={brandAssets.logo}
              data-done={t.copied}
            >
              <span className="grid size-4 place-items-center text-[0.7rem] font-semibold">Aa</span>
              <span>{t.copyWordmark}</span>
            </button>
            <a role="menuitem" className={item} href={brandAssets.icon} download="yuva-icon.svg">
              <svg
                className="size-4 text-ink-soft"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M8 2.5v8M4.5 7 8 10.5 11.5 7M3 13.5h10"></path>
              </svg>
              <span>{t.downloadLogo}</span>
            </a>
            <div className="mx-2 my-1.5 h-px bg-rule" role="separator"></div>
            <a role="menuitem" className={item} href={brand[locale]}>
              <span className="size-4"></span>
              <span>{t.brand}</span>
              <span className="ms-auto text-ink-faint" aria-hidden="true">
                →
              </span>
            </a>
          </div>

          <nav className="hidden items-center gap-1 lg:flex" aria-label={t.sections} data-nav="">
            <ul className="flex items-center gap-1">
              {t.groups.map((g) => (
                <li key={g.id} className="relative" data-nav-item="">
                  <button
                    type="button"
                    className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-md px-3 text-sm text-ink-soft transition-colors hover:bg-paper-deep hover:text-ink aria-expanded:bg-paper-deep aria-expanded:text-ink"
                    aria-expanded="false"
                    aria-controls={`menu-${g.id}`}
                    data-nav-trigger=""
                  >
                    {g.label}
                    <svg
                      className="size-3 text-ink-faint transition-transform [[aria-expanded=true]>&]:rotate-180"
                      viewBox="0 0 12 12"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="m3 4.5 3 3 3-3" />
                    </svg>
                  </button>
                  <div
                    id={`menu-${g.id}`}
                    hidden
                    className={clsx("absolute start-0 top-full z-[60] pt-2", g.cols === 2 ? "w-[34rem]" : "w-80")}
                  >
                    <ul
                      className={clsx(
                        "grid gap-1 rounded-md border border-rule bg-sheet p-2 shadow-[0_16px_40px_-12px_rgb(15_23_42/0.28)]",
                        g.cols === 2 && "grid-cols-2"
                      )}
                    >
                      {g.items.map((i) => (
                        <li key={i.href}>
                          <a
                            className="flex items-start gap-3 rounded-md p-2.5 outline-none transition-colors hover:bg-paper-deep focus-visible:bg-paper-deep"
                            href={i.href}
                          >
                            <span className="grid size-8 shrink-0 place-items-center rounded-md border border-rule text-brand">
                              <Icon name={i.icon} className="size-4" />
                            </span>
                            <span className="min-w-0">
                              <span className="block text-sm font-medium">{i.title}</span>
                              <span className="mt-0.5 block text-[0.8rem] leading-snug text-ink-soft">{i.body}</span>
                            </span>
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                </li>
              ))}
            </ul>
          </nav>

          <div className="ms-auto flex items-center gap-3 lg:gap-4">
            <ThemeToggle locale={locale} />
            <LangMenu locale={locale} paths={paths} className="hidden lg:block" />
            <a
              className="hidden size-8 place-items-center rounded-md text-ink-soft hover:bg-paper-deep hover:text-ink lg:grid"
              href={links.repo}
              aria-label="GitHub"
            >
              <GitHubIcon size={16} />
            </a>
            <a
              className="hidden size-8 place-items-center rounded-md text-ink-soft hover:bg-paper-deep hover:text-ink lg:grid"
              href={links.x}
              aria-label="X"
            >
              <XIcon size={14} />
            </a>
            <a
              className="hidden h-9 items-center rounded-md px-3 text-sm font-medium text-ink-soft transition-colors hover:bg-paper-deep hover:text-ink lg:inline-flex"
              href={appUrl(locale)}
            >
              {t.logIn}
            </a>
            <a
              className="hidden h-9 items-center rounded-md bg-signal px-4 text-sm font-medium text-white transition-colors hover:bg-signal/90 lg:inline-flex"
              href={appUrl(locale, { signup: "1" })}
            >
              {t.startFree}
            </a>

            <details className="group lg:hidden" data-menu="">
              <summary
                className="-me-2 grid size-9 cursor-pointer list-none place-content-center gap-[5px] rounded-md [&::-webkit-details-marker]:hidden"
                aria-label={t.menu}
              >
                <span className="h-[1.5px] w-4 rounded-full bg-ink transition duration-200 group-open:translate-y-[3.25px] group-open:rotate-45"></span>
                <span className="h-[1.5px] w-4 rounded-full bg-ink transition duration-200 group-open:-translate-y-[3.25px] group-open:-rotate-45"></span>
              </summary>
              <div className="fixed inset-x-0 top-16 bottom-0 flex flex-col overflow-y-auto bg-paper px-5 pb-6 sm:px-8">
                <nav className="grid" aria-label={t.sections}>
                  {t.groups.map((g) => (
                    <details key={g.id} className="group/sec border-b border-rule">
                      <summary className="flex cursor-pointer list-none items-center justify-between py-3.5 text-base font-medium [&::-webkit-details-marker]:hidden">
                        {g.label}
                        <svg
                          className="size-4 text-ink-faint transition-transform group-open/sec:rotate-180"
                          viewBox="0 0 12 12"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="m3 4.5 3 3 3-3" />
                        </svg>
                      </summary>
                      <ul className="grid gap-1 pb-3">
                        {g.items.map((i) => (
                          <li key={i.href}>
                            <a className="flex items-start gap-3 rounded-md p-2.5 hover:bg-paper-deep" href={i.href}>
                              <span className="grid size-8 shrink-0 place-items-center rounded-md border border-rule text-brand">
                                <Icon name={i.icon} className="size-4" />
                              </span>
                              <span className="min-w-0">
                                <span className="block text-sm font-medium">{i.title}</span>
                                <span className="mt-0.5 block text-[0.8rem] leading-snug text-ink-soft">{i.body}</span>
                              </span>
                            </a>
                          </li>
                        ))}
                      </ul>
                    </details>
                  ))}
                  {locales
                    .filter((l) => l !== locale)
                    .map((l) => (
                      <a
                        key={l}
                        className="border-b border-rule py-3.5 text-base"
                        href={paths[l]}
                        hrefLang={l}
                        lang={bcp47[l]}
                      >
                        {languageName(l)}
                      </a>
                    ))}
                </nav>
                <div className="mt-auto grid grid-cols-2 gap-3 pt-6">
                  <a
                    className="inline-flex h-11 items-center justify-center rounded-md border border-rule-strong text-sm font-medium"
                    href={appUrl(locale)}
                  >
                    {t.logIn}
                  </a>
                  <a
                    className="inline-flex h-11 items-center justify-center rounded-md bg-signal text-sm font-medium text-white"
                    href={appUrl(locale, { signup: "1" })}
                  >
                    {t.startFree}
                  </a>
                </div>
              </div>
            </details>
          </div>
        </div>
      </header>
    </>
  )
}
