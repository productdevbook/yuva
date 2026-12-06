export function slugify(name: string) {
  return name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/ı/g, "i")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
}

export function validSlug(slug: string) {
  return slug.length >= 3 && slug.length <= 48 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)
}
