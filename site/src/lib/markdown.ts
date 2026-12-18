import path from "node:path"
import type { ContentEntry, ContentFile, PageEntry } from "@hamur/content"
import type { MdElement, MdNode, MdRoot } from "hamur/markdown"
import { bundledLanguages, createHighlighter, isSpecialLang, type BundledLanguage, type ShikiTransformer } from "shiki"
import { repoLink } from "./repo-links"

const highlighter = await createHighlighter({
  themes: ["github-light", "github-dark"],
  langs: ["sh", "tsx", "css", "json"],
})

const frame = (lang: string): ShikiTransformer => ({
  pre(node) {
    node.properties.class = String(node.properties.class).replace(/shiki/g, "astro-code")
    node.properties.style = `${node.properties.style}; overflow-x: auto;`
    node.properties.dataLanguage = lang
  },
})

export const highlight = (code: string, lang: string) =>
  highlighter.codeToHtml(code.replace(/\r?\n$/, ""), {
    lang,
    themes: { light: "github-light", dark: "github-dark" },
    transformers: [frame(lang)],
  })

async function grammar(name = "plaintext") {
  if (name in bundledLanguages) await highlighter.loadLanguage(name as BundledLanguage)
  else if (!isSpecialLang(name)) console.warn(`[markdown] no grammar for "${name}", shown as plain text`)
  return name in bundledLanguages || isSpecialLang(name) ? name : "plaintext"
}

const childrenOf = (node: MdElement) => node.slice(2) as MdNode[]
const textOf = (node: MdNode): string => (typeof node === "string" ? node : childrenOf(node).map(textOf).join(""))

const inline = new Set(["em", "strong", "del", "a"])

/** Curly quotes, dashes and ellipses in `text`, which starts at `start` of `page`; a quote opens or closes by its neighbours there. */
const smart = (text: string, page = text, start = 0) =>
  text.replace(/\.\.\.|---|--|["']/g, (mark, at: number) => {
    if (mark === "...") return "…"
    if (mark === "---") return "—"
    if (mark === "--") return "–"
    const opens = /^$|[\s([{<\-/–—"'“‘]/.test(page[start + at - 1] ?? "") && /\S/.test(page[start + at + 1] ?? "")
    return mark === '"' ? (opens ? "“" : "”") : opens ? "‘" : "’"
  })

function smartPunctuation(root: MdRoot) {
  let page = ""
  const texts: [MdElement, number, number][] = []
  const read = (node: MdElement) => {
    const edge = inline.has(node[0]) ? "" : "\n"
    page += edge
    childrenOf(node).forEach((child, i) => {
      if (typeof child !== "string") return ["code", "img", "html"].includes(child[0]) ? (page += "x") : read(child)
      texts.push([node, i + 2, page.length])
      page += child
    })
    page += edge
  }
  read(root)
  for (const [node, i, start] of texts) node[i] = smart(node[i] as string, page, start)
}

const marker = /^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/

export async function afterParse({ file, entry }: { file: ContentFile; entry: ContentEntry }) {
  const { body, headings } = entry as PageEntry
  const from = path.resolve(file.path)
  const visit = async (node: MdNode) => {
    if (typeof node === "string") return
    const [tag, props] = node
    if (tag === "a" && typeof props.href === "string") props.href = repoLink(props.href, from)
    if (tag === "pre") {
      const lang = await grammar(props.language as string | undefined)
      return void node.splice(0, node.length, "html", {}, highlight(textOf(node).replace(/\n$/, ""), lang))
    }
    const label = tag === "blockquote" && textOf(node).match(marker)?.[1]
    if (label) {
      props.class = `callout callout-${label.toLowerCase()}`
      props["data-label"] = label[0] + label.slice(1).toLowerCase()
      const first = node.find((child) => Array.isArray(child) && child[0] === "p") as MdElement
      first[2] = (first[2] as string).replace(marker, "")
    }
    for (const child of childrenOf(node)) await visit(child)
  }
  smartPunctuation(body)
  await visit(body)
  for (const heading of headings) heading.text = smart(heading.text)
  entry.source = file.body.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "")
}
