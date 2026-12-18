import fs from "node:fs"
import path from "node:path"
import { parse } from "yaml"
import { defaultLocale, locales } from "./routes"

export type Entry<T = Record<string, never>> = { id: string; file: string; body: string; data: T }
export type PostData = { title: string; description: string; author: string; date?: Date }

const fresh = process.env.NODE_ENV === "development"
const once = <T>(read: () => T) => {
  let value: T | undefined
  return () => (fresh ? read() : (value ??= read()))
}

const localeDirs = locales.filter((l) => l !== defaultLocale)

function entries(root: string): Entry<unknown>[] {
  return ["", ...localeDirs]
    .filter((dir) => fs.existsSync(path.join(root, dir)))
    .flatMap((dir) =>
      fs
        .readdirSync(path.join(root, dir))
        .filter((name) => name.endsWith(".md"))
        .sort()
        .map((name) => {
          const file = path.join(root, dir, name)
          const text = fs.readFileSync(file, "utf8")
          const front = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(text)
          return {
            id: path.posix.join(dir, name.slice(0, -".md".length)),
            file,
            body: front ? text.slice(front[0].length) : text,
            data: front ? parse(front[1]!) : {},
          }
        })
    )
}

function post({ data, ...entry }: Entry<unknown>): Entry<PostData> & { draft: boolean } {
  const { title, description, author, date, draft = false } = data as Record<string, unknown>
  for (const [key, value] of Object.entries({ title, description, author }))
    if (typeof value !== "string") throw new Error(`${entry.file}: "${key}" must be a string`)
  const day = date === undefined ? undefined : new Date(date as string)
  if (day && Number.isNaN(day.valueOf())) throw new Error(`${entry.file}: "date" is not a date`)
  if (!draft && !day) throw new Error(`${entry.file}: a published post needs a date`)
  return { ...entry, draft: draft === true, data: { title, description, author, date: day } as PostData }
}

export const docFiles = once(() => entries(path.resolve("../docs")) as Entry[])
export const postFiles = once(() =>
  entries(path.resolve("src/content/blog"))
    .map(post)
    .filter((entry): entry is Entry<PostData & { date: Date }> & { draft: boolean } => !entry.draft)
)
