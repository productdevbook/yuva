import { definePlugin, defineServer } from "hamur/server"
import { loadContent } from "#app/lib/content"

export {
  appleTouchIcon,
  favicon,
  icon,
  iconPng,
  iconSquare,
  logo,
  logoWhite,
  ogImage,
  ogPost,
  socialIcon,
} from "./images"
export { contract, llms, llmsFull, rss, scalar, search, searchLocale, sitemap } from "./text"
export { templateFile } from "./templates"

export default defineServer({ plugins: [definePlugin(loadContent)] })
