import { useLingui } from "@lingui/react/macro"
import { useEffect, useRef } from "react"

function loadWidget() {
  if (customElements.get("yuva-chat") || document.querySelector("script[data-yuva-widget]")) return
  const script = document.createElement("script")
  script.src = "/yuva.js"
  script.dataset.yuvaWidget = ""
  document.head.append(script)
}

function forgetVisitor(publicKey: string) {
  try {
    // The widget keeps the visitor id and its session under this key.
    localStorage.removeItem(`yuva:${publicKey}`)
  } catch {
    // Storage can be blocked; then the widget kept nothing either.
  }
}

export function LiveChat({ publicKey }: { publicKey: string }) {
  const { i18n } = useLingui()
  const host = useRef<HTMLDivElement>(null)
  const locale = i18n.locale
  useEffect(() => {
    loadWidget()
    const chat = document.createElement("yuva-chat")
    chat.setAttribute("channel", publicKey)
    chat.setAttribute("server", window.location.origin)
    chat.setAttribute("layout", "embedded")
    chat.setAttribute("locale", locale)
    host.current?.replaceChildren(chat)
    const forget = () => forgetVisitor(publicKey)
    window.addEventListener("pagehide", forget)
    return () => {
      window.removeEventListener("pagehide", forget)
      chat.remove()
      forget()
    }
  }, [publicKey, locale])
  return <div ref={host} className="h-[34rem] max-h-[70vh] w-full max-w-96 overflow-hidden rounded-xl border" />
}
