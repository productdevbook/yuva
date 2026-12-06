export function chatLines(server: string, key: string) {
  return [
    `<script defer`,
    `  src="${server}/yuva.js"></script>`,
    `<yuva-chat`,
    `  channel="${key}"`,
    `  server="${server}"`,
    `></yuva-chat>`,
  ].join("\n")
}

export type DocsStack = "html" | "nuxt" | "react"

export function docsLines(stack: DocsStack, server: string, key: string) {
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
      `<!-- your docs page, after the content -->`,
      `<YuvaDiscussions :page-title="page.title" />`,
      `<YuvaPageFeedback :page-title="page.title" />`,
    ].join("\n")
  }
  if (stack === "react") {
    return [
      `// npm install useyuva`,
      `"use client"`,
      `import { YuvaDiscussions, YuvaPageFeedback } from "useyuva/react"`,
      ``,
      `const server = "${server}"`,
      `const channel = "${key}"`,
      ``,
      `export function PageHelp({ title }: { title: string }) {`,
      `  return (`,
      `    <>`,
      `      <YuvaDiscussions channel={channel} server={server} pageTitle={title} />`,
      `      <YuvaPageFeedback channel={channel} server={server} pageTitle={title} />`,
      `    </>`,
      `  )`,
      `}`,
    ].join("\n")
  }
  return [
    `<script src="${server}/yuva-docs.js" defer></script>`,
    ``,
    `<yuva-discussions`,
    `  channel="${key}"`,
    `  server="${server}"`,
    `></yuva-discussions>`,
    `<yuva-page-feedback`,
    `  channel="${key}"`,
    `  server="${server}"`,
    `></yuva-page-feedback>`,
  ].join("\n")
}

export type SdkPlatform = "ios" | "android" | "js"

export function sdkLines(platform: SdkPlatform, server: string, key: string, version: string | undefined) {
  const release = version && /^\d+\.\d+\.\d+$/.test(version) ? version : null
  if (platform === "ios") {
    return [
      `// Package.swift`,
      `.package(`,
      `    url: "https://github.com/productdevbook/yuva.git",`,
      `    ${release ? `exact: "${release}"` : `branch: "main"`}`,
      `),`,
      `.product(name: "YuvaKit", package: "yuva"),`,
      ``,
      `import YuvaKit`,
      ``,
      `let yuva = YuvaClient(configuration: YuvaConfiguration(`,
      `    serverURL: URL(string: "${server}")!,`,
      `    channelKey: "${key}"`,
      `))`,
    ].join("\n")
  }
  if (platform === "android") {
    return [
      `// settings.gradle.kts: maven("https://jitpack.io")`,
      `implementation("com.github.productdevbook:yuva:${release ? `v${release}` : "main-SNAPSHOT"}")`,
      ``,
      `val yuva = YuvaClient(`,
      `    context,`,
      `    YuvaConfiguration(`,
      `        serverUrl = "${server}",`,
      `        channelKey = "${key}",`,
      `    ),`,
      `)`,
    ].join("\n")
  }
  return [
    `// npm install useyuva`,
    `import { createYuvaClient } from "useyuva"`,
    ``,
    `const yuva = createYuvaClient({`,
    `  server: "${server}",`,
    `  channel: "${key}",`,
    `})`,
    `await yuva.connect()`,
  ].join("\n")
}
