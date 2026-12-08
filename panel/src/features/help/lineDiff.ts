export type Line = { kind: "same" | "add" | "del"; text: string }

export function lineDiff(before: string, after: string): Line[] {
  const a = before.split("\n")
  const b = after.split("\n")
  let head = 0
  while (head < a.length && head < b.length && a[head] === b[head]) head++
  let tail = 0
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++
  const x = a.slice(head, a.length - tail)
  const y = b.slice(head, b.length - tail)
  const table = Array.from({ length: x.length + 1 }, () => new Uint32Array(y.length + 1))
  for (let i = x.length - 1; i >= 0; i--)
    for (let j = y.length - 1; j >= 0; j--)
      table[i][j] = x[i] === y[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1])
  const out: Line[] = a.slice(0, head).map((text) => ({ kind: "same", text }))
  let i = 0
  let j = 0
  while (i < x.length && j < y.length) {
    if (x[i] === y[j]) {
      out.push({ kind: "same", text: x[i] })
      i++
      j++
    } else if (table[i + 1][j] >= table[i][j + 1]) out.push({ kind: "del", text: x[i++] })
    else out.push({ kind: "add", text: y[j++] })
  }
  while (i < x.length) out.push({ kind: "del", text: x[i++] })
  while (j < y.length) out.push({ kind: "add", text: y[j++] })
  return out.concat(a.slice(a.length - tail).map((text) => ({ kind: "same", text })))
}
