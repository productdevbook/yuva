import { shadcnHref } from "#app/lib/shadcn"
import type { Locale } from "#app/lib/routes"

interface Props {
  locale: Locale
  label: string
  slug: string
  groups: { key: string; title: string; items: { slug: string; title: string }[] }[]
}

export default function ShadcnNav({ locale, label, slug, groups }: Props) {
  const link =
    "relative flex w-full items-center py-1.5 ps-5 pe-5 text-[13px] leading-5 text-ink-soft transition-colors hover:bg-paper-deep hover:text-ink aria-[current=page]:bg-brand-wash aria-[current=page]:font-medium aria-[current=page]:text-brand aria-[current=page]:before:absolute aria-[current=page]:before:inset-y-0 aria-[current=page]:before:start-0 aria-[current=page]:before:w-0.5 aria-[current=page]:before:bg-signal"
  return (
    <nav className="py-2" aria-label={label}>
      {groups.map((g) => (
        <section key={g.key} className="pb-2">
          <h2 className="px-5 py-2 text-xs font-medium tracking-wide text-ink-faint uppercase">{g.title}</h2>
          <ul>
            {g.items.map((i) => (
              <li key={i.slug}>
                <a
                  className={link}
                  href={shadcnHref(locale, i.slug ? `${i.slug}/` : "")}
                  aria-current={i.slug === slug ? "page" : undefined}
                >
                  {i.title}
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </nav>
  )
}
