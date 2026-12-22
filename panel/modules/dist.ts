import { cp, rm } from "node:fs/promises"
import { join } from "node:path"
import { defineModule, useHamur } from "hamur/kit"
import { minify } from "oxc-minify"

const dist = new URL("../dist/", import.meta.url).pathname

// Bun minifies less than oxc. A file keeps its name, so the page, its import map and the hash of that map stay as built.
async function shrink(file: string) {
  const { code, errors } = await minify(file, await Bun.file(file).text(), { module: true })
  if (errors.length) throw new Error(`${file}: ${errors[0].message}`)
  await Bun.write(file, code)
}

// The binary serves one document for every address, as index.html; Hamur writes it as 200.html.
export default defineModule({
  meta: { name: "dist" },
  setup() {
    const { hooks, options } = useHamur()
    hooks.hook("build:done", async () => {
      const output = join(options.outputDir, "public")
      const files = [...new Bun.Glob("**/*").scanSync(output)].filter(
        (file) => file === "_payloads.json" || !/\.html$|(?:^|\/)_[^/]+$/.test(file)
      )
      await rm(dist, { recursive: true, force: true })
      for (const file of files) await cp(join(output, file), join(dist, file))
      await cp(join(output, "200.html"), join(dist, "index.html"))
      await Promise.all(files.filter((file) => /^_hamur\/.*\.js$/.test(file)).map((file) => shrink(join(dist, file))))
    })
  },
})
