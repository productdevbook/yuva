import fs from "node:fs"
import path from "node:path"

const out = path.resolve(".output/public")
const dist = path.resolve("dist")

const files = fs
  .readdirSync(out, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => path.relative(out, path.join(entry.parentPath, entry.name)))

// Hamur also builds the not-found page into a client entry that no page loads.
const chunks = new Map(files.filter((f) => /^_hamur\/.*\.js$/.test(f)).map((f) => [path.basename(f), f]))
const loaded = new Set<string>()
function follow(file: string) {
  for (const [name] of fs.readFileSync(path.join(out, file), "utf8").matchAll(/[\w.-]+\.js\b/g)) {
    const chunk = chunks.get(name)
    if (!chunk || loaded.has(chunk)) continue
    loaded.add(chunk)
    follow(chunk)
  }
}
files.filter((f) => f.endsWith(".html")).forEach(follow)

const unused = files.filter(
  (f) =>
    ([...chunks.values()].includes(f) && !loaded.has(f)) ||
    /(^|\/)_payloads?\.json$/.test(f) ||
    /^(200\.html|_redirects|_headers|_version\.json)$/.test(f)
)
for (const file of unused) fs.rmSync(path.join(out, file))

fs.rmSync(dist, { recursive: true, force: true })
fs.renameSync(out, dist)
fs.symlinkSync(dist, out)
console.log(`dist: ${files.length - unused.length} files, ${unused.length} unused left out`)
