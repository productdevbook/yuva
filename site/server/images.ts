import fs from "node:fs"
import { msg } from "@lingui/core/macro"
import { defineHandler, getRouterParam } from "hamur/server"
import { i18nFor } from "#app/i18n"
import { localeOf } from "#app/lib/blog"
import { logoSvg } from "#app/lib/brand"
import { postFiles } from "#app/lib/content"
import { markSvg, ogSvg, renderPng } from "#app/lib/graphics"
import { iconSvg } from "#app/lib/icon"
import { bcp47, locales, type Locale } from "#app/lib/routes"
import { socialIcons } from "#app/lib/templates"
import { missing, respond } from "./respond"

const svg = (body: string) => respond(body, "image/svg+xml")
const png = (body: BodyInit) => respond(body, "image/png")

const glyphs: Locale[] = [
  "en",
  "ca",
  "cs",
  "da",
  "de",
  "el",
  "es",
  "es-MX",
  "fi",
  "fr",
  "fr-CA",
  "hr",
  "hu",
  "id",
  "it",
  "ms",
  "nb",
  "nl",
  "pl",
  "pt-BR",
  "pt-PT",
  "ro",
  "ru",
  "sk",
  "sl",
  "sv",
  "tr",
  "uk",
  "vi",
]

export const favicon = defineHandler({
  route: "/favicon.svg",
  method: "GET",
  raw: true,
  handler: () => svg(iconSvg(32)),
})
export const icon = defineHandler({
  route: "/brand/yuva-icon.svg",
  method: "GET",
  raw: true,
  handler: () => svg(iconSvg(1024)),
})
export const iconSquare = defineHandler({
  route: "/brand/yuva-icon-square.svg",
  method: "GET",
  raw: true,
  handler: () => svg(iconSvg(1024, "square")),
})
export const logo = defineHandler({
  route: "/brand/yuva-logo.svg",
  method: "GET",
  raw: true,
  handler: () => svg(logoSvg("#0b0b0f")),
})
export const logoWhite = defineHandler({
  route: "/brand/yuva-logo-white.svg",
  method: "GET",
  raw: true,
  handler: () => svg(logoSvg("#ffffff")),
})
export const iconPng = defineHandler({
  route: "/brand/yuva-icon-1024.png",
  method: "GET",
  raw: true,
  handler: () => png(renderPng(iconSvg(1024, "square"), 1024)),
})
export const appleTouchIcon = defineHandler({
  route: "/apple-touch-icon.png",
  method: "GET",
  raw: true,
  handler: () => png(renderPng(markSvg(180), 180)),
})

export const socialIcon = defineHandler({
  route: "/i/s/:file",
  method: "GET",
  raw: true,
  handler(_, { event }) {
    const found = socialIcons().find((i) => i.name === getRouterParam(event, "file"))
    if (!found) throw missing()
    return png(fs.readFileSync(found.file))
  },
})

export const ogImage = defineHandler({
  route: "/og/:file",
  method: "GET",
  raw: true,
  handler(_, { event }) {
    const lang = locales.find((l) => `${l}.png` === getRouterParam(event, "file"))
    if (!lang) throw missing()
    const i18n = i18nFor(glyphs.includes(lang) ? lang : "en")
    const image = ogSvg(
      i18n._(msg`One inbox for every product you run.`),
      i18n._(msg`Open-source customer messaging`),
      i18n._(msg`E-mail · live chat · in-app · self-hosted`)
    )
    return png(renderPng(image, 1200))
  },
})

export const ogPost = defineHandler({
  route: "/og/blog/**:path",
  method: "GET",
  raw: true,
  handler({ path }: { path: string[] }) {
    const found = postFiles().find((p) => `${p.id}.png` === path.join("/"))
    if (!found) throw missing()
    const { title, author, date } = found
    const day = new Intl.DateTimeFormat(bcp47[localeOf(found.id)], { dateStyle: "long", timeZone: "UTC" }).format(
      new Date(date)
    )
    return png(renderPng(ogSvg(title, "Yuva blog", `${day} · ${author}`), 1200))
  },
})
