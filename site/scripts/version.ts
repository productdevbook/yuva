import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { parse } from "yaml"

const spec = parse(readFileSync(join(import.meta.dirname, "../../openapi/openapi.yaml"), "utf8"))
writeFileSync(
  join(import.meta.dirname, "../src/lib/version.gen.ts"),
  `export const VERSION = ${JSON.stringify(spec.info.version)}\n`
)
