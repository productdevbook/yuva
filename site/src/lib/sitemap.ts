import { localeOf, posts as published, slugOf, translatedPosts } from "./blog"
import { docRel, ordered } from "./docs"
import {
  absolute,
  ai,
  blog,
  brand,
  cloudflareEmail,
  contact,
  docsPath,
  home,
  locales,
  post,
  releases,
  status,
  template,
  templates,
} from "./routes"
import { templates as gallery } from "./templates"

export function sitemapXml() {
  const posts = [...published(), ...translatedPosts()].map(
    (p) => `<url><loc>${absolute(post(slugOf(p.id), localeOf(p.id)))}</loc></url>`
  )
  const docs = ["", ...ordered().map((d) => docRel(d.id)), "api/"].map(docsPath)
  const urls = [
    home,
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
  ]
    .flatMap((page) => {
      const alternates = locales
        .map((l) => `<xhtml:link rel="alternate" hreflang="${l}" href="${absolute(page[l])}"/>`)
        .join("")
      return locales.map((l) => `<url><loc>${absolute(page[l])}</loc>${alternates}</url>`)
    })
    .concat(posts)
    .join("")
  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${urls}</urlset>`
}
