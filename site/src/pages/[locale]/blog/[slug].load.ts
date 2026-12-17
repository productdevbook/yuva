import { localeOf, slugOf, translatedPosts } from "#app/lib/blog"

export const entries = () => translatedPosts().map((post) => ({ locale: localeOf(post.id), slug: slugOf(post.id) }))
export const dynamicParams = false
