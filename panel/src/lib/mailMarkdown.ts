type Span = { t: "strong" | "em"; kids: Inline[] }
type Link = { t: "link"; href: string; title?: string; kids: Inline[]; auto?: boolean }
type Picture = { t: "image"; src: string; title?: string; kids: Inline[] }
type Delimiter = { t: "delimiter"; char: string; length: number; original: number; opens: boolean; closes: boolean }
type Inline =
  | { t: "text"; raw: string }
  | { t: "plain"; text: string }
  | { t: "code"; text: string }
  | { t: "break" }
  | { t: "bracket"; image: boolean }
  | Span
  | Link
  | Picture
  | Delimiter

type Paragraph = { t: "paragraph"; lines: string[]; blank: boolean }
type Quote = { t: "quote"; kids: Block[]; blank: boolean }
type Item = { t: "item"; kids: Block[]; blank: boolean; offset: number; emptied: boolean; number?: number }
type List = { t: "list"; kids: Item[]; blank: boolean; marker: string; start: number }
type Block = Paragraph | Quote | List

const MAX_DEPTH = 20
const PUNCT = /[!-/:-@[-`{-~]/
const WIDE_PUNCT = /[\p{P}\p{S}]/u
const ITEM = /^( {0,3})([-*+]|(\d{1,9})[.)])( .*)?$/
const URL_LINK =
  /^(?:https?|ftp):\/\/[-a-zA-Z0-9@:%._+~#=]{1,256}\.[a-z]+(?::\d+)?(?:[/#?][-a-zA-Z0-9@:%_+.~#$!?&/=();,'">^{}[\]`]*)?/
const WWW_LINK = /^www\.[-a-zA-Z0-9@:%._+~#=]{1,256}\.[a-z]+(?:[/#?][-a-zA-Z0-9@:%_+.~#!?&/=();,'">^{}[\]`]*)?/
const LABEL = "[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?"
const EMAIL = new RegExp(`^[a-zA-Z0-9.!#$%&'*+/=?^_\`{|}~-]+@${LABEL}(?:\\.${LABEL})*`)
const EMAIL_LINK = new RegExp(`^<(${EMAIL.source.slice(1)})>`)
const ANGLE_LINK = /^<([a-zA-Z][a-zA-Z0-9+.-]{1,31}:[^\s<>]*)>/
const LINKABLE = /^(?:https?:\/\/[^/?#\s]|mailto:|tel:)/i

const escapeHtml = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c)

const unescaped = (raw: string) => raw.replace(/\\([!-/:-@[-`{-~])/g, "$1")
const written = (raw: string) => escapeHtml(unescaped(raw))

const isBlank = (s: string) => s.trim() === ""
const indentOf = (s: string) => s.length - s.trimStart().length

function withoutTabs(line: string) {
  const start = /^(?:[ \t]*(?:>|[-+*]|[0-9]{1,9}[.)]))*[ \t]*/.exec(line)?.[0] ?? ""
  let out = ""
  for (const c of start) out += c === "\t" ? " ".repeat(4 - (out.length % 4)) : c
  return out + line.slice(start.length)
}

function startsOther(rest: string, list: Block | Item) {
  const marker = ITEM.exec(rest)?.[2].slice(-1)
  return marker !== undefined && list.t === "list" && marker !== list.marker
}

function parseBlocks(source: string) {
  const root: Quote = { t: "quote", kids: [], blank: false }
  let open: (Quote | List | Item | Paragraph)[] = [root]
  let blankBefore = true
  const add = (node: Block | Item) => {
    ;(open.at(-1) as { kids: (Block | Item)[] }).kids.push(node)
    open.push(node)
  }
  for (const raw of source.replaceAll("\r\n", "\n").split("\n")) {
    let rest = withoutTabs(raw)
    let matched = 1
    while (matched < open.length) {
      const node = open[matched]
      if (node.t === "paragraph") break
      if (node.t === "quote") {
        const mark = /^ {0,3}> ?/.exec(rest)
        if (!mark) break
        rest = rest.slice(mark[0].length)
      } else if (node.t === "item") {
        if (isBlank(rest)) {
          if (node.kids.length === 0) for (const n of open.slice(0, matched + 1)) if (n.t === "item") n.emptied = true
          rest = ""
        } else if (node.emptied || (node.kids.length === 0 && startsOther(rest, open[matched - 1]))) break
        else if (indentOf(rest) >= node.offset) rest = rest.slice(node.offset)
        else break
      }
      matched++
    }
    const last = open.at(-1)
    const paragraph = last?.t === "paragraph" ? last : undefined
    const whole = matched === open.length - (paragraph ? 1 : 0)
    if (isBlank(rest)) {
      const kept = open.slice(0, matched)
      while (kept.at(-1)?.t === "list") kept.pop()
      open = open.slice(0, kept.length + (open[kept.length]?.t === "list" ? 1 : 0))
      blankBefore = true
      continue
    }
    let opened = false
    for (;;) {
      const interrupts = !opened && !!paragraph
      const quote = /^ {0,3}> ?/.exec(rest)
      const item = quote ? null : ITEM.exec(rest)
      const depth = (opened ? open : open.slice(0, matched)).filter((n) => n.t === "quote" || n.t === "item").length
      if (depth > MAX_DEPTH || (!quote && !item)) break
      const content = item?.[4] ?? ""
      if (item && interrupts && whole && (isBlank(content) || (item[3] && Number(item[3]) !== 1))) break
      if (!opened) open = open.slice(0, matched)
      opened = true
      if (quote) {
        while (open.at(-1)?.t === "list") open.pop()
        add({ t: "quote", kids: [], blank: blankBefore })
        rest = rest.slice(quote[0].length)
      } else if (item) {
        const marker = item[2].slice(-1)
        let list = open.at(-1)
        if (list?.t !== "list" || list.marker !== marker) {
          if (list?.t === "list") open.pop()
          list = { t: "list", kids: [], blank: blankBefore, marker, start: item[3] ? Number(item[3]) : 1 }
          add(list)
        }
        const gap = isBlank(content) || indentOf(content) > 4 ? 1 : indentOf(content)
        const width = item[1].length + item[2].length
        add({
          t: "item",
          kids: [],
          blank: blankBefore,
          offset: width + gap,
          emptied: false,
          number: item[3] ? Number(item[3]) : undefined,
        })
        rest = rest.slice(width + gap)
      }
      blankBefore = false
      if (isBlank(rest)) break
    }
    if (isBlank(rest)) continue
    if (!opened && paragraph) paragraph.lines.push(rest)
    else {
      if (!opened) open = open.slice(0, matched)
      while (open.at(-1)?.t === "list" || open.at(-1)?.t === "paragraph") open.pop()
      add({ t: "paragraph", lines: [rest], blank: blankBefore })
    }
    blankBefore = false
  }
  return root.kids
}

function delimiterAt(s: string, at: number): Delimiter {
  const char = s[at]
  let end = at
  while (s[end] === char) end++
  const before = at === 0 ? "\n" : (Array.from(s.slice(Math.max(0, at - 2), at)).at(-1) ?? "\n")
  const after = end >= s.length ? " " : String.fromCodePoint(s.codePointAt(end) ?? 32)
  const space = /\s/
  const left = !space.test(after) && (!WIDE_PUNCT.test(after) || space.test(before) || WIDE_PUNCT.test(before))
  const right = !space.test(before) && (!WIDE_PUNCT.test(before) || space.test(after) || WIDE_PUNCT.test(after))
  const inWord = char === "_"
  return {
    t: "delimiter",
    char,
    length: end - at,
    original: end - at,
    opens: left && (!inWord || !right || WIDE_PUNCT.test(before)),
    closes: right && (!inWord || !left || WIDE_PUNCT.test(after)),
  }
}

function taken(opener: Delimiter, closer: Delimiter) {
  if ((opener.closes || closer.opens) && (opener.original + closer.original) % 3 === 0 && closer.original % 3 !== 0)
    return 0
  return opener.length >= 2 && closer.length >= 2 ? 2 : 1
}

function emphasize(nodes: Inline[]) {
  const settled = (n: Inline): Inline => (n.t === "delimiter" ? { t: "plain", text: n.char.repeat(n.length) } : n)
  let i = 0
  while (i < nodes.length) {
    const closer = nodes[i]
    if (closer.t !== "delimiter" || !closer.closes) {
      i++
      continue
    }
    let j = i - 1
    let count = 0
    let possible = false
    for (; j >= 0; j--) {
      const opener = nodes[j]
      if (opener.t !== "delimiter" || !opener.opens || opener.char !== closer.char) continue
      possible = true
      count = taken(opener, closer)
      if (count > 0) break
    }
    if (count === 0) {
      if (!possible && !closer.opens) nodes[i] = settled(closer)
      i++
      continue
    }
    const opener = nodes[j] as Delimiter
    opener.length -= count
    closer.length -= count
    const span: Span = { t: count === 2 ? "strong" : "em", kids: nodes.slice(j + 1, i).map(settled) }
    const before = opener.length > 0 ? [opener] : []
    const after = closer.length > 0 ? [closer] : []
    nodes.splice(j, i - j + 1, ...before, span, ...after)
    i = j + before.length + 1
  }
  return nodes.map(settled)
}

function linkAt(s: string) {
  let stop: number
  let href = ""
  const url = URL_LINK.exec(s) ?? WWW_LINK.exec(s)
  if (url) {
    stop = url[0].length
    if (s.startsWith("www.")) href = "http://"
  } else {
    const email = PUNCT.test(s[0] ?? "") ? null : EMAIL.exec(s)
    if (!email) return undefined
    const domain = email[0].slice(email[0].indexOf("@"), -1)
    if (!domain.includes(".") || /[-_]/.test(s[email[0].length] ?? "")) return undefined
    stop = email[0].length
    href = "mailto:"
  }
  while (stop > 1 && /[?!.,:*_~]/.test(s[stop - 1])) stop--
  const shown = s.slice(0, stop)
  if (shown.endsWith(")")) stop -= Math.max(0, shown.split(")").length - shown.split("(").length)
  else if (shown.endsWith(";")) stop = /&[a-zA-Z0-9]+;$/.exec(shown)?.index ?? stop
  return { text: s.slice(0, stop), href: href + s.slice(0, stop) }
}

function targetAt(s: string, from: number): { href: string; title?: string; end: number } | undefined {
  const skip = (at: number) => at + (/^\s*/.exec(s.slice(at))?.[0].length ?? 0)
  let at = skip(from + 1)
  if (s[at] === ")") return { href: "", end: at + 1 }
  let href: string
  if (s[at] === "<") {
    const angle = /^<((?:\\[!-/:-@[-`{-~]|[^>\n])*)>/.exec(s.slice(at))
    if (!angle) return undefined
    href = angle[1]
    at += angle[0].length
  } else {
    let depth = 0
    let end = at
    for (; end < s.length && !/\s/.test(s[end]); end++) {
      if (s[end] === "\\" && PUNCT.test(s[end + 1] ?? "")) end++
      else if (s[end] === "(") depth++
      else if (s[end] === ")" && --depth < 0) break
    }
    if (end === at) return undefined
    href = s.slice(at, end)
    at = end
  }
  at = skip(at)
  if (s[at] === ")") return { href, end: at + 1 }
  const title = /^("(?:\\[^]|[^"\\])*"|'(?:\\[^]|[^'\\])*'|\((?:\\[^]|[^()\\])*\))\s*\)/.exec(s.slice(at))
  return title ? { href, title: title[1].slice(1, -1), end: at + title[0].length } : undefined
}

const hasLink = (nodes: Inline[]): boolean =>
  nodes.some((n) => (n.t === "link" && !n.auto) || ("kids" in n && hasLink(n.kids)))

function parseInline(s: string): Inline[] {
  let nodes: Inline[] = []
  let text = ""
  let fresh = true
  let at = 0
  const flush = () => {
    if (text) nodes.push({ t: "text", raw: text })
    text = ""
  }
  const push = (node: Inline, length: number) => {
    flush()
    nodes.push(node)
    at += length
    fresh = true
  }
  const close = () => {
    flush()
    const start = nodes.findLastIndex((n) => n.t === "bracket")
    const bracket = nodes[start]
    if (bracket?.t !== "bracket") return false
    const kids = nodes.slice(start + 1)
    const target = s[at + 1] === "(" && (bracket.image || !hasLink(kids)) ? targetAt(s, at + 1) : undefined
    if (!target) {
      nodes[start] = { t: "plain", text: bracket.image ? "![" : "[" }
      return false
    }
    nodes = nodes.slice(0, start)
    const inner = emphasize(kids)
    const { href, title, end } = target
    push(
      bracket.image ? { t: "image", src: href, title, kids: inner } : { t: "link", href, title, kids: inner },
      end - at
    )
    return true
  }
  while (at < s.length) {
    const c = s[at]
    const rest = s.slice(at)
    const indent = at === 0 || s[at - 1] === "\n" ? (/^ +/.exec(rest)?.[0].length ?? 0) : 0
    if (indent > 0) {
      push({ t: "plain", text: "\u00a0".repeat(indent) }, indent)
      continue
    }
    if (c === "\n") {
      text = /(^|[^\\])\\$/.test(text) ? text.slice(0, -1) : text.trimEnd()
      push({ t: "break" }, 1)
      continue
    }
    if (c === "\\" && PUNCT.test(s[at + 1] ?? "")) {
      text += rest.slice(0, 2)
      at += 2
      fresh = false
      continue
    }
    if (c === "`") {
      const ticks = /^`+/.exec(rest)?.[0] ?? c
      const body = new RegExp(`^${ticks}(?!\`)([^\n]*?[^\`\n])${ticks}(?!\`)`).exec(rest)
      if (body) {
        const code = body[1]
        push({ t: "code", text: !isBlank(code) && /^ .* $/.test(code) ? code.slice(1, -1) : code }, body[0].length)
      } else push({ t: "plain", text: ticks }, ticks.length)
      continue
    }
    if (c === "*" || c === "_") {
      const node = delimiterAt(s, at)
      push(node, node.length)
      continue
    }
    if (c === "[" || (c === "!" && s[at + 1] === "[")) {
      push({ t: "bracket", image: c === "!" }, c === "!" ? 2 : 1)
      continue
    }
    if (c === "]" && close()) continue
    if (c === "<") {
      const email = EMAIL_LINK.exec(rest)
      const angle = email ?? ANGLE_LINK.exec(rest)
      if (angle) {
        const href = email ? `mailto:${angle[1]}` : angle[1]
        push({ t: "link", href, auto: true, kids: [{ t: "plain", text: angle[1] }] }, angle[0].length)
        continue
      }
    }
    const lead = /[\s~(]/.test(c) ? 1 : 0
    if ((fresh || lead) && !nodes.some((n) => n.t === "bracket")) {
      const link = linkAt(rest.slice(lead))
      if (link) {
        text += rest.slice(0, lead)
        push(
          { t: "link", href: link.href, auto: true, kids: [{ t: "plain", text: link.text }] },
          lead + link.text.length
        )
        continue
      }
    }
    text += c
    at++
    fresh = false
  }
  flush()
  return emphasize(nodes.map((n) => (n.t === "bracket" ? { t: "plain", text: n.image ? "![" : "[" } : n)))
}

const plainOf = (nodes: Inline[]): string =>
  nodes
    .map((n) =>
      n.t === "text" ? written(n.raw) : "kids" in n ? plainOf(n.kids) : "text" in n ? escapeHtml(n.text) : ""
    )
    .join("")

const quoted = (title?: string) => (title ? ` "${title}"` : "")
const titleOf = (n: Link | Picture) => (n.title ? ` title="${written(n.title)}"` : "")

function inlineHtml(nodes: Inline[], names: string[], linked = false): string {
  return nodes
    .map((n) => {
      switch (n.t) {
        case "text":
          return written(n.raw)
        case "plain":
          return escapeHtml(n.text)
        case "code":
          return `<code>${escapeHtml(n.text)}</code>`
        case "break":
          return "<br>\n"
        case "strong":
        case "em":
          return `<${n.t}>${inlineHtml(n.kids, names, linked)}</${n.t}>`
        case "link": {
          const shown = inlineHtml(n.kids, names, true)
          if (n.auto) return LINKABLE.test(n.href) ? `<a href="${escapeHtml(n.href)}">${shown}</a>` : shown
          if (!LINKABLE.test(n.href)) return `[${shown}](${escapeHtml(n.href + quoted(n.title))})`
          return `<a href="${written(n.href)}"${titleOf(n)}>${shown || escapeHtml(n.href)}</a>`
        }
        case "image": {
          const index = /^attachment:(\d+)$/.exec(n.src)?.[1]
          if (index !== undefined)
            return `<img src="cid:${index}" alt="${plainOf(n.kids) || escapeHtml(names[Number(index)] ?? "")}"${titleOf(n)}>`
          const shown = inlineHtml(n.kids, names, linked)
          if (!LINKABLE.test(n.src)) return `![${shown}](${escapeHtml(n.src + quoted(n.title))})`
          if (linked) return shown + escapeHtml(quoted(n.title && unescaped(n.title)))
          return `<a href="${written(n.src)}"${titleOf(n)}>${shown || escapeHtml(n.src)}</a>`
        }
        default:
          return ""
      }
    })
    .join("")
}

function blocksHtml(blocks: Block[], names: string[], tight = false): string {
  return blocks
    .map((b) => {
      if (b.t === "quote") return `<blockquote>\n${blocksHtml(b.kids, names)}\n</blockquote>`
      if (b.t === "paragraph") {
        const html = inlineHtml(parseInline(b.lines.join("\n").trimEnd()), names)
        return tight ? html : `<p>${html}</p>`
      }
      const snug = !b.kids.some((item, i) => (i > 0 && item.blank) || item.kids.slice(1).some((k) => k.blank))
      let shown = b.start
      let before = b.start
      const items = b.kids
        .map((item, i) => {
          const typed = item.number
          let value = ""
          if (i > 0) shown++
          if (i > 0 && typed !== undefined && typed !== before && typed !== shown) {
            shown = typed
            value = ` value="${typed}"`
          }
          before = typed ?? before
          return `<li${value}>${blocksHtml(item.kids, names, snug)}</li>`
        })
        .join("\n")
      const tag = /[.)]/.test(b.marker) ? "ol" : "ul"
      return `<${tag}${tag === "ol" && b.start !== 1 ? ` start="${b.start}"` : ""}>\n${items}\n</${tag}>`
    })
    .join("\n")
}

// Mirrors renderMailMarkdown in api/internal/api/mail_markdown.go; `cid:n` is the n-th file.
export function mailMarkdownHtml(body: string, names: string[]) {
  return blocksHtml(parseBlocks(body), names)
}
