import { brandAssets, docsRoot, locales } from "./routes"
import { postFiles } from "./content"
import { previewFiles, socialIcons } from "./templates"

export const files = () => [
  "/apple-touch-icon.png",
  "/blog/rss.xml",
  ...Object.values(brandAssets),
  "/docs/api/scalar.js",
  ...locales.map((l) => `${docsRoot(l)}search.json`),
  "/favicon.svg",
  ...socialIcons().map((i) => `/i/s/${i.name}`),
  "/llms-full.txt",
  "/llms.txt",
  ...locales.map((l) => `/og/${l}.png`),
  ...postFiles().map((p) => `/og/blog/${p.id}.png`),
  "/openapi.yaml",
  "/robots.txt",
  "/sitemap.xml",
  ...previewFiles().map((f) => `/template-files/${f.path}`),
]
