import content from "@hamur/content"
import fonts from "@hamur/fonts"
import icon from "@hamur/icon"
import image from "@hamur/image"
import seo from "@hamur/seo"
import tailwind from "@hamur/tailwind"
import { defineConfig } from "hamur"
import lingui from "./modules/lingui"
import shadcn from "./modules/shadcn"
import { afterParse } from "./src/lib/markdown"
import { brandAssets, docsRoot, locales, SITE } from "./src/lib/routes"
import { previewFiles, socialIcons } from "./src/lib/templates"

const files = [
  "/apple-touch-icon.png",
  ...Object.values(brandAssets),
  "/docs/api/scalar.js",
  ...locales.map((l) => `${docsRoot(l)}search.json`),
  "/favicon.svg",
  ...socialIcons().map((i) => `/i/s/${i.name}`),
  "/llms-full.txt",
  "/llms.txt",
  "/openapi.yaml",
  ...previewFiles().map((f) => `/template-files/${f.path}`),
]

export default defineConfig(() => ({
  framework: "react",
  preset: "static",
  srcDir: "src",
  site: { url: SITE, name: "Yuva", headDefaults: false },
  app: { hydrate: "islands", trailingSlash: "always" },
  build: {
    inlineStyles: 1_000_000,
    external: ["@resvg/resvg-js", "shiki", "typescript"],
  },
  prerender: { crawl: false, routes: files, onUnseenRoutes: "fail" },
  markdown: { html: true, highlight: false },
  hooks: { "content:file:afterParse": afterParse },
  typescript: { tsConfig: { moduleDetection: "force" } },
  use: [
    tailwind(),
    fonts({
      defaults: {
        weights: ["100 900"],
        subsets: ["latin", "latin-ext", "cyrillic", "cyrillic-ext", "greek", "greek-ext", "vietnamese", "symbols2"],
      },
      families: [
        { name: "Inter", provider: "npm" },
        { name: "Geist", provider: "npm", preload: false },
        { name: "Geist Mono", provider: "npm", preload: false },
        { name: "SF Mono", provider: "none" },
      ],
    }),
    image({ format: ["webp"], quality: 82, widths: [390, 585, 720, 780, 1080, 1440, 2160] }),
    content({ prerender: false }),
    seo({ sitemap: { sources: ["/_sitemap"], exclude: ["/**"] }, schemaOrg: false, linkChecker: false }),
    icon({ customCollections: [{ prefix: "yuva", dir: "src/assets/icons" }], clientBundle: { scan: false } }),
    lingui(),
    shadcn(),
  ],
}))
