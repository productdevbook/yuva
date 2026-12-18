import { posts, slugOf } from "#app/lib/blog"

export const entries = () => posts().map((post) => ({ slug: slugOf(post.id) }))
export const dynamicParams = false
