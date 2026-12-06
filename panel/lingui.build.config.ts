import { defineConfig } from "@lingui/conf"

import base from "./lingui.config"

const format = base.format!

export default defineConfig({
  ...base,
  format: {
    ...format,
    parse: async (...args) => {
      const catalog = (await format.parse(...args)) ?? {}
      return Object.fromEntries(Object.entries(catalog).filter(([, message]) => !message.obsolete))
    },
  },
})
