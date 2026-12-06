export type Stack = "html" | "react" | "nuxt" | "shadcn" | "api"

export const STACKS: Stack[] = ["html", "react", "nuxt", "shadcn", "api"]

export function subscribeLines(stack: Stack, server: string, key: string, listId: string, nameRequired: boolean) {
  const name = nameRequired ? [`  name="required"`] : []
  if (stack === "react") {
    return [
      `// npm install useyuva`,
      `"use client"`,
      `import { YuvaSubscribe } from "useyuva/react"`,
      ``,
      `export function Newsletter() {`,
      `  return (`,
      `    <YuvaSubscribe`,
      `      channel="${key}"`,
      `      server="${server}"`,
      `      lists={["${listId}"]}`,
      ...(nameRequired ? [`      name="required"`] : []),
      `    />`,
      `  )`,
      `}`,
    ].join("\n")
  }
  if (stack === "nuxt") {
    return [
      `// npm install useyuva`,
      `// nuxt.config.ts`,
      `export default defineNuxtConfig({`,
      `  modules: ["useyuva/nuxt"],`,
      `  yuva: {`,
      `    server: "${server}",`,
      `    channel: "${key}",`,
      `  },`,
      `})`,
      ``,
      `<!-- any page or component -->`,
      `<YuvaSubscribe :lists="['${listId}']"${nameRequired ? ` name="required"` : ""} />`,
    ].join("\n")
  }
  if (stack === "api") {
    return [
      `const base = "${server}/client/v1/channels/${key}"`,
      ``,
      `const { form_token } = await (await fetch(base + "/lists")).json()`,
      ``,
      `await fetch(base + "/subscriptions", {`,
      `  method: "POST",`,
      `  headers: { "Content-Type": "application/json" },`,
      `  body: JSON.stringify({`,
      `    email: "name@example.com",`,
      `    list_ids: ["${listId}"],`,
      `    page_url: location.href,`,
      `    consent_text: "I want to get e-mails from this list.",`,
      `    form_token,`,
      `    website: "",`,
      `  }),`,
      `})`,
    ].join("\n")
  }
  if (stack === "shadcn") {
    return [
      `npx shadcn@latest add https://useyuva.com/r/yuva-subscribe.json`,
      ``,
      `import { YuvaSubscribe } from "@/components/yuva-subscribe"`,
      ``,
      `<YuvaSubscribe`,
      `  server="${server}"`,
      `  channel="${key}"`,
      `  lists={["${listId}"]}`,
      ...(nameRequired ? [`  name="required"`] : []),
      `/>`,
    ].join("\n")
  }
  return [
    `<script src="${server}/yuva-subscribe.js" defer></script>`,
    ``,
    `<yuva-subscribe`,
    `  channel="${key}"`,
    `  server="${server}"`,
    `  lists="${listId}"`,
    ...name,
    `></yuva-subscribe>`,
  ].join("\n")
}
