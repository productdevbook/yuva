import { definePlugin } from "hamur/app"

import { readVersion } from "@/app/Root"
import { activate, initialLocale } from "@/i18n"
import { startPwa } from "@/lib/pwa"
import { startTheme } from "@/lib/theme"

export default definePlugin(async (app) => {
  await activate(initialLocale())
  startTheme()
  startPwa(app)
  readVersion()
})
