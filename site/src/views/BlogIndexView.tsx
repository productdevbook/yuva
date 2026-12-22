import { blogCopy } from "#app/copy/pages"
import { i18nFor } from "#app/i18n"
import { isoDay, listFor, minutes, posts, slugOf } from "#app/lib/blog"
import { bcp47, blog, post, type Locale } from "#app/lib/routes"
import { topics, type Topic } from "#app/lib/topics"
import Base from "#app/shell/Base"
import * as art from "#app/site/art"
import EndStrip from "#app/site/EndStrip"
import SiteFooter from "#app/site/SiteFooter"
import SiteHeader from "#app/site/SiteHeader"
import Svg from "#app/site/Svg"
import "#app/styles/site/blog.css"

const colors: Record<Topic, string> = { release: "#1f4e96", intro: "#b4430f", analytics: "#0f5f69", mobile: "#53399c" }
const bySlug: Record<string, string> = {
  "yuva-0-1-0": art.coverRelease,
  "yuva-mobile-sdks": art.coverMobile,
  "yuva-analytics": art.coverAnalytics,
  "yuva-0-0-19": art.coverRelease2,
  "yuva-0-0-12": art.coverRelease3,
  "yuva-0-0-9": art.coverRelease4,
  "introducing-yuva": art.coverIntro,
}
const byTopic: Record<Topic, string> = {
  release: art.coverRelease,
  intro: art.coverIntro,
  analytics: art.coverAnalytics,
  mobile: art.coverMobile,
}

export default function BlogIndexView({ locale }: { locale: Locale }) {
  const t = blogCopy(i18nFor(locale))
  const tag = bcp47[locale]
  const topicOf = new Map(posts().map((p) => [slugOf(p.id), (p.topic ?? "release") as Topic]))
  const list = listFor(locale).map((p) => ({ ...p, topic: topicOf.get(p.slug) ?? "release" }))
  const date = new Intl.DateTimeFormat(tag, { dateStyle: "medium", timeZone: "UTC" })
  const month = list[0]
    ? new Intl.DateTimeFormat(tag, { month: "long", timeZone: "UTC" }).format(new Date(list[0].entry.date))
    : ""
  const used = topics.filter((x) => list.some((p) => p.topic === x))
  const cover = (p: (typeof list)[number]) => art.texts(bySlug[p.slug] ?? byTopic[p.topic], [t.topic[p.topic]])
  const when = (p: (typeof list)[number]) => (
    <time dateTime={isoDay(p.entry.date)}>{date.format(new Date(p.entry.date))}</time>
  )
  return (
    <Base locale={locale} title={t.metaTitle} description={t.description} paths={blog} shell>
      <div className="s s-blog">
        <main id="main">
          <section className="bhead">
            <SiteHeader locale={locale} paths={blog} current="blog" tone="solid" />
            <div className="wrap bt">
              <h1 className="h1 bh1">{t.letters}</h1>
              <Svg className="art" html={art.texts(art.blogArt, ["YUVA", month.toLocaleUpperCase(tag)])} />
            </div>
          </section>
          <nav className="bband" aria-label={t.topics}>
            <Svg html={art.blogBand} />
            <div className="wrap fr" data-pick="topic">
              {(["all", ...used] as const).map((x) => (
                <button key={x} type="button" className="chip" aria-pressed={x === "all"} data-value={x}>
                  {x !== "all" && <i style={{ background: colors[x] }}></i>}
                  {x === "all" ? t.all : t.topic[x]}{" "}
                  <span className="k num">{list.filter((p) => x === "all" || p.topic === x).length}</span>
                </button>
              ))}
            </div>
          </nav>
          <section className="wrap">
            <div className="bintro">
              <p>{t.intro}</p>
              <a href="/blog/rss.xml">
                <Svg html={art.rss} />
                {t.rss}
              </a>
            </div>
            {list.map((p, i) => (
              <a
                key={p.slug}
                className="pf"
                href={post(p.slug, p.lang)}
                hrefLang={p.lang}
                data-topic={p.topic}
                hidden={i !== 0}
              >
                <figure>
                  <Svg html={cover(p)} />
                </figure>
                <div lang={p.lang}>
                  <p className="pd">
                    {t.latest} · {when(p)} · {t.readTime(minutes(p.entry))}
                  </p>
                  <h2>{p.entry.title}</h2>
                  <p className="d">{p.entry.description}</p>
                  <span className="go">
                    {t.readShort} <Svg html={art.arrow} />
                  </span>
                </div>
              </a>
            ))}
            <div className="pgrid">
              {list.map((p, i) => (
                <a
                  key={p.slug}
                  className="pc"
                  href={post(p.slug, p.lang)}
                  hrefLang={p.lang}
                  data-topic={p.topic}
                  hidden={i === 0}
                >
                  <figure>
                    <Svg html={cover(p)} />
                  </figure>
                  <div className="tx" lang={p.lang}>
                    <p className="pd">{when(p)}</p>
                    <h3>{p.entry.title}</h3>
                    <p className="d">{p.entry.description}</p>
                  </div>
                </a>
              ))}
            </div>
          </section>
          <EndStrip
            locale={locale}
            title={t.endTitle}
            lead={t.endLead}
            band={art.endBandBlog}
            marks={[
              { c: "#f2a600", l: "K", at: "13:36" },
              { c: "#ee7fac", l: "P", at: "13:46" },
            ]}
          />
        </main>
        <SiteFooter locale={locale} />
      </div>
    </Base>
  )
}
