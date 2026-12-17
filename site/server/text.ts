import fs from "node:fs"
import path from "node:path"
import { defineHandler, getRouterParam } from "hamur/server"
import { llmsFullTxt, llmsTxt } from "#app/lib/llms"
import { specPath } from "#app/lib/openapi"
import { absolute, locales } from "#app/lib/routes"
import { rssXml } from "#app/lib/rss"
import { searchIndex } from "#app/lib/search"
import { sitemapXml } from "#app/lib/sitemap"
import { missing, respond } from "./respond"

const plain = "text/plain; charset=utf-8"
const scalarFile = path.resolve("node_modules/@scalar/api-reference/dist/browser/standalone.js")

export const robots = defineHandler({
  route: "/robots.txt",
  method: "GET",
  raw: true,
  handler: () => respond(`User-agent: *\nAllow: /\n\nSitemap: ${absolute("/sitemap.xml")}\n`, plain),
})
export const sitemap = defineHandler({
  route: "/sitemap.xml",
  method: "GET",
  raw: true,
  handler: () => respond(sitemapXml(), "application/xml"),
})
export const rss = defineHandler({
  route: "/blog/rss.xml",
  method: "GET",
  raw: true,
  handler: () => respond(rssXml(), "application/xml"),
})
export const llms = defineHandler({
  route: "/llms.txt",
  method: "GET",
  raw: true,
  handler: () => respond(llmsTxt(), plain),
})
export const llmsFull = defineHandler({
  route: "/llms-full.txt",
  method: "GET",
  raw: true,
  handler: () => respond(llmsFullTxt(), plain),
})
export const contract = defineHandler({
  route: "/openapi.yaml",
  method: "GET",
  raw: true,
  handler: () => respond(fs.readFileSync(specPath, "utf8"), "application/yaml; charset=utf-8"),
})
export const scalar = defineHandler({
  route: "/docs/api/scalar.js",
  method: "GET",
  raw: true,
  handler: () => respond(fs.readFileSync(scalarFile, "utf8"), "text/javascript; charset=utf-8"),
})
export const search = defineHandler({
  route: "/docs/search.json",
  method: "GET",
  raw: true,
  handler: () => respond(searchIndex("en"), "application/json"),
})
export const searchLocale = defineHandler({
  route: "/:locale/docs/search.json",
  method: "GET",
  raw: true,
  handler(_, { event }) {
    const locale = locales.find((l) => l === getRouterParam(event, "locale"))
    if (!locale) throw missing()
    return respond(searchIndex(locale), "application/json")
  },
})
