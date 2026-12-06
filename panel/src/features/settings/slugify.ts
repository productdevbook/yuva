export function slugify(s: string) {
  return s
    .toLocaleLowerCase("tr")
    .normalize("NFKD")
    .replace(/ı/g, "i")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64)
}

export const SHORTCUT = /^[a-z0-9]+(-[a-z0-9]+)*$/
