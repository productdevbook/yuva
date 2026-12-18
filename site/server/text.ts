import fs from "node:fs"
import path from "node:path"
import { defineHandler, feed, getRouterParam } from "hamur/server"
import { posts, slugOf } from "#app/lib/blog"
import { llmsFullTxt, llmsTxt } from "#app/lib/llms"
import { specPath } from "#app/lib/openapi"
import { locales, post } from "#app/lib/routes"
import { searchIndex } from "#app/lib/search"
import { sitemapEntries } from "#app/lib/sitemap"
import { missing, respond } from "./respond"

const plain = "text/plain; charset=utf-8"
const scalarFile = path.resolve("node_modules/@scalar/api-reference/dist/browser/standalone.js")

export const sitemap = defineHandler({ route: "/_sitemap", method: "GET", handler: sitemapEntries })
export const rss = defineHandler({
  route: "/blog/rss.xml",
  method: "GET",
  raw: true,
  handler: feed(() => ({
    title: "Yuva blog",
    description: "News, release stories and notes from building Yuva.",
    items: posts().map((p) => ({
      title: p.title,
      link: post(slugOf(p.id)),
      description: p.description,
      published: p.date,
    })),
  })),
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
