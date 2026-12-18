import { clsx } from "clsx"
import type { Locale } from "#app/lib/routes"
import type { HomeCopy } from "#app/copy/home"
import { appUrl } from "#app/lib/routes"

interface Props {
  t: HomeCopy["hero"]
  locale: Locale
  className?: string
}

export default function StartCards({ t, locale, className }: Props) {
  const card = "flex flex-col gap-1.5 rounded-[10px] border p-5 text-ink"
  const button = "mt-2.5 inline-flex h-9 items-center self-start rounded-md px-3.5 text-sm font-medium"
  return (
    <div className={clsx("grid [grid-template-columns:repeat(auto-fit,minmax(260px,1fr))] gap-3", className)}>
      <a className={clsx(card, "border-brand bg-brand-wash")} href={appUrl(locale, { signup: "1" })}>
        <span className="text-[15px] font-semibold">{t.hosted}</span>
        <span className="text-sm leading-[21px] text-ink-2">{t.hostedBody}</span>
        <span className={clsx(button, "bg-brand text-white")}>{t.signUp}</span>
      </a>
      <a className={clsx(card, "border-rule hover:bg-paper-deep")} href={t.quickStartHref}>
        <span className="text-[15px] font-semibold">{t.selfHosted}</span>
        <span className="text-sm leading-[21px] text-ink-2">{t.selfHostedBody}</span>
        <span className={clsx(button, "border border-rule-strong")}>{t.quickStart}</span>
      </a>
    </div>
  )
}
