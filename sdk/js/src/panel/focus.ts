import { controlsIn, focusable, usable } from "../focus"

export interface FocusKeeper {
  arrive(): void
  draw(update: () => void): void
}

interface Spot {
  name: string
  index: number
}

const headings = "h1, h2"

const isField = (node: Element | null): node is HTMLInputElement | HTMLTextAreaElement =>
  node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement

const nameOf = (node: HTMLElement): string =>
  node.dataset.key ?? `${node.localName} ${node.getAttribute("aria-label") ?? node.textContent}`

const named = (root: HTMLElement, name: string): HTMLElement[] =>
  [...root.querySelectorAll<HTMLElement>(`${focusable}, ${headings}`)].filter((node) => nameOf(node) === name)

function spotOf(root: HTMLElement, node: HTMLElement): Spot {
  const name = nameOf(node)
  return { name, index: named(root, name).indexOf(node) }
}

function focus(node: HTMLElement): void {
  if (!node.matches(focusable)) node.tabIndex = -1
  node.focus({ preventScroll: true })
}

export function focusKeeper(
  root: HTMLElement,
  target: () => HTMLElement | null = () => root.querySelector<HTMLElement>(headings)
): FocusKeeper {
  let asked = false
  let arriving = false
  let holder: HTMLElement | null = null
  let wanted: Spot | null = null

  function current(): HTMLElement | null {
    const active = (root.getRootNode() as Document | ShadowRoot).activeElement
    return active instanceof HTMLElement && root.contains(active) ? active : null
  }

  function settle(): void {
    const ideal = target()
    holder = ideal ?? root.querySelector<HTMLElement>(headings) ?? controlsIn(root)[0] ?? root
    if (ideal || isField(holder)) arriving = false
    focus(holder)
  }

  function draw(update: () => void): void {
    const before = current()
    const held = before !== null && before === holder
    if (before && !held) arriving = false
    const own = before && spotOf(root, before)
    const back = held ? wanted : null
    const caret = isField(before) ? ([before.selectionStart, before.selectionEnd] as const) : null
    update()
    if (asked) {
      asked = false
      arriving = true
      wanted = null
      settle()
      return
    }
    if (!before || !own) return
    if (arriving && target()) return settle()

    const returned = back && named(root, back.name)[back.index]
    const next =
      returned && usable(returned) ? returned : root.contains(before) ? before : named(root, own.name)[own.index]
    if (!returned || next === returned) wanted = null
    if (!next || !usable(next)) {
      settle()
      wanted = next && !isField(holder) ? own : null
      return
    }
    if (held) holder = next
    if (next === current()) return
    focus(next)
    if (!isField(next) || !isField(before)) return
    if (next !== before && next.type === "search") next.value = before.value
    if (caret && caret[0] !== null) next.setSelectionRange(caret[0], caret[1])
  }

  return {
    arrive: () => {
      asked = true
    },
    draw,
  }
}
