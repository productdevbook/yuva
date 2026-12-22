import { defineCollection, defineContentConfig } from "@hamur/content"
import type { StandardSchemaV1 } from "hamur/server"
import { defaultLocale, locales } from "./src/lib/routes"
import { topics, type Topic } from "./src/lib/topics"

type Post = { title: string; description: string; author: string; date: Date; draft: boolean; topic?: Topic }

const pages = (cwd: string) =>
  ["", ...locales.filter((l) => l !== defaultLocale).map((l) => `${l}/`)].map((dir) => ({ cwd, include: `${dir}*.md` }))

const post: StandardSchemaV1<unknown, Post> = {
  "~standard": {
    version: 1,
    vendor: "yuva",
    validate(value) {
      const data = value as Record<string, unknown>
      const date = new Date(String(data.date))
      const issues = ["title", "description", "author"]
        .filter((key) => typeof data[key] !== "string")
        .map((key) => ({ path: [key], message: "must be a string" }))
      const dated = data.date !== undefined || data.draft !== true
      if (dated && Number.isNaN(date.valueOf()))
        issues.push({ path: ["date"], message: "a published post needs a date" })
      if (data.topic !== undefined && !topics.includes(data.topic as Topic))
        issues.push({ path: ["topic"], message: `must be one of ${topics.join(", ")}` })
      return issues.length ? { issues } : { value: { ...data, date, draft: data.draft === true } as Post }
    },
  },
}

export default defineContentConfig({
  collections: {
    docs: defineCollection({ type: "page", source: pages("../../docs"), expose: false }),
    blog: defineCollection({ type: "page", source: pages("../src/content/blog"), expose: false, schema: post }),
  },
})
