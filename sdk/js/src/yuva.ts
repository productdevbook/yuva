import { define, scriptSrc, YuvaChatElement } from "./element"

YuvaChatElement.loadPanel = () => import(/* @vite-ignore */ new URL("yuva-chat.js", scriptSrc || location.href).href)
define()
