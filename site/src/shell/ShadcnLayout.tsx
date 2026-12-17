import type { ReactNode } from "react"
import { clsx } from "clsx"
import { docsCopy } from "#app/copy/docs"
import { headerCopy } from "#app/copy/header"
import { shadcnCopy } from "#app/copy/shadcn"
import { i18nFor } from "#app/i18n"
import Base from "#app/shell/Base"
import { appUrl, docsRoot, home, links, type Locale } from "#app/lib/routes"
import { byGroup, groupOrder, shadcnHref, shadcnPaths } from "#app/lib/shadcn"
import Cross from "#app/ui/Cross"
import GitHubIcon from "#app/ui/GitHubIcon"
import XIcon from "#app/ui/XIcon"
import LangMenu from "#app/ui/LangMenu"
import Logo from "#app/ui/Logo"
import ShadcnNav from "#app/ui/ShadcnNav"
import ThemeToggle from "#app/ui/ThemeToggle"
import { useHead } from "@hamur/adapter-react"
import script from "./ShadcnLayout.script.ts?script"

type Heading = { id: string; text: string }

interface Props {
  children: ReactNode
  locale: Locale
  title: string
  description: string
  slug: string
  headings?: Heading[]
}

export default function ShadcnLayout({ locale, title, description, slug, headings = [], children }: Props) {
  const i18n = i18nFor(locale)
  const t = shadcnCopy(i18n)
  const d = docsCopy(i18n)
  const h = headerCopy(i18n, locale)
  const groups = [
    { key: "start", title: t.groups.start, items: [{ slug: "", title: d.introduction }] },
    ...groupOrder.map((g) => ({
      key: g,
      title: t.groups[g],
      items: byGroup(g).map((i) => ({ slug: i.name, title: i.title })),
    })),
  ]
  const flat = groups.flatMap((g) => g.items)
  const at = flat.findIndex((i) => i.slug === slug)
  const prev = flat[at - 1]
  const next = flat[at + 1]
  const rel = slug ? `${slug}/` : ""
  const strip = "relative flex h-11 items-center gap-2 border-b border-rule px-5 text-[13px] text-ink-faint"
  useHead({ script: [script] })
  return (
    <Base locale={locale} title={`${title} · ${t.suffix}`} description={description} paths={shadcnPaths(rel)} bare>
      <header className="sticky top-0 z-50 border-b border-rule before:absolute before:inset-0 before:-z-10 before:bg-paper/90 before:backdrop-blur-lg">
        <div className="flex h-14 items-stretch">
          <div className="relative flex shrink-0 items-center px-4 lg:w-64 lg:border-e lg:border-rule lg:px-5">
            <a className="flex shrink-0 items-center gap-2" href={shadcnHref(locale)}>
              <Logo size={24} />
              <span className="font-semibold tracking-tight">Yuva</span>
              <span className="rounded-md bg-paper-deep px-1.5 py-0.5 text-xs font-medium text-ink-soft">shadcn</span>
            </a>
            <Cross className="-end-[6px] -bottom-[6px] hidden lg:block" />
          </div>
          <div className="flex min-w-0 flex-1 items-center justify-end gap-4 px-4 lg:px-5">
            <a className="hidden text-sm text-ink-soft hover:text-ink sm:block" href={docsRoot(locale)}>
              {d.docs}
            </a>
            <a className="hidden text-sm text-ink-soft hover:text-ink lg:block" href={home[locale]}>
              {d.backToSite} ↗
            </a>
            <ThemeToggle locale={locale} className="hidden md:inline-flex" />
            <LangMenu locale={locale} paths={shadcnPaths(rel)} className="hidden md:block" />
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
              className="hidden h-9 items-center rounded-full bg-signal px-4 text-sm font-medium text-white hover:bg-signal/90 md:inline-flex"
              href={appUrl(locale, { signup: "1" })}
            >
              {h.startFree}
            </a>
          </div>
        </div>
      </header>
      <div className="grid grid-cols-1 lg:grid-cols-[16rem_minmax(0,1fr)] xl:grid-cols-[16rem_minmax(0,1fr)_15rem]">
        <aside className="hidden border-e border-rule lg:block">
          <div className="sticky top-14 flex h-[calc(100svh-3.5rem)] flex-col">
            <div className={clsx(strip, "pe-3")}>
              <span className="font-medium text-ink-soft">{t.title}</span>
              <Cross className="-end-[6px] -bottom-[6px]" />
            </div>
            <div className="flex-1 overflow-y-auto overscroll-contain">
              <ShadcnNav locale={locale} label={t.title} slug={slug} groups={groups} />
            </div>
          </div>
        </aside>

        <div className="min-w-0">
          <details className="group relative border-b border-rule lg:hidden">
            <summary className="flex h-11 cursor-pointer list-none items-center gap-2.5 px-5 text-sm font-medium [&::-webkit-details-marker]:hidden">
              <span className="flex-1 truncate">{title}</span>
              <span className="text-xs text-ink-faint">{d.menu}</span>
            </summary>
            <div className="absolute inset-x-0 top-full z-40 max-h-[70svh] overflow-y-auto border-b border-rule bg-paper shadow-paper">
              <ShadcnNav locale={locale} label={t.title} slug={slug} groups={groups} />
            </div>
          </details>

          <div className={clsx(strip, "hidden lg:flex")}>
            <span>{t.title}</span>
            {slug && <span aria-hidden="true">/</span>}
            {slug && <span className="truncate font-medium text-ink-soft">{title}</span>}
            <Cross className="-end-[6px] -bottom-[6px] hidden xl:block" />
          </div>

          <main className="mx-auto max-w-3xl min-w-0 px-5 py-10 sm:px-8 lg:px-12 lg:py-14">
            <h1 className="text-[clamp(2.25rem,1.6rem+2vw,3rem)] leading-[1.06] font-semibold tracking-[-0.035em]">
              {title}
            </h1>
            <p className="mt-4 text-lg leading-relaxed text-ink-soft">{description}</p>
            <article className="docs-content shadcn-doc mt-10" data-copy={d.copy} data-copied={d.copied}>
              {children}
            </article>
          </main>

          <div className="relative grid grid-cols-2 border-y border-rule text-sm">
            <Cross className="-start-[6px] -top-[6px] hidden lg:block" />
            <Cross className="-end-[6px] -top-[6px] hidden xl:block" />
            {prev ? (
              <a
                className="block border-e border-rule p-5 hover:bg-paper-deep sm:px-8"
                href={shadcnHref(locale, prev.slug ? `${prev.slug}/` : "")}
              >
                <span className="block text-xs text-ink-faint">← {d.previous}</span>
                <span className="mt-1 block font-medium text-ink-soft">{prev.title}</span>
              </a>
            ) : (
              <span className="border-e border-rule"></span>
            )}
            {next && (
              <a className="block p-5 text-end hover:bg-paper-deep sm:px-8" href={shadcnHref(locale, `${next.slug}/`)}>
                <span className="block text-xs text-ink-faint">{d.next} →</span>
                <span className="mt-1 block font-medium text-brand">{next.title}</span>
              </a>
            )}
          </div>
        </div>

        <aside className="hidden border-s border-rule xl:block">
          <div className="sticky top-14">
            <div className={clsx(strip, "ps-5")}>
              <span className="font-medium text-ink-soft">{d.onThisPage}</span>
            </div>
            {headings.length > 1 && (
              <nav
                className="max-h-[calc(100svh-6.25rem)] overflow-y-auto overscroll-contain py-2"
                aria-label={d.onThisPage}
              >
                <ol>
                  {headings.map((x) => (
                    <li key={x.id}>
                      <a
                        className="block py-1.5 ps-5 pe-5 text-[13px] leading-5 text-ink-soft hover:bg-paper-deep hover:text-ink"
                        href={`#${x.id}`}
                      >
                        {x.text}
                      </a>
                    </li>
                  ))}
                </ol>
              </nav>
            )}
          </div>
        </aside>
      </div>
    </Base>
  )
}
