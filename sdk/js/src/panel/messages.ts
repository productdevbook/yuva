import type { Messages } from "@lingui/core"

declare const YUVA_PANEL_LOCALES: string | undefined

export const loadMessages = (locale: string): Promise<Messages | undefined> =>
  typeof YUVA_PANEL_LOCALES === "string"
    ? import(/* @vite-ignore */ new URL(localeFile(YUVA_PANEL_LOCALES, locale), import.meta.url).href).then(
        (module: { messages: Messages }) => module.messages
      )
    : import("../catalogs/panel").then((module) => module.catalogs[locale])

const localeFile = (map: string, locale: string): string =>
  (JSON.parse(map) as Record<string, string>)[locale] ?? "about:blank"
