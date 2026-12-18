import { existsSync } from "node:fs"
import path from "node:path"
import { defaultLocale, locales, REPO } from "./routes"

const repoRoot = path.resolve("..")
const docsDir = path.join(repoRoot, "docs")

const localeDirs = locales.filter((l) => l !== defaultLocale).map((l) => path.join(docsDir, l))

function resolve(from: string, target: string) {
  const dir = path.dirname(from)
  const absolute = path.resolve(dir, target)
  if (!localeDirs.includes(dir) || path.dirname(absolute) === dir || existsSync(absolute)) return absolute
  return path.resolve(docsDir, target)
}

export function repoLink(href: string, from: string) {
  if (/^([a-z][a-z0-9+.-]*:|#|\/)/i.test(href)) return href
  const [target = "", hash] = href.split("#")
  const absolute = resolve(from, target)
  const relative = path.relative(repoRoot, absolute)
  if (relative.startsWith("..")) return href
  const anchor = hash ? `#${hash}` : ""
  if ([docsDir, ...localeDirs].includes(path.dirname(absolute)) && absolute.endsWith(".md"))
    return `/docs/${path.basename(absolute, ".md")}/${anchor}`
  return `${REPO}/blob/main/${relative.split(path.sep).join("/")}${anchor}`
}
