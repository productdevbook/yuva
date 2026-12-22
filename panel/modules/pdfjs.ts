import { defineModule, emitPublicAsset } from "hamur/kit"

const source = new URL("../node_modules/pdfjs-dist/", import.meta.url).pathname
const files = [
  "LICENSE",
  "legacy/build/pdf.worker.min.mjs",
  "cmaps/*",
  "standard_fonts/*",
  "wasm/*_nowasm_fallback.js",
  "wasm/LICENSE_*",
]

export default defineModule({
  meta: { name: "pdfjs" },
  async setup() {
    const { version } = (await Bun.file(`${source}package.json`).json()) as { version: string }
    for (const file of files.flatMap((glob) => [...new Bun.Glob(glob).scanSync(source)]))
      emitPublicAsset(`/pdfjs/${version}/${file}`, await Bun.file(source + file).bytes())
  },
})
