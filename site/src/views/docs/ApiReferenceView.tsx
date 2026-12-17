import { useHead } from "@hamur/adapter-react"
import "#app/styles/scalar.css"
import { docsCopy } from "#app/copy/docs"
import { i18nFor } from "#app/i18n"
import Base from "#app/shell/Base"
import DocsHeader from "#app/shell/DocsHeader"
import { docsPath, type Locale } from "#app/lib/routes"

const startScript = `;(function () {
  var el = document.getElementById("yuva-api-reference")
  var config = JSON.parse(el.dataset.config)
  var dark = window.matchMedia("(prefers-color-scheme: dark)")
  var chosen = document.documentElement.dataset.theme
  config.forceDarkModeState = (chosen || (dark.matches ? "dark" : "light")) === "dark" ? "dark" : "light"
  window.Scalar.createApiReference(el, config)
})()`

interface Props {
  locale: Locale
}

export default function ApiReferenceView({ locale }: Props) {
  const t = docsCopy(i18nFor(locale))
  const config = {
    sources: [{ url: "/openapi.yaml", agent: { disabled: true } }],
    theme: "none",
    layout: "modern",
    withDefaultFonts: false,
    telemetry: false,
    hideClientButton: false,
    hideDarkModeToggle: true,
    hideDownloadButton: false,
    documentDownloadType: "yaml",
    showDeveloperTools: "never",
    showToolbar: "never",
    showOperationId: true,
    defaultHttpClient: { targetKey: "shell", clientKey: "curl" },
    orderRequiredPropertiesFirst: true,
    mcp: { disabled: true },
    agent: { disabled: true },
    servers: [{ url: "https://support.example.com", description: "Your Yuva server" }],
    localization: { locale },
  }
  useHead({
    script: [
      { src: "/docs/api/scalar.js", tagPosition: "bodyClose" },
      { innerHTML: startScript, tagPosition: "bodyClose" },
    ],
  })
  return (
    <Base
      locale={locale}
      title={`${t.apiReference} · Yuva docs`}
      description={t.api.description}
      paths={docsPath("api/")}
      bare
    >
      <DocsHeader locale={locale} paths={docsPath("api/")} section="api" />
      <div id="yuva-api-reference" className="yuva-scalar" data-config={JSON.stringify(config)}></div>
    </Base>
  )
}
