import type { BunPlugin } from "bun"
import { addBunPlugin, defineModule } from "hamur/kit"
import { existsSync } from "node:fs"
import { join } from "node:path"

const root = join(import.meta.dirname, "../src/shadcn")
const targets: [RegExp, string][] = [
  [/^@\/components\/ui\/(.+)$/, "ui/$1"],
  [/^@\/components\/(yuva-.+)$/, "registry/components/$1"],
  [/^@\/hooks\/(.+)$/, "registry/hooks/$1"],
  [/^@\/lib\/(yuva-.+)$/, "registry/lib/$1"],
  [/^@\/lib\/utils$/, "utils"],
  [/^#app\/shadcn\/(registry\/.+)$/, "$1"],
]

// The registry is a symlink out of site/. Bun would follow it and look for react next to the real files, where no
// package is installed, so the path through the symlink is kept.
const aliases: BunPlugin = {
  name: "shadcn-aliases",
  setup(build) {
    build.onResolve({ filter: /^(@\/(components|hooks|lib)|#app\/shadcn\/registry)\// }, ({ path }) => {
      const target = targets.find(([pattern]) => pattern.test(path))
      if (!target) return
      const file = join(root, path.replace(...target))
      return { path: [`${file}.tsx`, `${file}.ts`].find(existsSync) ?? file }
    })
  },
}

export default defineModule({
  meta: { name: "shadcn" },
  setup() {
    addBunPlugin(aliases)
  },
})
