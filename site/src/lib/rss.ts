import { posts, slugOf } from "./blog"
import { absolute, post } from "./routes"

const entities: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }
const escape = (text: string) => text.replace(/[&<>"']/g, (c) => entities[c]!)
const tag = (name: string, text: string) => `<${name}>${escape(text)}</${name}>`

export function rssXml() {
  const items = posts().map((p) => {
    const link = absolute(post(slugOf(p.id)))
    return `<item>${tag("title", p.data.title)}${tag("link", link)}<guid isPermaLink="true">${escape(link)}</guid>${tag("description", p.data.description)}${tag("pubDate", p.data.date.toUTCString())}</item>`
  })
  const head = [
    tag("title", "Yuva blog"),
    tag("description", "News, release stories and notes from building Yuva."),
    tag("link", absolute("/")),
  ]
  return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel>${head.join("")}${items.join("")}</channel></rss>`
}
