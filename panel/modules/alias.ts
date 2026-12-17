import { existsSync, readdirSync, statSync } from "node:fs"
import { basename, dirname } from "node:path"
import { addImportHook, defineModule } from "hamur/kit"

const src = new URL("../src/", import.meta.url).pathname
const endings = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]

// Bun's own resolver ignores case: "mapping" finds Mapping.tsx beside mapping.ts and then opens mapping.tsx.
const isFile = (path: string) =>
  existsSync(path) && statSync(path).isFile() && readdirSync(dirname(path)).includes(basename(path))

export const sourceFile = (specifier: string) =>
  specifier.startsWith("@/") ? endings.map((ending) => src + specifier.slice(2) + ending).find(isFile) : undefined

export default defineModule({
  meta: { name: "alias" },
  setup() {
    addImportHook({
      name: "alias",
      filter: { id: /^@\// },
      resolve({ path }) {
        const file = sourceFile(path)
        return file ? { path: file } : undefined
      },
    })
  },
})
