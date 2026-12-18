import type { CollectionItem } from "@hamur/content"
import { queryCollection } from "@hamur/content/query"

export type Doc = CollectionItem<"docs"> & { source: string }
export type Post = CollectionItem<"blog"> & { source: string }

let docs: Doc[] = []
let posts: Post[] = []

export async function loadContent() {
  docs = (await queryCollection("docs").all()) as Doc[]
  posts = (await queryCollection("blog").where("draft", "=", false).all()) as Post[]
}

export const docFiles = () => docs
export const postFiles = () => posts
