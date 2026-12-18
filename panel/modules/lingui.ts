import { createCompiledCatalog, getCatalogForFile, getCatalogs } from "@lingui/cli/api"
import { getConfig } from "@lingui/conf"
import { transform } from "@lingui/native-tools"
import type { BunPlugin } from "bun"
import { addBunPlugin, addTransform, defineModule } from "hamur/kit"
import { basename, relative } from "node:path"

const root = new URL("..", import.meta.url).pathname
const config = getConfig({ cwd: root, configPath: `${root}lingui.build.config.ts` })
const catalogs = getCatalogs(config)

async function compile(path: string) {
  const file = getCatalogForFile(relative(config.rootDir, path), await catalogs)
  if (!file) throw new Error(`${path} is not a catalog of lingui.config.ts`)
  const { messages } = await file.catalog.getTranslations(file.locale, {
    fallbackLocales: config.fallbackLocales,
    sourceLocale: config.sourceLocale,
  })
  return createCompiledCatalog(file.locale, messages, { namespace: "es" }).source
}

const macros = /from ["']@lingui\/(?:core|react)\/macro["']/

export const expandMacros = (code: string, file: string, descriptorFields: "all" | "id-only") =>
  macros.test(code) ? transform(code, basename(file), { macro: { descriptorFields } }) : { code, map: undefined }

const compiled: BunPlugin = {
  name: "lingui-catalog",
  setup(build) {
    build.onResolve({ filter: /\.po$/ }, ({ path, resolveDir }) => ({ path: Bun.resolveSync(path, resolveDir) }))
    build.onLoad({ filter: /\.po$/ }, async ({ path }) => ({ contents: await compile(path), loader: "js" }))
  },
}

export default defineModule({
  meta: { name: "lingui" },
  setup() {
    addBunPlugin(compiled)
    addTransform({
      name: "lingui-macro",
      enforce: "pre",
      filter: { id: /\.tsx?$/, code: macros },
      transform: async (code, { id, dev }) => {
        const out = await expandMacros(code, id, dev ? "all" : "id-only")
        return { code: out.code, map: out.map }
      },
    })
  },
})
