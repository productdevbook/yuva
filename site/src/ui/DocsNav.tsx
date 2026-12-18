import { clsx } from "clsx"
import { href, type NavGroup } from "#app/lib/docs"
import type { Locale } from "#app/lib/routes"
import { Icon } from "@hamur/icon/react"
import { useHead } from "@hamur/adapter-react"
import script from "./DocsNav.script.ts?script"

interface Props {
  locale: Locale
  groups: NavGroup[]
  slug: string
  label: string
}

export default function DocsNav({ locale, groups, slug, label }: Props) {
  const row =
    "relative flex w-full items-center transition-colors focus-visible:rounded-none focus-visible:-outline-offset-2"
  const link = `${row} py-1.5 ps-13 pe-5 text-[13px] leading-5 text-ink-soft hover:bg-paper-deep hover:text-ink aria-[current=page]:bg-brand-wash aria-[current=page]:font-medium aria-[current=page]:text-brand aria-[current=page]:before:absolute aria-[current=page]:before:inset-y-0 aria-[current=page]:before:start-0 aria-[current=page]:before:w-0.5 aria-[current=page]:before:bg-signal`
  useHead({ script: [script] })
  return (
    <nav className="py-2" aria-label={label} data-docs-nav="">
      {groups.map((g) => {
        const inside = g.items.some((i) => i.slug === slug)
        return (
          <details key={g.key} className="group/nav" open={inside} data-group={g.key}>
            <summary
              className={clsx(
                row,
                "h-9 cursor-pointer list-none gap-3 px-5 text-[13px] font-medium select-none hover:bg-paper-deep [&::-webkit-details-marker]:hidden",
                inside ? "text-ink" : "text-ink-soft hover:text-ink"
              )}
            >
              <Icon
                name={`yuva:${g.icon}`}
                className={clsx("size-5 shrink-0", inside ? "text-brand" : "text-ink-faint")}
              />
              <span className="flex-1 truncate">{g.title}</span>
              <svg
                className="size-3.5 shrink-0 text-ink-faint transition-transform group-open/nav:rotate-90 rtl:-scale-x-100 rtl:group-open/nav:-rotate-90"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="m6 4 4 4-4 4" />
              </svg>
            </summary>
            <ul className="pb-2">
              {g.items.map((c) => (
                <li key={c.slug}>
                  <a className={link} href={href(locale, c.rel)} aria-current={c.slug === slug ? "page" : undefined}>
                    {c.title}
                  </a>
                </li>
              ))}
            </ul>
          </details>
        )
      })}
    </nav>
  )
}
