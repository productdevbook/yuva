import { pathToFileURL } from "node:url"
import { getImage } from "@hamur/image/react"
import type { ImageMeta } from "hamur"
import Slugger from "github-slugger"
import { markdownToHtml, type HastPluginDefinition } from "satteri"
import {
  bundledLanguages,
  createHighlighter,
  isSpecialLang,
  type BundledLanguage,
  type BundledTheme,
  type CodeToHastOptions,
  type ShikiTransformer,
} from "shiki"
import { callouts } from "./callouts"
import { docFiles, postFiles, type Entry } from "./content"
import { repoLinks } from "./repo-links"

export type Heading = { depth: number; slug: string; text: string }

const fences = [...docFiles(), ...postFiles()].flatMap((entry) =>
  [...entry.body.matchAll(/^\s*```([\w-]+)/gm)].map((m) => m[1]!)
)
const highlighter = await createHighlighter({
  themes: ["github-light", "github-dark"],
  langs: [...new Set(["sh", "tsx", "css", "json", ...fences])].filter((lang) => lang in bundledLanguages),
})

const frame = (lang: string): ShikiTransformer => ({
  pre(node) {
    node.properties.class = String(node.properties.class).replace(/shiki/g, "astro-code")
    node.properties.style = `${node.properties.style}; overflow-x: auto;`
    node.properties.dataLanguage = lang
  },
})

function options(code: string, name: string) {
  const known = isSpecialLang(name) || highlighter.getLoadedLanguages().includes(name)
  if (!known) console.warn(`[markdown] no grammar for "${name}", shown as plain text`)
  const lang = known ? name : "plaintext"
  return [
    code.replace(/\r?\n$/, ""),
    { lang, themes: { light: "github-light", dark: "github-dark" }, transformers: [frame(lang)] },
  ] as [string, CodeToHastOptions<BundledLanguage, BundledTheme>]
}

export const highlight = (code: string, lang: string) => highlighter.codeToHtml(...options(code, lang))

const codeBlocks: HastPluginDefinition = {
  name: "highlight",
  element: {
    filter: ["pre"],
    visit(node, ctx) {
      const code = node.children.find((child) => child.type === "element" && child.tagName === "code")
      if (!code || code.type !== "element") return
      const classes = Array.isArray(code.properties.className) ? code.properties.className : []
      const name = classes.map(String).find((value) => value.startsWith("language-"))
      const root = highlighter.codeToHast(
        ...options(ctx.textContent(code).replace(/\n$/, ""), name?.slice("language-".length) ?? "plaintext")
      )
      return root.children[0] as typeof node
    },
  },
}

const headingIds = (headings: Heading[]): HastPluginDefinition => {
  const slugger = new Slugger()
  return {
    name: "heading-ids",
    element: {
      filter: ["h1", "h2", "h3", "h4", "h5", "h6"],
      visit(node, ctx) {
        const text = ctx.textContent(node)
        const slug = slugger.slug(text)
        headings.push({ depth: Number(node.tagName[1]), slug, text })
        ctx.setProperty(node, "id", slug)
      },
    },
  }
}

const shots = import.meta.glob<ImageMeta>("../assets/shots/*.webp", { eager: true, query: "?meta", import: "default" })

const images: HastPluginDefinition = {
  name: "images",
  element: {
    filter: ["img"],
    visit(node, ctx) {
      const image = shots[String(node.properties.src).replace(/^\.\.\//, "")]
      if (!image) return
      ctx.setProperty(node, "src", getImage(image).url)
      ctx.setProperty(node, "width", image.width)
      ctx.setProperty(node, "height", image.height)
      ctx.setProperty(node, "loading", "lazy")
      ctx.setProperty(node, "decoding", "async")
    },
  },
}

const rendered = new WeakMap<object, { html: string; headings: Heading[] }>()

export function render(entry: Entry<unknown>) {
  let result = rendered.get(entry)
  if (!result) {
    const headings: Heading[] = []
    const { html } = markdownToHtml(entry.body, {
      hastPlugins: [codeBlocks, repoLinks, callouts, images, headingIds(headings)],
      features: { gfm: true, smartPunctuation: true },
      fileURL: pathToFileURL(entry.file),
    }) as { html: string }
    result = { html, headings }
    rendered.set(entry, result)
  }
  return result
}
