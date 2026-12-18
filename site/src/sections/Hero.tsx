import { Fragment } from "react"
import { clsx } from "clsx"
import type { HomeCopy } from "#app/copy/home"
import type { Locale } from "#app/lib/routes"
import StartCards from "#app/ui/StartCards"
import { useHead } from "@hamur/adapter-react"
import script from "./Hero.script.ts?script"

interface Props {
  t: HomeCopy["hero"]
  locale: Locale
}

export default function Hero({ t, locale }: Props) {
  const button = "inline-flex h-11 items-center rounded-lg px-5 text-[15px] font-medium"
  useHead({ script: [script] })
  return (
    <>
      <div
        role="note"
        className="mb-12 flex items-start gap-3 rounded-[10px] border border-rule bg-paper-deep px-3.5 py-3 text-sm leading-[21px] text-ink-2"
      >
        <svg
          className="mt-0.5 size-[18px] shrink-0"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          aria-hidden="true"
        >
          <circle cx="8" cy="8" r="6.5" strokeWidth="1.3"></circle>
          <path d="M8 7.2v4M8 4.8v.01" strokeWidth="1.5" strokeLinecap="round"></path>
        </svg>
        <p className="flex-1">
          <b className="font-semibold text-ink">{t.beta}.</b>
          {t.betaBody}
          <a className="font-medium text-ink underline underline-offset-4" href={t.releasesHref}>
            {t.releases}
          </a>
        </p>
      </div>

      <section id="overview" aria-labelledby="hero-title">
        <p className="mb-4 flex flex-wrap items-center gap-2 font-mono text-xs tracking-[0.04em] text-ink-soft uppercase">
          {t.eyebrow.map((e, i) => (
            <Fragment key={e}>
              {i > 0 && (
                <span className="text-rule-strong" aria-hidden="true">
                  ·
                </span>
              )}
              <span className={clsx(i === t.eyebrow.length - 1 && "text-ink")}>{e}</span>
            </Fragment>
          ))}
        </p>
        <h1
          id="hero-title"
          className="max-w-[760px] text-[36px] leading-[40px] font-semibold tracking-[-0.035em] sm:text-[52px] sm:leading-[56px]"
        >
          {t.title}
        </h1>
        <p className="mt-5 max-w-[640px] text-[17px] leading-7 text-ink-soft sm:text-[19px] sm:leading-[30px]">
          {t.lead}
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-2.5">
          <a className={clsx(button, "bg-brand text-white")} href={t.signUpHref}>
            {t.signUp}
          </a>
          <a className={clsx(button, "border border-rule-strong hover:bg-paper-deep")} href={t.quickStartHref}>
            {t.install}
          </a>
          <div className="flex min-h-11 max-w-full min-w-0 items-center gap-2.5 rounded-lg border border-rule bg-paper-deep py-1.5 ps-3.5 pe-1">
            <code className="min-w-0 font-mono text-[13px] break-all text-ink" dir="ltr">
              {t.pull}
            </code>
            <button
              type="button"
              className="h-7 shrink-0 cursor-pointer rounded-md px-2.5 text-[13px] text-ink-2 hover:bg-rule-soft hover:text-ink"
              data-copy-text={t.pull}
              data-copied={t.copied}
            >
              {t.copy}
            </button>
          </div>
        </div>
        <StartCards t={t} locale={locale} className="mt-8 max-w-[760px]" />
        <p className="mt-3 text-sm text-ink-soft">
          {t.haveAccount}
          <a className="font-medium text-ink underline underline-offset-4" href={t.logInHref}>
            {t.logIn}
          </a>
        </p>
      </section>
    </>
  )
}
