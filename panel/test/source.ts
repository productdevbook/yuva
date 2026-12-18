import { plugin } from "bun"

import { expandMacros } from "../modules/lingui"

const src = new URL("../src/", import.meta.url).pathname

// hamur/test runs the build's transforms on app/ only. The tests read no catalog, so a glob finds none.
plugin({
  name: "panel-source",
  setup(build) {
    build.onLoad({ filter: new RegExp(`^${src}.*\\.tsx?$`) }, async ({ path }) => {
      const { code } = await expandMacros(await Bun.file(path).text(), path, "all")
      return {
        contents: code.replace(/import\.meta\.glob(?=[<(])/g, "Object"),
        loader: path.endsWith("x") ? "tsx" : "ts",
      }
    })
  },
})
