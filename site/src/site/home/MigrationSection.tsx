import { docsPath, type Locale } from "#app/lib/routes"
import * as art from "#app/site/art"
import { fill, type Ctx } from "#app/site/ctx"
import More from "#app/site/More"
import Svg from "#app/site/Svg"

type Kind = "mb" | "hd" | "fl"

export default function MigrationSection({ ctx, locale }: { ctx: Ctx; locale: Locale }) {
  const t = ctx.c.migration
  const a = t.auth
  const signIn = (name: string) => fill(a.signIn, "", name)
  const groups: [Kind, string, string, [string, string, string][]][] = [
    [
      "mb",
      t.mailboxes,
      art.srcMailbox,
      [
        ["Gmail", a.app, "migrate-gmail"],
        ["Google Workspace", a.app, "migrate-google-workspace"],
        ["Outlook.com", a.microsoft, "migrate-outlook"],
        ["Microsoft 365", a.microsoft, "migrate-microsoft365"],
        ["Yandex", a.app, "migrate-yandex"],
        ["iCloud", a.icloud, "migrate-icloud"],
        ["Zoho Mail", a.app, "migrate-zoho"],
        ["Yahoo Mail", a.app, "migrate-yahoo"],
        ["Fastmail", a.app, "migrate-fastmail"],
        ["GMX, mail.com", a.app, "migrate-gmx"],
        [t.otherImap, a.imap, "migrate-imap"],
      ],
    ],
    [
      "hd",
      t.helpdesks,
      art.srcHelpdesk,
      [
        ["Zendesk", signIn("Zendesk"), "migrate-zendesk"],
        ["Help Scout", signIn("Help Scout"), "migrate-helpscout"],
        ["Chatwoot", a.chatwoot, "migrate-chatwoot"],
        ["Front", a.apiToken, "migrate-front"],
        ["Freshdesk", a.freshdesk, "migrate-freshdesk"],
        ["Intercom", a.accessToken, "migrate-intercom"],
        ["Crisp", a.crisp, "migrate-crisp"],
      ],
    ],
    [
      "fl",
      t.files,
      art.srcFile,
      [
        ["Google Takeout", a.file, "migrate-files"],
        ["mbox", a.file, "migrate-files"],
        [".eml", a.file, "migrate-files"],
        ["Maildir", a.zip, "migrate-files"],
      ],
    ],
  ]
  const what = { mb: t.whatMail, hd: t.whatDesk, fl: t.whatFile }
  const note = { mb: t.noteMail, hd: t.noteDesk, fl: t.noteFile }
  const all = groups.flatMap(([kind, , , items]) =>
    items.map((x, i) => ({ kind, id: `${kind}${i}`, name: x[0], auth: x[1], doc: x[2] }))
  )
  return (
    <section className="sec grey" id="migration">
      <div className="wrap">
        <p className="kick">{t.kick}</p>
        <h2 className="h2">{t.title}</h2>
        <p className="lead" style={{ marginTop: 18 }}>
          {t.lead}
        </p>
        <div className="mg">
          <div data-pick="mig">
            {groups.map(([kind, title, obj, items]) => (
              <div key={kind} className="mgg">
                <h3>{fill(title, String(items.length))}</h3>
                <div className="row2">
                  {items.map((x, i) => (
                    <button
                      key={x[0]}
                      type="button"
                      className="src"
                      aria-pressed={kind === "mb" && i === 0}
                      data-value={`${kind}${i}`}
                    >
                      <span className="o">
                        <Svg html={obj} />
                      </span>
                      <b>{x[0]}</b>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div>
            {all.map((m) => (
              <div
                key={m.id}
                className="slip"
                aria-live="polite"
                data-for="mig"
                data-when={m.id}
                hidden={m.id !== "mb0"}
              >
                <span className="sp">
                  <Svg html={art.texts(art.sourceMark, t.stamp)} />
                </span>
                <h3>{m.name}</h3>
                <p className="k">{t.how}</p>
                <p className="v">{m.auth}</p>
                <p className="k">{t.what}</p>
                <p className="v">{what[m.kind]}</p>
                <ol>
                  {t.steps.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ol>
                <p className="sm-t" style={{ marginTop: 14 }}>
                  {note[m.kind]}
                </p>
                <p style={{ marginTop: 18 }}>
                  <More href={docsPath(`${m.doc}/`)[locale]}>{fill(t.guide, "", m.name)}</More>
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
