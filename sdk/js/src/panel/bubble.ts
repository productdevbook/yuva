import { addStyles } from "../styles"

const styles = `
.reply {
  position: absolute;
  bottom: var(--yuva-above, 72px);
  right: 0;
  box-sizing: border-box;
  display: flex;
  align-items: flex-start;
  inline-size: min(320px, calc(100vw - 20px - var(--yuva-offset-x, 20px) - env(safe-area-inset-left, 0px) - env(safe-area-inset-right, 0px)));
  border: 1px solid var(--yuva-border);
  border-radius: 12px;
  background: var(--yuva-bg);
  color: var(--yuva-fg);
  box-shadow: var(--yuva-shadow);
}
.reply[hidden], :host([open-panel]) .reply, :host([launcher="hidden"]) .reply { display: none; }
:host([position="left"]) .reply { right: auto; left: 0; }
.reply button { box-sizing: border-box; border: 0; background: none; color: inherit; font: inherit; cursor: pointer; }
.reply button:focus-visible { outline: 2px solid var(--yuva-brand); outline-offset: -2px; border-radius: 11px; }
.reply-open { flex: 1; min-inline-size: 0; padding: 12px 0; padding-inline-start: 14px; text-align: start; }
.reply-name { display: block; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.reply-text { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; color: var(--yuva-muted); }
.reply-dismiss { display: grid; place-items: center; flex: none; inline-size: 40px; block-size: 40px; padding: 0; color: var(--yuva-muted); }
.reply-dismiss:hover { color: var(--yuva-fg); }
.sr { position: absolute; inline-size: 1px; block-size: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
`

const closeIcon = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>`

export interface BubbleText {
  label: string
  name: string
  text: string
  dismiss: string
}

export interface Bubble {
  element: HTMLElement
  set(text: BubbleText): void
  hide(): void
}

export function createBubble(root: Node, open: () => void, dismiss: () => void): Bubble {
  const element = document.createElement("div")
  element.className = "reply"
  element.setAttribute("role", "group")
  const opener = document.createElement("button")
  opener.type = "button"
  opener.className = "reply-open"
  const name = document.createElement("span")
  name.className = "reply-name"
  const text = document.createElement("span")
  text.className = "reply-text"
  name.dir = text.dir = "auto"
  opener.append(name, " ", text)
  opener.addEventListener("click", open)
  const close = document.createElement("button")
  close.type = "button"
  close.className = "reply-dismiss"
  close.innerHTML = closeIcon
  close.addEventListener("click", dismiss)
  element.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || event.isComposing) return
    event.preventDefault()
    dismiss()
  })
  const fallback = addStyles(root, styles)
  element.append(...(fallback ? [fallback] : []), opener, close)
  return {
    element,
    set(next) {
      element.setAttribute("aria-label", next.label)
      name.textContent = next.name
      text.textContent = next.text
      close.setAttribute("aria-label", next.dismiss)
      close.title = next.dismiss
    },
    hide() {
      if (element.hidden) return
      const root = element.getRootNode() as Document | ShadowRoot
      const held = element.contains(root.activeElement)
      element.hidden = true
      if (held) root.querySelector<HTMLElement>(".launcher")?.focus()
    },
  }
}
