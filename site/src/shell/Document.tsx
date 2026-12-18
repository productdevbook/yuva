import { useHead } from "@hamur/adapter-react"
import interCyrillic from "@fontsource-variable/inter/files/inter-cyrillic-wght-normal.woff2?url"
import interLatinExt from "@fontsource-variable/inter/files/inter-latin-ext-wght-normal.woff2?url"
import interLatin from "@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url"
import { msg } from "@lingui/core/macro"
import { createElement, type ReactNode } from "react"
import { i18nFor } from "#app/i18n"
import { bcp47, dir, type Locale } from "#app/lib/routes"
import { themeScript } from "#app/shell/theme"

const latinExt: Locale[] = ["tr", "pl", "cs", "sk", "hr", "sl", "ro", "hu"]
const cyrillic: Locale[] = ["ru", "uk"]

export default function Document({ locale, children }: { locale: Locale; children: ReactNode }) {
  const preload = [
    interLatin,
    ...(latinExt.includes(locale) ? [interLatinExt] : []),
    ...(cyrillic.includes(locale) ? [interCyrillic] : []),
  ]
  useHead({
    htmlAttrs: { lang: bcp47[locale], dir: dir(locale) },
    bodyAttrs: { class: "min-h-dvh overflow-x-clip bg-paper" },
    meta: [
      { name: "color-scheme", content: "light dark" },
      { name: "theme-color", content: "#f8f8f6", media: "(prefers-color-scheme: light)" },
      { name: "theme-color", content: "#161616", media: "(prefers-color-scheme: dark)" },
    ],
    link: [
      ...preload.map((href) => ({
        rel: "preload",
        href,
        as: "font",
        type: "font/woff2",
        crossorigin: "anonymous" as const,
      })),
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
      { rel: "alternate", type: "application/rss+xml", title: "Yuva blog", href: "/blog/rss.xml" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
    ],
    script: [
      { innerHTML: themeScript },
      { src: "https://app.useyuva.com/yuva-analytics.js", defer: "", "data-key": "yuva_ak_kRyCPt6pUzxjtJ_QuRg4FVbP" },
      { src: "https://app.useyuva.com/yuva.js", async: "", tagPosition: "bodyClose" },
      { src: "https://app.useyuva.com/yuva-status.js", async: "", tagPosition: "bodyClose" },
    ],
  })
  return (
    <>
      <a
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-full focus:bg-ink focus:px-4 focus:py-2 focus:text-paper"
        href="#main"
      >
        {i18nFor(locale)._(msg`Skip to content`)}
      </a>
      {children}
      {createElement("yuva-chat", {
        channel: "yuva_pk_OZ33Z-rvQRImHtjRS8PbtBQS",
        server: "https://app.useyuva.com",
        locale,
      })}
    </>
  )
}
