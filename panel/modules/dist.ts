import { createHash } from "node:crypto"
import { cp, rm } from "node:fs/promises"
import { basename, join } from "node:path"
import { defineModule, useHamur } from "hamur/kit"

const precachedLocales = ["en", "tr"]

// The one document answers every address, and Hamur preloads the code of "/" in it.
const started = /#hamur\/client-entry$|^app\/(?:app\.tsx|plugins\/)/

const panel = new URL("../", import.meta.url).pathname
const dist = join(panel, "dist")

const catalogLocale = (inputs: string[]) =>
  inputs.map((input) => /\/locales\/([^/]+)\/[^/]+\.po$/.exec(input)?.[1]).find(Boolean)

export default defineModule({
  meta: { name: "dist" },
  setup() {
    const { hooks, options } = useHamur()
    const lazyCatalogs = new Set<string>()

    const start = new Set<string>()

    hooks.hook("build:manifest", (_, { metafile }) => {
      const outputs = new Map(Object.entries(metafile.outputs).map(([file, output]) => [basename(file), output]))
      const queue = [...outputs]
        .filter(([, { entryPoint }]) => entryPoint && started.test(entryPoint))
        .map(([file]) => file)
      for (let file = queue.pop(); file; file = queue.pop()) {
        if (start.has(file)) continue
        start.add(file)
        for (const { path, kind } of outputs.get(file)?.imports ?? [])
          if (kind === "import-statement") queue.push(basename(path))
      }
      for (const [file, { inputs }] of Object.entries(metafile.outputs)) {
        const locale = catalogLocale(Object.keys(inputs))
        if (locale && !precachedLocales.includes(locale)) lazyCatalogs.add(basename(file))
      }
    })

    hooks.hook("build:done", async () => {
      const output = join(options.outputDir, "public")
      const files = [...new Bun.Glob("**/*").scanSync(output)]
        .filter((file) => !file.endsWith(".html") && !/(?:^|\/)_[^/]+$/.test(file))
        .sort()
      await rm(dist, { recursive: true, force: true })
      for (const file of files) await cp(join(output, file), join(dist, file))
      await Bun.write(
        join(dist, "index.html"),
        new HTMLRewriter()
          // Hamur sets the html attributes of its config again in the browser, over the language src/i18n.ts chose.
          .on("html", { element: (html) => void html.setAttribute("lang", "en") })
          .on('link[rel="modulepreload"]', {
            element(link) {
              if (!start.has(basename(link.getAttribute("href")!))) link.remove()
            },
          })
          .transform(await Bun.file(join(output, "200.html")).text())
      )

      const served = ["index.html", ...files].sort()
      const worker = await Bun.file(join(panel, "sw.js")).text()
      const hash = createHash("sha256")
      for (const file of served) hash.update(file).update(await Bun.file(join(dist, file)).bytes())
      const version = hash.update(worker).digest("hex").slice(0, 12)
      const precache = served
        .filter((file) => !file.endsWith(".map") && !file.startsWith("emojibase/") && !lazyCatalogs.has(basename(file)))
        .map((file) => `/${file}`)
      await Bun.write(
        join(dist, "sw.js"),
        worker
          .replace("self.__YUVA_VERSION__", () => JSON.stringify(version))
          .replace("self.__YUVA_PRECACHE__", () => JSON.stringify(precache))
      )
    })
  },
})
