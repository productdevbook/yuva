import { readFileSync } from "node:fs"
import { addTransform, defineModule } from "hamur/kit"

import { sourceFile } from "./alias"

const app = new URL("../app/", import.meta.url).pathname
const shell = ["@/app/Gate", "@/app/AppShell"]

const scanner = new Bun.Transpiler({ loader: "tsx" })

function reach(files: string[], lazy: boolean) {
  const found = new Set<string>()
  const queue = [...files]
  for (let file = queue.pop(); file; file = queue.pop()) {
    if (found.has(file)) continue
    found.add(file)
    for (const { path, kind } of scanner.scanImports(readFileSync(file))) {
      const target = path.startsWith("@/") ? sourceFile(path) : ""
      if (/\.tsx?$/.test(target) && (lazy || kind !== "dynamic-import")) queue.push(target)
    }
  }
  return found
}

// Bun makes one chunk for each set of entries that share a module. With the shell imported by every module outside it,
// the shell's modules have one such set and the first load is a few files, not a hundred.
export default defineModule({
  meta: { name: "chunks" },
  setup() {
    const pages = [...new Bun.Glob("pages/**/*.tsx").scanSync(app)].map((file) => app + file)
    const first = reach([`${app}app.tsx`, ...shell.map((path) => sourceFile(path))], false)
    const layouts = [`${app}pages/(gate).tsx`, `${app}pages/(gate)/(shell).tsx`]
    const later = new Set([...reach(pages, true)].filter((file) => !first.has(file) && !layouts.includes(file)))
    const imports = shell.map((path) => `\nimport ${JSON.stringify(path)}`).join("")
    addTransform({
      name: "shell-chunk",
      target: "client",
      enforce: "pre",
      filter: { id: /\.tsx?$/ },
      transform: (code, { id, dev }) => (!dev && later.has(id) ? code + imports : undefined),
    })
  },
})
