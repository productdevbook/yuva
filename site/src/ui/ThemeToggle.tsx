import { clsx } from "clsx"
import { msg } from "@lingui/core/macro"
import { i18nFor } from "#app/i18n"
import type { Locale } from "#app/lib/routes"
import { Icon } from "@hamur/icon/react"

interface Props {
  locale: Locale
  className?: string
}

export default function ThemeToggle({ locale, className }: Props) {
  const i18n = i18nFor(locale)
  const choices = [
    { value: "light", label: i18n._(msg`Light theme`), icon: "sun" },
    { value: "dark", label: i18n._(msg`Dark theme`), icon: "moon" },
    { value: "system", label: i18n._(msg`Match the system theme`), icon: "monitor" },
  ] as const
  return (
    <div
      role="group"
      aria-label={i18n._(msg`Theme`)}
      className={clsx("inline-flex items-center rounded-full border border-rule p-0.5", className)}
    >
      {choices.map((c) => (
        <button
          key={c.value}
          type="button"
          data-theme-choice={c.value}
          aria-pressed={c.value === "system" ? "true" : "false"}
          aria-label={c.label}
          title={c.label}
          className="grid size-7 cursor-pointer place-items-center rounded-full text-ink-faint transition-colors hover:text-ink aria-pressed:bg-paper-deep aria-pressed:text-ink"
        >
          <Icon name={`lucide:${c.icon}`} className="size-4 shrink-0" />
        </button>
      ))}
    </div>
  )
}
