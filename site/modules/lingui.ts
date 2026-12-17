import { transformAsync } from "@babel/core"
import { createCompiledCatalog, getCatalogForFile, getCatalogs } from "@lingui/cli/api"
import { getConfig, type LinguiConfigNormalized } from "@lingui/conf"
import type { BunPlugin } from "bun"
import { addBunPlugin, addTransform, defineModule } from "hamur/kit"
import { relative, resolve } from "node:path"

let config: LinguiConfigNormalized | undefined
const linguiConfig = () => (config ??= getConfig({ cwd: process.cwd() }))

async function compile(id: string) {
  const cfg = linguiConfig()
  const file = getCatalogForFile(relative(cfg.rootDir, id), await getCatalogs(cfg))
  if (!file) throw new Error(`${id} is not a catalog of lingui.config.ts`)
  const { messages } = await file.catalog.getTranslations(file.locale, {
    fallbackLocales: cfg.fallbackLocales,
    sourceLocale: cfg.sourceLocale,
  })
  return createCompiledCatalog(file.locale, messages, { namespace: "es" }).source
}

const catalogs: BunPlugin = {
  name: "lingui-catalog",
  setup(build) {
    build.onResolve({ filter: /\.po$/ }, ({ path, resolveDir }) => ({ path: resolve(resolveDir, path) }))
    build.onLoad({ filter: /\.po$/ }, async ({ path }) => ({ contents: await compile(path), loader: "js" }))
  },
}

export default defineModule({
  meta: { name: "lingui" },
  setup() {
    addBunPlugin(catalogs)
    addTransform({
      name: "lingui-macro",
      enforce: "pre",
      filter: { id: /\.tsx?$/, code: /from "@lingui\/(core|react)\/macro"/ },
      transform: async (code, { id }) => {
        const out = await transformAsync(code, {
          filename: id,
          configFile: false,
          babelrc: false,
          sourceMaps: false,
          parserOpts: { plugins: id.endsWith("x") ? ["typescript", "jsx"] : ["typescript"] },
          plugins: ["@lingui/babel-plugin-lingui-macro"],
        })
        return { code: out!.code! }
      },
    })
  },
})
