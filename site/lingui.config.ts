import { defineConfig } from "@lingui/conf"
import { formatter } from "@lingui/format-po"
import { defaultLocale, locales } from "./src/lib/routes"

export default defineConfig({
  sourceLocale: defaultLocale,
  locales: [...locales],
  fallbackLocales: { default: defaultLocale },
  catalogs: [{ path: "<rootDir>/src/locales/{locale}/messages", include: ["<rootDir>/src", "<rootDir>/server"] }],
  format: formatter({ lineNumbers: false }),
})
