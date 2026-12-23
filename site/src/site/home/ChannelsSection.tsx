import { absolute, docsPath, localized, type Locale } from "#app/lib/routes"
import { shots } from "#app/lib/shots"
import * as art from "#app/site/art"
import CodeBox from "#app/site/CodeBox"
import { site } from "#app/site/config"
import { fill, type Ctx } from "#app/site/ctx"
import More from "#app/site/More"
import Svg from "#app/site/Svg"
import Tabs from "#app/site/Tabs"
import Shot from "#app/ui/Shot"

const S = site.server

export const installs = [
  {
    id: "html",
    dev: "web",
    file: "index.html",
    code: `<script src="${S}/yuva.js" defer></script>\n<yuva-chat channel="yuva_pk_…"></yuva-chat>`,
  },
  { id: "npm", dev: "web", file: "Terminal", code: 'npm install useyuva\n\nimport "useyuva/chat"' },
  {
    id: "react",
    dev: "web",
    file: "App.tsx",
    code: 'import { createYuvaClient } from "useyuva"\nimport { YuvaProvider, useMessages } from "useyuva/react"\n\nconst yuva = createYuvaClient({ server, channel })\n\n<YuvaProvider client={yuva}>\n  <Inbox />\n</YuvaProvider>',
  },
  {
    id: "nuxt",
    dev: "web",
    file: "nuxt.config.ts",
    code: `export default defineNuxtConfig({\n  modules: ["useyuva/nuxt"],\n  yuva: { server: "${S}", channel: "yuva_pk_…" },\n})\n\n<YuvaChat />`,
  },
  { id: "shadcn", dev: "web", file: "Terminal", code: `npx shadcn@latest add ${absolute("/r/yuva-chat.json")}` },
  {
    id: "swift",
    dev: "ios",
    file: "Package.swift · Xcode",
    code: `// Xcode → File → Add Package Dependencies…\n// https://github.com/productdevbook/yuva.git · YuvaKit\n\nimport YuvaKit\n\nlet yuva = YuvaClient(configuration: YuvaConfiguration(\n    serverURL: URL(string: "${S}")!,\n    channelKey: "yuva_pk_…"\n))\n\nYuvaConversationsView(client: yuva, openConversationId: $openId)`,
  },
  {
    id: "kotlin",
    dev: "android",
    file: "build.gradle.kts",
    code: `// settings.gradle.kts → repositories\nmaven("https://jitpack.io")\n\n// build.gradle.kts → dependencies\nimplementation("${site.kotlin}")\n\nval yuva = YuvaClient(context, YuvaConfiguration(\n    serverUrl = "${S}",\n    channelKey = "yuva_pk_…",\n))`,
  },
] as const

export default function ChannelsSection({ ctx, locale }: { ctx: Ctx; locale: Locale }) {
  const { c, s } = ctx
  const t = c.channels
  const shot = shots(locale)
  const docs = (rel: string) => docsPath(rel)[locale]
  const links = {
    html: docs("widget/"),
    npm: docs("headless/"),
    react: docs("headless/"),
    nuxt: docs("widget/"),
    shadcn: localized("/shadcn/")[locale],
    swift: docs("mobile/"),
    kotlin: docs("mobile/"),
  }
  const web = installs
    .filter((i) => i.dev === "web")
    .map((i) => i.id)
    .join(" ")
  return (
    <section className="sec grey" id="channels">
      <div className="wrap">
        <p className="kick">
          <Svg html={art.iconChat} /> {t.kick} · <Svg html={art.iconPhone} /> {t.kick2}
        </p>
        <h2 className="h2">{t.title}</h2>
        <p className="lead" style={{ marginTop: 18 }}>
          {t.lead}
        </p>
        <div className="stage2">
          <div>
            <div className="devs" data-devs={web}>
              <figure className="browser">
                <div className="bt">
                  <i></i>
                  <i></i>
                  <i></i>
                  <span>kuzeyyazilim.com</span>
                </div>
                <Shot
                  light={shot.widget.light}
                  alt={t.webAlt}
                  widths={[720, 1080, 1440]}
                  sizes="(max-width: 720px) 100vw, 480px"
                  lazy={false}
                />
              </figure>
              <figure className="iphone dim">
                <span data-for="inst" data-when={`${web} swift`}>
                  <Shot light={shot.ios.thread.light} alt={t.iosAlt} widths={[390, 585]} sizes="230px" lazy={false} />
                </span>
                <span data-for="inst" data-when="kotlin" hidden>
                  <Shot
                    light={shot.android.thread.light}
                    alt={t.androidAlt}
                    widths={[390, 585]}
                    sizes="230px"
                    lazy={false}
                  />
                </span>
              </figure>
            </div>
            <p className="devcap">
              <span data-for="inst" data-when={web}>
                {fill(t.webNote, "kuzeyyazilim.com")}
              </span>
              <span data-for="inst" data-when="swift" hidden>
                {t.iosNote}
              </span>
              <span data-for="inst" data-when="kotlin" hidden>
                {t.androidNote}
              </span>
            </p>
          </div>
          <div className="inst">
            <Tabs
              name="inst"
              label={t.install}
              value="html"
              items={[
                ["html", t.scriptTag],
                ["npm", "npm"],
                ["react", "React"],
                ["nuxt", "Vue · Nuxt"],
                ["shadcn", "shadcn"],
                ["swift", "Swift"],
                ["kotlin", "Kotlin"],
              ]}
            />
            <CodeBox name="inst" items={[...installs]} value="html" copyLabel={s.copy} copiedLabel={s.copied} />
            {installs.map((i) => (
              <div key={i.id} data-for="inst" data-when={i.id} hidden={i.id !== "html"}>
                <div className="req">
                  <p>
                    <b>{t.needs}</b>
                    <span>{t.tabs[i.id].req}</span>
                  </p>
                  <p>
                    <b>{t.gives}</b>
                    <span>{t.tabs[i.id].gets}</span>
                  </p>
                </div>
                <p style={{ marginTop: 22 }}>
                  <More href={links[i.id]}>{t.tabs[i.id].link}</More>
                </p>
              </div>
            ))}
          </div>
        </div>
        <div className="apps">
          <div>
            <h3 className="h3">{t.homeTitle}</h3>
            <p className="sm-t" style={{ marginTop: 6 }}>
              {t.homeLead}
            </p>
            <ul>
              {t.home.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="h3">{t.appTitle}</h3>
            <p className="sm-t" style={{ marginTop: 6 }}>
              {t.appLead}
            </p>
            <ul>
              {t.app.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  )
}
