import interLatinExt from "@fontsource-variable/inter/files/inter-latin-ext-wght-normal.woff2?url"
import interLatin from "@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url"

import { darkenTree, parseColor } from "@/lib/emailDark"
import { cidOf } from "@/lib/emailParts"

export function prepare(html: string, images: boolean, inline: ReadonlyMap<string, string>, page?: string) {
  const doc = new DOMParser().parseFromString(html, "text/html")
  for (const img of doc.querySelectorAll("img[src]")) {
    const id = cidOf(img.getAttribute("src") ?? "")
    const url = id ? inline.get(id) : undefined
    if (url) img.setAttribute("src", new URL(url, window.location.origin).href)
  }
  if (!images) {
    const own = `${window.location.origin}/v1/attachments/`
    const kept = (v: string | null) => !v || v.startsWith(own) || /^\s*(data|cid):/i.test(v)
    for (const el of doc.querySelectorAll("img, [background]")) {
      if (!kept(el.getAttribute("src"))) el.removeAttribute("src")
      if (!kept(el.getAttribute("background"))) el.removeAttribute("background")
      el.removeAttribute("srcset")
    }
  }
  const base = page ? parseColor(page) : undefined
  if (base) darkenTree(doc.body, base)
  return doc.body.innerHTML
}

export type Look = {
  dark: boolean
  font: string
  size: string
  line: string
  fg: string
  muted: string
  border: string
  link: string
  code: string
  card: string
}

export function readingStyle(l: Look) {
  return `:root{color-scheme:${l.dark ? "dark" : "light"}}
html,body{margin:0;padding:0;background:transparent;overflow:hidden}
body{font-family:${l.font};font-size:${l.size};line-height:${l.line};color:${l.fg};overflow-wrap:anywhere;word-break:break-word}
#y{display:flow-root}
#y *,#y *::before,#y *::after{box-sizing:border-box;max-width:100%}
img{height:auto!important}
img:not([src]),img[src^="cid:"],img[width="0"],img[width="1"],img[height="0"],img[height="1"]{display:none}
${l.dark ? "img[src]{background:#ededf0;padding:2px;border-radius:4px}" : ""}
table{display:block;width:auto!important;max-width:100%;overflow-x:auto;table-layout:auto;border-collapse:collapse}
td,th{width:auto!important;min-width:0;vertical-align:top;text-align:start;overflow-wrap:normal;word-break:normal}
td,th{padding:.375em .75em}
td:first-child,th:first-child{padding-inline-start:0}td:last-child,th:last-child{padding-inline-end:0}
tr+tr>td,tr+tr>th{border-top:1px solid ${l.border}}thead>tr:last-child>*{border-bottom:1px solid ${l.border}}
th{font-weight:600}
pre{white-space:pre-wrap;font-family:ui-monospace,"SF Mono",Menlo,monospace;font-size:.9em;background:${l.code};padding:.5em .75em;border-radius:6px}
code{font-family:ui-monospace,"SF Mono",Menlo,monospace;font-size:.9em}
a{color:${l.link};text-decoration:underline;text-underline-offset:3px}
h1,h2,h3,h4,h5,h6{font-size:1em;font-weight:600;margin:1em 0 .4em}
h1{font-size:1.25em}h2{font-size:1.125em}
hr{border:0;border-top:1px solid ${l.border};margin:1em 0}
blockquote{margin:.5em 0;padding-left:.75em;border-left:2px solid ${l.border};color:${l.muted}}
#y>:first-child,p:first-child{margin-top:0}#y>:last-child,p:last-child{margin-bottom:0}`
}

const INTER = [
  {
    url: interLatinExt,
    range:
      "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF",
  },
  {
    url: interLatin,
    range:
      "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD",
  },
]

let inter: Promise<{ data: ArrayBuffer; range: string }[]> | undefined

function interFaces() {
  inter ??= Promise.all(
    INTER.map(async (f) => ({ data: await (await fetch(f.url)).arrayBuffer(), range: f.range }))
  ).catch(() => [])
  return inter
}

// The frame's CSP allows fonts only from data:, so the panel's font goes in as bytes, which no fetch from the frame needs.
export async function addFonts(win: Window & typeof globalThis, doc: Document) {
  const faces = await interFaces()
  await Promise.all(
    faces.map((f) => {
      const face = new win.FontFace("Inter Variable", f.data.slice(0), { weight: "100 900", unicodeRange: f.range })
      doc.fonts.add(face)
      return face.load().catch(() => undefined)
    })
  )
}
