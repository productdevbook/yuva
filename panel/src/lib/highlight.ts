const dotted = /[İIı]/

export function foldText(text: string) {
  let out = ""
  for (const ch of text) {
    const low = dotted.test(ch) ? "i" : ch.toLowerCase()
    out += low.length === ch.length ? low : ch
  }
  return out
}

export function byKeywords(_value: string, search: string, keywords?: string[]) {
  return foldText((keywords ?? []).join(" ")).includes(foldText(search.trim())) ? 1 : 0
}
