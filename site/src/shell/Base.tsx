import { useHead } from "@hamur/adapter-react"
import { clsx } from "clsx"
import type { ReactNode } from "react"
import { absolute, home, locales, ogLocale, type Locale } from "#app/lib/routes"
import Document from "#app/shell/Document"
import Footer from "#app/shell/Footer"
import Header from "#app/shell/Header"

interface Props {
  locale: Locale
  title: string
  description: string
  jsonLd?: object[]
  noindex?: boolean
  paths?: Record<Locale, string>
  translated?: boolean
  type?: "website" | "article"
  image?: string
  wide?: boolean
  bare?: boolean
  shell?: boolean
  children: ReactNode
}

const localeScript = (
  locale: Locale,
  rel: string
) => `;(function(){var L=${JSON.stringify(locales)},cur=${JSON.stringify(locale)},rel=${JSON.stringify(rel)},h=location.hostname
function save(c){try{var d=/^[\\d.]+$/.test(h)||h.indexOf(":")>-1||h.indexOf(".")<0?"":";Domain="+h.replace(/^www\\./,"")
document.cookie="yuva_locale="+c+d+";Path=/;Max-Age=31536000;SameSite=Lax"+(location.protocol==="https:"?";Secure":"")}catch(e){}}
if(cur!=="en")save(cur)
else if(rel){var m=/(?:^|; )yuva_locale=([^;]+)/.exec(document.cookie),c=m&&m[1]
if(c&&c!=="en"&&L.indexOf(c)>0&&location.pathname===rel)location.replace("/"+c+rel+location.search+location.hash)}
document.addEventListener("click",function(e){var a=e.target instanceof Element?e.target.closest("details[data-lang] a[hreflang],a[hreflang][lang]"):null
if(a)save(a.getAttribute("hreflang"))})})()`
const serialize = (o: object) => JSON.stringify(o).replace(/</g, "\\u003c")

export default function Base({
  locale,
  title,
  description,
  jsonLd = [],
  noindex = false,
  paths = home,
  translated = true,
  type = "website",
  image,
  wide = false,
  bare = false,
  shell = false,
  children,
}: Props) {
  const canonical = absolute(paths[locale])
  const ogImage = absolute(image ?? `/og/${locale}.png`)
  useHead({
    title,
    meta: [
      { name: "description", content: description },
      ...(noindex ? [{ name: "robots", content: "noindex" }] : []),
      { property: "og:site_name", content: "Yuva" },
      { property: "og:type", content: type },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:url", content: canonical },
      { property: "og:locale", content: ogLocale[locale] },
      ...locales.filter((l) => l !== locale).map((l) => ({ property: "og:locale:alternate", content: ogLocale[l] })),
      { property: "og:image", content: ogImage },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:image:alt", content: title },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:site", content: "@useyuva" },
      { name: "twitter:image", content: ogImage },
    ],
    link: noindex
      ? []
      : [
          { rel: "canonical", href: canonical },
          ...(translated
            ? [
                ...locales.map((l) => ({
                  key: `hreflang-${l}`,
                  rel: "alternate",
                  hreflang: l,
                  href: absolute(paths[l]),
                })),
                { rel: "alternate", hreflang: "x-default", href: absolute(paths.en) },
              ]
            : []),
        ],
    script: [
      { innerHTML: localeScript(locale, translated && !noindex ? paths.en : "") },
      ...jsonLd.map((o) => ({ type: "application/ld+json", innerHTML: serialize(o) })),
    ],
  })
  if (shell) return <Document locale={locale}>{children}</Document>
  if (bare)
    return (
      <Document locale={locale}>
        <main id="main">{children}</main>
      </Document>
    )
  return (
    <Document locale={locale}>
      <div className="overflow-x-clip">
        <Header locale={locale} paths={paths} wide={wide} />
        <main id="main" className={clsx(!wide && "mx-auto max-w-6xl border-x border-rule")}>
          {children}
        </main>
        <Footer locale={locale} paths={paths} wide={wide} />
      </div>
    </Document>
  )
}
