import { define, scriptSrc, YuvaChatElement } from "./element"

declare const YUVA_CHAT_PROACTIVE: string

YuvaChatElement.loadPanel = () => import(/* @vite-ignore */ new URL("yuva-chat.js", scriptSrc || location.href).href)
YuvaChatElement.loadProactive = () =>
  import(/* @vite-ignore */ new URL(YUVA_CHAT_PROACTIVE, scriptSrc || location.href).href)
define()
