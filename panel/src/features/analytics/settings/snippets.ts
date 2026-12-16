import { hasApps } from "@/features/analytics/text"
import type { AnalyticsProperty } from "@/lib/api"

export type SnippetTab =
  | "html"
  | "react"
  | "nuxt"
  | "other"
  | "swift"
  | "kotlin"
  | "go"
  | "curl"
  | "events"
  | "optout"
  | "consent"
  | "domain"

const WEB: SnippetTab[] = ["html", "react", "nuxt", "other"]
const APPS: SnippetTab[] = ["swift", "kotlin"]
const SERVER: SnippetTab[] = ["go", "curl"]
const WEB_MORE: SnippetTab[] = ["events", "optout", "consent", "domain"]

export function tabsFor(p: AnalyticsProperty): SnippetTab[] {
  const web = p.platforms.includes("web")
  return [...(web ? WEB : []), ...APPS, ...SERVER, ...(web ? WEB_MORE : [])]
}

type Values = {
  server: string
  key: string
  id: string
  page: string
  release: string | null
  optOut: string
  optIn: string
  scripts?: { script: string; consent_script: string }
}

export function examplePage(p: AnalyticsProperty) {
  const host = p.domains.find((d) => !d.startsWith("*.")) ?? p.domains[0]?.replace(/^\*\./, "")
  if (p.platforms.includes("web") || !hasApps(p)) return `https://${host ?? "example.com"}/signup`
  return "app://com.example.app/Signup"
}

export function snippet(tab: SnippetTab, v: Values) {
  const { server, key, optOut, optIn } = v
  const script = `${server}${v.scripts?.script ?? "/yuva-analytics.js"}`
  const consentScript = `${server}${v.scripts?.consent_script ?? "/yuva-analytics-consent.js"}`
  switch (tab) {
    case "html":
      return `<script defer data-key="${key}" src="${script}"></script>`
    case "react":
      return [
        `// npm install useyuva`,
        `// app/layout.tsx in Next.js, or your root component`,
        `import { YuvaAnalytics } from "useyuva/react"`,
        ``,
        `export default function RootLayout({ children }: { children: React.ReactNode }) {`,
        `  return (`,
        `    <html>`,
        `      <body>`,
        `        {children}`,
        `        <YuvaAnalytics server="${server}" publicKey="${key}" />`,
        `      </body>`,
        `    </html>`,
        `  )`,
        `}`,
      ].join("\n")
    case "nuxt":
      return [
        `// npm install useyuva`,
        `// nuxt.config.ts`,
        `export default defineNuxtConfig({`,
        `  modules: ["useyuva/nuxt"],`,
        `  yuva: {`,
        `    server: "${server}",`,
        `    analytics: { key: "${key}" },`,
        `  },`,
        `})`,
      ].join("\n")
    case "other":
      return [
        `// npm install useyuva`,
        `// Vue: main.ts. Astro: a <script> in your layout. Anything else: your entry file.`,
        `import { createAnalytics } from "useyuva/analytics"`,
        ``,
        `createAnalytics({ server: "${server}", key: "${key}" })`,
      ].join("\n")
    case "swift":
      return [
        `// Package.swift`,
        `.package(`,
        `    url: "https://github.com/productdevbook/yuva",`,
        `    ${v.release ? `exact: "${v.release}"` : `branch: "main"`}`,
        `),`,
        `.product(name: "YuvaAnalytics", package: "yuva"),`,
        ``,
        `import SwiftUI`,
        `import YuvaAnalytics`,
        ``,
        `@main`,
        `struct MyApp: App {`,
        `    init() {`,
        `        YuvaAnalytics.configure(YuvaAnalyticsConfiguration(`,
        `            serverURL: URL(string: "${server}")!,`,
        `            key: "${key}"`,
        `        ))`,
        `    }`,
        ``,
        `    var body: some Scene {`,
        `        WindowGroup {`,
        `            HomeView()`,
        `                .yuvaScreen("Home")`,
        `        }`,
        `    }`,
        `}`,
        ``,
        `// UIKit: YuvaAnalytics.screen("Settings") in viewDidAppear`,
        `YuvaAnalytics.track(`,
        `    "Purchase",`,
        `    props: ["plan": "pro"],`,
        `    revenue: YuvaRevenue(amount: 9.99, currency: "EUR")`,
        `)`,
      ].join("\n")
    case "kotlin":
      return [
        `// settings.gradle.kts: maven("https://jitpack.io")`,
        `implementation("com.github.productdevbook:yuva-analytics:${v.release ? `v${v.release}` : "main-SNAPSHOT"}")`,
        ``,
        `import dev.yuva.analytics.TrackScreen`,
        `import dev.yuva.analytics.YuvaAnalytics`,
        `import dev.yuva.analytics.YuvaAnalyticsConfiguration`,
        `import dev.yuva.analytics.YuvaRevenue`,
        ``,
        `class MyApp : Application() {`,
        `    override fun onCreate() {`,
        `        super.onCreate()`,
        `        YuvaAnalytics.configure(`,
        `            this,`,
        `            YuvaAnalyticsConfiguration(serverUrl = "${server}", key = "${key}"),`,
        `        )`,
        `    }`,
        `}`,
        ``,
        `@Composable`,
        `fun HomeScreen() {`,
        `    TrackScreen("Home")`,
        `    // ...`,
        `}`,
        ``,
        `YuvaAnalytics.track(`,
        `    "Purchase",`,
        `    props = mapOf("plan" to "pro"),`,
        `    revenue = YuvaRevenue(BigDecimal("9.99"), "EUR"),`,
        `)`,
      ].join("\n")
    case "go":
      return [
        `// go get github.com/productdevbook/yuva/sdk/go/analytics`,
        `import "github.com/productdevbook/yuva/sdk/go/analytics"`,
        ``,
        `yuva, err := analytics.New(analytics.Config{`,
        `\tBaseURL:    "${server}",`,
        `\tAPIKey:     os.Getenv("YUVA_API_KEY"), // a key with analytics:write`,
        `\tPropertyID: "${v.id}",`,
        `})`,
        `if err != nil {`,
        `\tlog.Fatal(err)`,
        `}`,
        `defer yuva.Close(context.Background())`,
        ``,
        `// in a handler: the visitor's address and browser come from r`,
        `yuva.Track(r, analytics.Event{`,
        `\tName:  "Signup",`,
        `\tProps: map[string]any{"plan": "pro"},`,
        `})`,
      ].join("\n")
    case "curl":
      return [
        `curl ${server}/v1/analytics/properties/${v.id}/events \\`,
        `  -H "Authorization: Bearer $YUVA_API_KEY" \\`,
        `  -H "Content-Type: application/json" \\`,
        `  -d '{`,
        `    "events": [{`,
        `      "name": "Signup",`,
        `      "url": "${v.page}",`,
        `      "ip": "203.0.113.7",`,
        `      "user_agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",`,
        `      "props": { "plan": "pro" }`,
        `    }]`,
        `  }'`,
        ``,
        `# {"accepted": 1, "errors": []}`,
      ].join("\n")
    case "events":
      return [
        `<!-- data-outbound, data-files and data-chat are each optional -->`,
        `<script defer data-key="${key}" data-outbound data-files data-chat src="${script}"></script>`,
        ``,
        `<script>`,
        `  // a custom event with props and revenue (amount in the currency, never converted)`,
        `  window.yuva.track("Signup", {`,
        `    props: { plan: "pro", seats: 3 },`,
        `    revenue: { amount: "29.90", currency: "EUR" },`,
        `  })`,
        `  // on your 404 page`,
        `  window.yuva.notFound()`,
        `</script>`,
        ``,
        `// React: <YuvaAnalytics server="${server}" publicKey="${key}" outbound files chat />`,
        `// then const { track } = useYuvaAnalytics()`,
      ].join("\n")
    case "optout":
      return [`<a href="#yuva-optout">${optOut}</a>`, `<a href="#yuva-optin">${optIn}</a>`].join("\n")
    case "consent":
      return [
        `<!-- with the persistent or identify consent features, load ${consentScript} instead -->`,
        `<script defer data-key="${key}" data-consent="required" src="${script}"></script>`,
        ``,
        `<script>`,
        `  // in your consent tool's callback, once the visitor agreed to analytics`,
        `  window.yuva.consent({ analytics: true })`,
        `  // or instead, with the consent script, if they also agreed to be recognised on later visits`,
        `  window.yuva.consent({ analytics: true, persistent: true })`,
        `  // and after sign-in, with a fresh identity token from your backend`,
        `  window.yuva.identify(token)`,
        `  // before the script has loaded, queue the call instead`,
        `  ;(window.yuvaq = window.yuvaq || []).push(["consent", { analytics: true }])`,
        `</script>`,
      ].join("\n")
    case "domain":
      return [
        `# nginx, in your site's server block`,
        `location = /yuva-analytics.js {`,
        `  proxy_pass ${server}/yuva-analytics.js;`,
        `  proxy_ssl_server_name on;`,
        `}`,
        `location /client/v1/analytics/ {`,
        `  proxy_pass ${server}/client/v1/analytics/;`,
        `  proxy_ssl_server_name on;`,
        `  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`,
        `}`,
        ``,
        `<script defer data-key="${key}" src="/yuva-analytics.js"></script>`,
      ].join("\n")
  }
}
