import { cp, rm } from "node:fs/promises"
import { basename, join } from "node:path"
import { defineModule, useHamur } from "hamur/kit"

const dist = new URL("../dist/", import.meta.url).pathname
const notPrecached = /^emojibase\/|^sw\.js$|\.map$/
const lazyCatalog = /\/locales\/(?!en\/|tr\/)[^/]+\/[^/]+\.po$/

export default defineModule({
  meta: { name: "dist" },
  setup() {
    const { hooks, options } = useHamur()
    let lazyCatalogs: string[] = []

    hooks.hook("build:manifest", (_, { metafile }) => {
      lazyCatalogs = Object.entries(metafile.outputs)
        .filter(([, { inputs }]) => Object.keys(inputs).some((input) => lazyCatalog.test(input)))
        .map(([file]) => basename(file))
    })

    hooks.hook("build:done", async () => {
      const output = join(options.outputDir, "public")
      const files = [...new Bun.Glob("**/*").scanSync(output)].filter((file) => !/\.html$|(?:^|\/)_[^/]+$/.test(file))
      await rm(dist, { recursive: true, force: true })
      for (const file of files) await cp(join(output, file), join(dist, file))
      const precache = files.filter((file) => !notPrecached.test(file) && !lazyCatalogs.includes(basename(file)))
      const worker = await Bun.file(join(output, "sw.js")).text()
      await Bun.write(
        join(dist, "sw.js"),
        worker.replace("PRECACHE", () => JSON.stringify(["/index.html", ...precache.sort().map((file) => `/${file}`)]))
      )
      // The one document answers every address, and Hamur preloads the code of "/" in it; the one of 404 has no page.
      const bare = await Bun.file(join(output, "404.html")).text()
      const shell = new HTMLRewriter().on('link[rel="modulepreload"]', {
        element(link) {
          if (!bare.includes(`<link rel="modulepreload" href="${link.getAttribute("href")}"`)) link.remove()
        },
      })
      await Bun.write(join(dist, "index.html"), shell.transform(await Bun.file(join(output, "200.html")).text()))
    })
  },
})
