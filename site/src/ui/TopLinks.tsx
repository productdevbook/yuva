import { Icon } from "@hamur/icon/react"
import type { ReactNode } from "react"
import { clsx } from "clsx"
import { links, type Locale } from "#app/lib/routes"
import LangMenu from "#app/ui/LangMenu"
import ThemeToggle from "#app/ui/ThemeToggle"

interface Props {
  children?: ReactNode
  locale: Locale
  paths: Record<Locale, string>
}

export default function TopLinks({ locale, paths, children }: Props) {
  const link =
    "hidden h-7 items-center gap-1.5 rounded-md px-2.5 text-[13px] text-ink-2 hover:bg-rule-soft hover:text-ink md:inline-flex"
  return (
    <div className="flex flex-wrap items-center justify-end gap-1">
      <a className={clsx(link, "border border-rule")} href={links.repo}>
        <Icon name="yuva:github" size={14} />
        GitHub
      </a>
      <a className={link} href={links.x}>
        X
      </a>
      <LangMenu locale={locale} paths={paths} className="hidden px-2.5 md:block" />
      <ThemeToggle locale={locale} className="ms-1 hidden md:inline-flex min-[1180px]:hidden" />
      {children}
    </div>
  )
}
