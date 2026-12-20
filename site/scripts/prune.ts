import fs from "node:fs"
import path from "node:path"

const out = path.resolve(".output/public")

const files = fs
  .readdirSync(out, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => path.relative(out, path.join(entry.parentPath, entry.name)))

const unused = files.filter(
  (f) => /(^|\/)_payloads?\.json$/.test(f) || /^(200\.html|_redirects|_headers|_version\.json)$/.test(f)
)
for (const file of unused) fs.rmSync(path.join(out, file))

console.log(`.output/public: ${files.length - unused.length} files, ${unused.length} unused left out`)
