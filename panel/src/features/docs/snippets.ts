export type Stack = "html" | "nuxt" | "react" | "shadcn"

export function docsSnippet(stack: Stack, server: string, key: string) {
  if (stack === "shadcn")
    return "npx shadcn@latest add https://useyuva.com/r/yuva-discussions.json https://useyuva.com/r/yuva-page-feedback.json"
  if (stack === "nuxt")
    return `// npm install useyuva
// nuxt.config.ts
export default defineNuxtConfig({
  modules: ["useyuva/nuxt"],
  yuva: {
    server: "${server}",
    channel: "${key}",
  },
})

<!-- your docs page, after the content -->
<YuvaDiscussions :page-title="page.title" />
<YuvaPageFeedback :page-title="page.title" />`
  if (stack === "react")
    return `// npm install useyuva
"use client"
import { YuvaDiscussions, YuvaPageFeedback } from "useyuva/react"

const server = "${server}"
const channel = "${key}"

export function PageHelp({ title }: { title: string }) {
  return (
    <>
      <YuvaDiscussions channel={channel} server={server} pageTitle={title} />
      <YuvaPageFeedback channel={channel} server={server} pageTitle={title} />
    </>
  )
}`
  return `<script src="${server}/yuva-docs.js" defer></script>

<yuva-discussions
  channel="${key}"
  server="${server}"
></yuva-discussions>
<yuva-page-feedback
  channel="${key}"
  server="${server}"
></yuva-page-feedback>`
}
