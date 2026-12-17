import { postFiles, type Entry, type PostData } from "./content"
import { defaultLocale, type Locale } from "./routes"

export type Post = Entry<PostData & { date: Date }>
export type Listed = { entry: Post; slug: string; lang: Locale }

export const localeOf = (id: string) => (id.includes("/") ? (id.split("/")[0] as Locale) : defaultLocale)
export const slugOf = (id: string) => id.split("/").pop()!

export function posts() {
  return postFiles()
    .filter((entry) => localeOf(entry.id) === defaultLocale)
    .sort((a, b) => b.data.date.valueOf() - a.data.date.valueOf())
}

export function translatedPosts() {
  return postFiles().filter((entry) => localeOf(entry.id) !== defaultLocale)
}

export function listFor(locale: Locale): Listed[] {
  const all = postFiles()
  return posts().map((english) => {
    const slug = slugOf(english.id)
    const own = all.find((entry) => entry.id === `${locale}/${slug}`)
    return own ? { entry: own, slug, lang: locale } : { entry: english, slug, lang: defaultLocale }
  })
}

export function localesOf(slug: string) {
  const translated = translatedPosts().filter((entry) => slugOf(entry.id) === slug)
  return [defaultLocale, ...translated.map((entry) => localeOf(entry.id))]
}

export function minutes(post: Post) {
  const words = post.body.split(/\s+/).filter(Boolean).length
  return Math.max(1, Math.round(words / 220))
}

export const isoDay = (d: Date) => d.toISOString().slice(0, 10)
