import { clsx } from "clsx"
import { docsCopy } from "#app/copy/docs"
import { i18nFor } from "#app/i18n"
import { href } from "#app/lib/docs"
import { headerCopy } from "#app/copy/header"
import { appUrl, home, links, type Locale } from "#app/lib/routes"
import Cross from "#app/ui/Cross"
import DocsSearch from "#app/ui/DocsSearch"
import GitHubIcon from "#app/ui/GitHubIcon"
import XIcon from "#app/ui/XIcon"
import ThemeToggle from "#app/ui/ThemeToggle"
import LangMenu from "#app/ui/LangMenu"
import Logo from "#app/ui/Logo"

interface Props {
  locale: Locale
  paths: Record<Locale, string>
  section: "guides" | "api"
}

export default function DocsHeader({ locale, paths, section }: Props) {
  const t = docsCopy(i18nFor(locale))
  const h = headerCopy(i18nFor(locale), locale)
  const tab =
    "relative flex h-14 items-center text-sm text-ink-soft transition-colors hover:text-ink aria-[current=page]:font-medium aria-[current=page]:text-ink aria-[current=page]:after:absolute aria-[current=page]:after:inset-x-0 aria-[current=page]:after:-bottom-px aria-[current=page]:after:h-0.5 aria-[current=page]:after:bg-signal"
  return (
    <>
      <div className="h-0.5 bg-brand"></div>

      <header className="sticky top-0 z-50 border-b border-rule before:absolute before:inset-0 before:-z-10 before:bg-paper/90 before:backdrop-blur-lg">
        <div className="flex h-14 items-stretch">
          <div
            className={clsx(
              "relative flex shrink-0 items-center px-4 lg:px-5",
              section === "guides" && "lg:w-64 lg:border-e lg:border-rule"
            )}
          >
            <a className="flex shrink-0 items-center gap-2" href={href(locale)}>
              <Logo size={24} />
              <span className="font-semibold tracking-tight">Yuva</span>
              <span className="rounded-md bg-paper-deep px-1.5 py-0.5 text-xs font-medium text-ink-soft">{t.docs}</span>
            </a>
            {section === "guides" && <Cross className="-end-[6px] -bottom-[6px] hidden lg:block" />}
          </div>
          <div className="flex min-w-0 flex-1 items-center gap-6 px-4 lg:px-5">
            <nav className="hidden items-center gap-6 md:flex" aria-label={t.documentation}>
              <a className={tab} href={href(locale)} aria-current={section === "guides" ? "page" : undefined}>
                {t.guides}
              </a>
              <a className={tab} href={href(locale, "api/")} aria-current={section === "api" ? "page" : undefined}>
                {t.apiReference}
              </a>
            </nav>
            <div className="ms-auto hidden w-full max-w-sm md:block">
              <DocsSearch locale={locale} />
            </div>
            <div className="ms-auto flex shrink-0 items-center gap-4 md:ms-0">
              <span className="md:hidden">
                <DocsSearch locale={locale} compact />
              </span>
              <ThemeToggle locale={locale} className="hidden md:inline-flex" />
              <LangMenu locale={locale} paths={paths} className="hidden md:block" />
              <a className="hidden text-sm text-ink-soft hover:text-ink lg:block" href={home[locale]}>
                {t.backToSite} ↗
              </a>
              <a
                className="hidden size-9 place-items-center rounded-md text-ink-soft hover:bg-paper-deep hover:text-ink md:grid"
                href={links.repo}
                aria-label="GitHub"
              >
                <GitHubIcon size={18} />
              </a>
              <a
                className="hidden size-9 place-items-center rounded-md text-ink-soft hover:bg-paper-deep hover:text-ink md:grid"
                href={links.x}
                aria-label="X"
              >
                <XIcon size={16} />
              </a>
              <a
                className="hidden h-9 items-center rounded-md px-3 text-sm font-medium text-ink-soft hover:bg-paper-deep hover:text-ink md:inline-flex"
                href={appUrl(locale)}
              >
                {h.logIn}
              </a>
              <a
                className="hidden h-9 items-center rounded-md bg-signal px-4 text-sm font-medium text-white hover:bg-signal/90 md:inline-flex"
                href={appUrl(locale, { signup: "1" })}
              >
                {h.startFree}
              </a>
            </div>
          </div>
        </div>
      </header>
    </>
  )
}
