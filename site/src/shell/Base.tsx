import { useHead, useSeoMeta } from "@hamur/adapter-react"
import { clsx } from "clsx"
import { prerenderRoutes, type JsonLdThing } from "hamur/app"
import type { ReactNode } from "react"
import { absolute, home, locales, ogLocale, type Locale } from "#app/lib/routes"
import Document from "#app/shell/Document"
import SiteFooter from "#app/site/SiteFooter"
import SiteHeader from "#app/site/SiteHeader"

interface Props {
  locale: Locale
  title: string
  description: string
  jsonLd?: JsonLdThing[]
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
  const ogImage = image ?? `/og/${locale}.png`
  prerenderRoutes(ogImage)
  useSeoMeta({
    title,
    description,
    ...(noindex && { robots: "noindex" }),
    ogSiteName: "Yuva",
    ogType: type,
    ogTitle: title,
    ogDescription: description,
    ogUrl: absolute(paths[locale]),
    ogLocale: ogLocale[locale],
    ogImage: { url: ogImage, width: 1200, height: 630, alt: title },
    twitterCard: "summary_large_image",
    twitterSite: "@useyuva",
    twitterImage: ogImage,
  })
  useHead({
    meta: locales.filter((l) => l !== locale).map((l) => ({ property: "og:locale:alternate", content: ogLocale[l] })),
    link: [
      ...(noindex ? [] : [{ rel: "canonical", href: paths[locale] }]),
      ...(translated && !noindex
        ? [
            ...locales.map((l) => ({ rel: "alternate", hreflang: l, href: paths[l] })),
            { rel: "alternate", hreflang: "x-default", href: paths.en },
          ]
        : []),
    ],
    script: [{ innerHTML: localeScript(locale, translated && !noindex ? paths.en : "") }],
    jsonLd,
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
        <div className="s">
          <SiteHeader locale={locale} paths={paths} tone="solid" />
        </div>
        <main id="main" className={clsx(!wide && "mx-auto max-w-6xl border-x border-rule")}>
          {children}
        </main>
        <div className="s">
          <SiteFooter locale={locale} />
        </div>
      </div>
    </Document>
  )
}
