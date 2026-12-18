import { clsx } from "clsx"
import { brandCopy } from "#app/copy/brand"
import { i18nFor } from "#app/i18n"
import Base from "#app/shell/Base"
import { brand, brandAssets, links, type Locale } from "#app/lib/routes"
import Logo from "#app/ui/Logo"
import { useHead } from "@hamur/adapter-react"
import script from "./BrandView.script.ts?script"

interface Props {
  locale: Locale
}

export default function BrandView({ locale }: Props) {
  const t = brandCopy(i18nFor(locale))
  const small =
    "inline-flex h-8 items-center rounded-full border border-rule-strong px-3 text-xs font-medium transition-colors hover:bg-paper-deep"
  const solid =
    "inline-flex h-11 items-center rounded-full bg-signal px-5 text-[0.95rem] font-medium text-white transition-colors hover:bg-signal/90"
  const outline =
    "inline-flex h-11 items-center rounded-full border border-rule-strong px-5 text-[0.95rem] font-medium transition-colors hover:border-ink/40 hover:bg-paper-deep"
  const h2 = "text-2xl font-semibold tracking-tight"
  const sizes = [128, 64, 48, 32, 24, 16]
  const dont = [
    "scale-x-[1.45] scale-y-75",
    "hue-rotate-[160deg]",
    "rotate-[18deg]",
    "drop-shadow-[0_6px_6px_rgb(0_0_0/0.45)] outline-3 outline-offset-2 outline-ink rounded-[22%]",
  ]
  // After the header's script: both listen to the logo menu's copy buttons, and this one replaces their text.
  useHead({ script: [{ ...script, tagPriority: "low" }] })
  return (
    <Base locale={locale} title={t.meta.title} description={t.meta.description} paths={brand}>
      <div className="mx-auto max-w-6xl px-5 pt-16 pb-24 sm:px-8 sm:pt-24">
        <section
          className="grid items-center gap-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-16"
          aria-labelledby="brand-title"
        >
          <div>
            <p className="text-sm font-medium text-brand">{t.kicker}</p>
            <h1 id="brand-title" className="mt-3 text-4xl font-semibold tracking-[-0.03em] sm:text-5xl">
              {t.title}
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-ink-soft">{t.lead}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a className={solid} href={brandAssets.icon} download="yuva-icon.svg">
                {t.downloadIcon}
              </a>
              <a className={outline} href={links.trademark}>
                {t.trademark}
              </a>
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-md pb-10" aria-hidden="true">
            <div className="mx-auto w-[16.5rem] rounded-[2.6rem] border-[7px] border-zinc-900 bg-[linear-gradient(160deg,#fde7dc,#f4f4f5_55%,#e4e4e7)] p-5 pt-10 shadow-[0_30px_60px_-30px_rgb(15_23_42/0.45)] dark:border-zinc-700 dark:bg-[linear-gradient(160deg,#2a140c,#18181b_55%,#09090b)]">
              <div className="grid grid-cols-4 gap-x-3 gap-y-4">
                {Array.from({ length: 16 }, (_, i) =>
                  i === 5 ? (
                    <div key={i} className="grid justify-items-center gap-1">
                      <Logo className="size-12" />
                      <span className="text-[0.6rem] font-medium">Yuva</span>
                    </div>
                  ) : (
                    <div key={i} className="grid justify-items-center gap-1">
                      <span className="size-12 rounded-[22%] bg-zinc-900/[0.07] dark:bg-white/[0.07]" />
                      <span className="h-1.5 w-7 rounded-full bg-zinc-900/[0.07] dark:bg-white/[0.07]" />
                    </div>
                  )
                )}
              </div>
              <div className="mt-6 grid grid-cols-4 gap-3 rounded-[1.4rem] bg-white/50 p-2.5 dark:bg-white/[0.06]">
                {Array.from({ length: 4 }, (_, i) => (
                  <span key={i} className="aspect-square rounded-[22%] bg-zinc-900/[0.08] dark:bg-white/[0.08]" />
                ))}
              </div>
            </div>
            <div className="absolute inset-x-0 bottom-0 overflow-hidden rounded-xl border border-rule bg-sheet shadow-[0_20px_40px_-20px_rgb(15_23_42/0.35)]">
              <div className="flex items-end gap-2 bg-paper-deep px-3 pt-2">
                <span className="flex max-w-[15rem] items-center gap-2 rounded-t-lg bg-sheet px-3 py-2 text-xs">
                  <Logo size={14} />
                  <span className="truncate">{t.tabTitle}</span>
                </span>
              </div>
              <div className="px-3 py-2.5">
                <span className="block h-6 rounded-md bg-paper-deep"></span>
              </div>
            </div>
          </div>
        </section>

        <section className="mt-28 border-t border-rule pt-14" aria-labelledby="sizes-title">
          <div className="grid gap-10 lg:grid-cols-[18rem_minmax(0,1fr)]">
            <div>
              <h2 id="sizes-title" className={h2}>
                {t.sizesTitle}
              </h2>
              <p className="mt-3 text-ink-soft">{t.sizesBody}</p>
            </div>
            <ul className="flex flex-wrap items-end gap-x-10 gap-y-8">
              {sizes.map((s) => (
                <li key={s} className="grid justify-items-center gap-3">
                  <Logo size={s} />
                  <span className="font-mono text-xs text-ink-faint">{s}px</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="mt-20 border-t border-rule pt-14" aria-labelledby="logo-title">
          <h2 id="logo-title" className={h2}>
            {t.logoTitle}
          </h2>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2">
            {t.logos.map((l) => (
              <li key={l.src} className="overflow-hidden rounded-2xl border border-rule">
                <div className={clsx("grid h-52 place-items-center p-10", l.dark ? "bg-[#0b0b0f]" : "bg-paper-deep")}>
                  <img className="max-h-24 w-auto" src={l.src} alt="" loading="lazy" />
                </div>
                <div className="flex flex-wrap items-end justify-between gap-4 border-t border-rule p-5">
                  <div className="max-w-xs">
                    <h3 className="font-semibold tracking-tight">{l.title}</h3>
                    <p className="mt-1 text-sm text-ink-soft">{l.body}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className={small} data-copy-url={l.src} data-done={t.copied}>
                      {t.copy}
                    </button>
                    <a className={small} href={l.src} download={l.file}>
                      {t.downloadSvg}
                    </a>
                    {l.png && (
                      <a className={small} href={l.png} download="yuva-icon-1024.png">
                        {t.downloadPng}
                      </a>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-20 border-t border-rule pt-14" aria-labelledby="colors-title">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h2 id="colors-title" className={h2}>
              {t.colorsTitle}
            </h2>
            <p className="text-sm text-ink-faint">{t.colorsLead}</p>
          </div>
          <ul className="mt-8 grid overflow-hidden rounded-2xl border border-rule sm:grid-cols-5">
            {t.colors.map((c, i) => (
              <li key={c.name} className={clsx("border-rule", i > 0 && "max-sm:border-t sm:border-s")}>
                <button
                  type="button"
                  className="group block w-full text-start"
                  data-copy-text={c.hex}
                  data-done={t.copied}
                >
                  <span className="block h-28 sm:h-40" style={{ background: c.hex }} />
                  <span className="flex items-baseline justify-between gap-2 px-4 py-3.5">
                    <span className="text-sm font-semibold">{c.name}</span>
                    <span className="font-mono text-xs text-ink-faint group-hover:text-ink" data-label="">
                      {c.hex}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section
          className="mt-20 grid gap-10 border-t border-rule pt-14 lg:grid-cols-[18rem_minmax(0,1fr)]"
          aria-labelledby="type-title"
        >
          <div>
            <h2 id="type-title" className={h2}>
              {t.typeTitle}
            </h2>
            <p className="mt-3 text-ink-soft">
              {t.typeBody}
              <a className="ms-1 font-medium text-brand hover:underline" href={links.geist}>
                Geist →
              </a>
            </p>
          </div>
          <div className="rounded-2xl border border-rule p-8">
            <p className="text-[clamp(2rem,1.2rem+2.6vw,3.2rem)] leading-[1.05] font-semibold tracking-[-0.035em]">
              {t.sample}
            </p>
            <div className="mt-8 flex flex-wrap items-end gap-x-10 gap-y-4 border-t border-rule pt-6">
              <span className="text-5xl font-normal tracking-tight">Aa</span>
              <span className="text-5xl font-medium tracking-tight">Aa</span>
              <span className="text-5xl font-semibold tracking-tight">Aa</span>
              <span className="ms-auto text-sm text-ink-faint">{t.weights}</span>
            </div>
          </div>
        </section>

        <section className="mt-20 border-t border-rule pt-14" aria-labelledby="rules-title">
          <h2 id="rules-title" className={h2}>
            {t.rulesTitle}
          </h2>
          <div className="mt-8 grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,4fr)]">
            <div>
              <p className="flex items-center gap-2 text-sm font-semibold">
                <span className="grid size-5 place-items-center rounded-full bg-emerald-500 text-[0.7rem] text-white">
                  ✓
                </span>
                {t.do}
              </p>
              <ul className="mt-3 grid grid-cols-2 gap-3">
                {t.doItems.map((label, i) => (
                  <li key={label}>
                    <div
                      className={clsx(
                        "grid aspect-square place-items-center rounded-2xl border border-rule",
                        i === 1 ? "bg-[#0b0b0f]" : "bg-paper-deep"
                      )}
                      aria-hidden="true"
                    >
                      <Logo className="size-16" />
                    </div>
                    <p className="mt-2 text-sm text-ink-soft">{label}</p>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="flex items-center gap-2 text-sm font-semibold">
                <span className="grid size-5 place-items-center rounded-full bg-brand text-[0.7rem] text-white dark:bg-signal">
                  ✕
                </span>
                {t.dont}
              </p>
              <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {t.dontItems.map((label, i) => (
                  <li key={label}>
                    <div
                      className="grid aspect-square place-items-center rounded-2xl border border-rule bg-paper-deep"
                      aria-hidden="true"
                    >
                      <Logo className={clsx("size-16", dont[i])} />
                    </div>
                    <p className="mt-2 text-sm text-ink-soft">{label}</p>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="mt-12 grid gap-8 rounded-2xl bg-paper-deep p-6 sm:p-8 md:grid-cols-2">
            <div>
              <h3 className="text-sm font-semibold">{t.may}</h3>
              <ul className="mt-3 grid gap-2 text-ink-soft">
                {t.mayItems.map((i) => (
                  <li key={i} className="ps-5 -indent-5">
                    ✓ {i}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="text-sm font-semibold">{t.mayNot}</h3>
              <ul className="mt-3 grid gap-2 text-ink-soft">
                {t.mayNotItems.map((i) => (
                  <li key={i} className="ps-5 -indent-5">
                    ✕ {i}
                  </li>
                ))}
              </ul>
            </div>
            <p className="text-sm text-ink-soft md:col-span-2">
              {t.shape}
              <a className="ms-1 font-medium text-brand hover:underline" href={links.trademark}>
                {t.trademark} →
              </a>
            </p>
          </div>
        </section>
      </div>
    </Base>
  )
}
