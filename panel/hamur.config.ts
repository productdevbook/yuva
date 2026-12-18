import fonts from "@hamur/fonts"
import pwa from "@hamur/pwa"
import tailwind from "@hamur/tailwind"
import { defineConfig } from "hamur"

import alias from "./modules/alias"
import browser from "./modules/browser"
import chunks from "./modules/chunks"
import css from "./modules/css"
import dist from "./modules/dist"
import emojibase from "./modules/emojibase"
import lingui from "./modules/lingui"
import navigation from "./modules/navigation"

const server = "http://127.0.0.1:8809"
const proxied = [
  "/v1/**",
  "/client/v1/**",
  "/healthz",
  "/readyz",
  "/ingress/**",
  "/r/**",
  "/i/**",
  "/email-templates/**",
  "/yuva.js",
  "/yuva-chat.js",
  "/migrations/sign-in/callback",
]

export default defineConfig(({ dev }) => ({
  framework: "react",
  preset: "static",
  // renderComponent of hamur/test returns nothing for an app without SSR.
  ssr: process.env.NODE_ENV === "test",
  use: [
    alias(),
    browser(),
    chunks(),
    lingui(),
    emojibase(),
    tailwind(),
    fonts({ priority: ["npm"] }),
    css(),
    pwa(),
    navigation(),
    dist(),
  ],
  app: {
    rootId: "root",
    caseSensitive: false,
    routeAnnouncer: false,
    navigation: { focus: "none" },
    update: { pollInterval: false, reloadOnNavigate: false },
    link: { activeClass: "", exactActiveClass: "", pendingClass: "", prefetch: false },
    head: {
      title: "Yuva",
      htmlAttrs: { lang: "en" },
      hydrationSafe: ["lang"],
      meta: [
        { name: "viewport", content: "width=device-width, initial-scale=1.0" },
        { name: "color-scheme", content: "light dark" },
        { name: "theme-color", media: "(prefers-color-scheme: light)", content: "#faf8f6" },
        { name: "theme-color", media: "(prefers-color-scheme: dark)", content: "#151312" },
      ],
      link: [
        { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
        { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      ],
      script: [{ src: "/theme.js" }],
    },
    manifest: {
      id: "/",
      name: "Yuva",
      short_name: "Yuva",
      description: "Customer conversations from e-mail, live chat and apps in one inbox.",
      start_url: "/",
      scope: "/",
      display: "standalone",
      background_color: "#faf8f6",
      theme_color: "#faf8f6",
      icons: [
        { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
        { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
        { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
        { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        { src: "/favicon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      ],
    },
  },
  serviceWorker: { register: false },
  build: { minChunkSize: 32768 },
  devServer: { port: 5173 },
  ...(dev ? { routeRules: Object.fromEntries(proxied.map((path) => [path, { proxy: server + path }])) } : {}),
}))
