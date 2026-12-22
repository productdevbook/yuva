import type { SitemapEntry } from "@hamur/seo"
import { localeOf, posts as published, slugOf, translatedPosts } from "./blog"
import { docRel, ordered } from "./docs"
import {
  ai,
  blog,
  brand,
  cloudflareEmail,
  contact,
  docsPath,
  home,
  locales,
  post,
  pricing,
  releases,
  status,
  template,
  templates,
} from "./routes"
import { templates as gallery } from "./templates"

export function sitemapEntries(): SitemapEntry[] {
  const docs = ["", ...ordered().map((d) => docRel(d.id)), "api/"].map(docsPath)
  const pages = [
    home,
    pricing,
    ai,
    cloudflareEmail,
    status,
    blog,
    releases,
    brand,
    contact,
    templates,
    ...gallery().map((g) => template(g.slug)),
    ...docs,
  ].flatMap((page) => {
    const alternates = locales.map((l) => ({ hreflang: l, href: page[l] }))
    return locales.map((l) => ({ loc: page[l], alternates }))
  })
  return [...pages, ...[...published(), ...translatedPosts()].map((p) => ({ loc: post(slugOf(p.id), localeOf(p.id)) }))]
}
