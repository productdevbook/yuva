import image from "@hamur/image"
import tailwind from "@hamur/tailwind"
import { defineConfig } from "hamur"
import lingui from "./modules/lingui"
import shadcn from "./modules/shadcn"
import { files } from "./src/lib/files"
import { SITE } from "./src/lib/routes"

export default defineConfig(() => ({
  framework: "react",
  preset: "static",
  srcDir: "src",
  site: { url: SITE, name: "Yuva", headDefaults: false },
  app: { hydrate: "islands", trailingSlash: "always" },
  build: {
    inlineStyles: 1_000_000,
    external: ["@resvg/resvg-js", "satteri", "shiki", "typescript"],
  },
  prerender: { crawl: false, routes: files(), onUnseenRoutes: "fail" },
  typescript: { tsConfig: { moduleDetection: "force" } },
  use: [
    tailwind(),
    image({ format: ["webp"], quality: 82, widths: [390, 585, 720, 780, 1080, 1440, 2160] }),
    lingui(),
    shadcn(),
  ],
}))
