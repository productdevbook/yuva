import { siteCopy } from "#app/copy/site"
import { i18nFor } from "#app/i18n"
import { appUrl, docsPath, type Locale } from "#app/lib/routes"
import { endBand, endMark, texts } from "#app/site/art"
import Svg from "#app/site/Svg"

export type Mark = { c: string; l: string; at: string }

const placed = [
  { left: 0, top: 0, rotate: -3 },
  { left: 150, top: 52, rotate: 2 },
  { left: 60, top: 110, rotate: -1 },
]

export const defaultMarks: Mark[] = [
  { c: "#257de0", l: "K", at: "13:34" },
  { c: "#f47230", l: "S", at: "13:41" },
  { c: "#00b894", l: "D", at: "13:44" },
]

interface Props {
  locale: Locale
  title: string
  lead: string
  marks?: Mark[]
  band?: string
}

export default function EndStrip({ locale, title, lead, marks = defaultMarks, band = endBand }: Props) {
  const t = siteCopy(i18nFor(locale))
  return (
    <section className="wall end">
      <div className="wrap in">
        <div>
          <h2 className="h2">{title}</h2>
          <p className="lead" style={{ marginTop: 18 }}>
            {lead}
          </p>
          <div className="acts">
            <a className="btn white" href={appUrl(locale, { signup: "1" })}>
              {t.startFree}
            </a>
            <a className="btn ghost" href={docsPath("install/")[locale]}>
              {t.readSetup}
            </a>
          </div>
        </div>
        <div className="objs" aria-hidden="true">
          <Svg html={band} />
          {marks.map((m, i) => (
            <div
              key={m.at}
              className="lt"
              style={{ left: placed[i]!.left, top: placed[i]!.top, transform: `rotate(${placed[i]!.rotate}deg)` }}
            >
              <span
                className="st"
                style={{ ["--c" as string]: m.c, position: "absolute", right: 12, top: 12, width: 34, height: 40 }}
              >
                <span style={{ fontSize: 16 }}>{m.l}</span>
              </span>
              <span style={{ position: "absolute", right: 26, top: 6, width: 52 }}>
                <Svg html={texts(endMark, [t.company.toLocaleUpperCase(locale), t.answered, m.at])} />
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
