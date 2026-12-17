import fs from "node:fs"
import path from "node:path"
import { defineHandler } from "hamur/server"
import { previewFiles } from "#app/lib/templates"
import { missing, respond } from "./respond"

const types: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".gif": "image/gif",
}

export const templateFile = defineHandler({
  route: "/template-files/**:path",
  method: "GET",
  raw: true,
  handler({ path: parts }: { path: string[] }) {
    const found = previewFiles().find((f) => f.path === parts.join("/"))
    if (!found) throw missing()
    const ext = path.extname(found.file)
    const body = fs.readFileSync(found.file)
    return respond(
      ext === ".html" ? body.toString("utf8").replace("<head>", '<head>\n<base target="_blank">') : body,
      types[ext] ?? "application/octet-stream"
    )
  },
})
