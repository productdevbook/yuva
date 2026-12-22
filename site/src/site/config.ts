import { APP_URL, locales, VERSION } from "#app/lib/routes"

export const site = {
  version: VERSION,
  server: APP_URL,
  image: `ghcr.io/productdevbook/yuva:${VERSION}`,
  chart: "oci://ghcr.io/productdevbook/charts/yuva",
  kotlin: `com.github.productdevbook:yuva:v${VERSION}`,
  registry: "io.github.productdevbook/yuva",
  languages: locales.length,
  limits: {
    analyticsEvents: 1_000_000,
    analyticsProperties: 50,
    mcpPerMinute: 600,
    broadcastPerSecond: 5,
    reportMonths: 13,
    webhookSeconds: 10,
    webhookRetryHours: 24,
    helpCards: 3,
    tokenHours: 1,
    refreshDays: 30,
  },
  price: { hosted: 0, selfHosted: 0 },
}
