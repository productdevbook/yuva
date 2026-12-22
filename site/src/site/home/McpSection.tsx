import { ai, type Locale } from "#app/lib/routes"
import * as art from "#app/site/art"
import { apiKeyHeader, clients } from "#app/site/clients"
import CodeBox from "#app/site/CodeBox"
import { site } from "#app/site/config"
import { fill, slot, type Ctx } from "#app/site/ctx"
import More from "#app/site/More"
import Svg from "#app/site/Svg"
import Tabs from "#app/site/Tabs"

const tools: [keyof Ctx["c"]["mcp"]["groups"], string[]][] = [
  [
    "conversations",
    [
      "search_conversations",
      "get_conversation",
      "draft_reply",
      "add_note",
      "assign",
      "snooze",
      "set_conversation_fields",
    ],
  ],
  [
    "news",
    ["create_design", "create_broadcast_draft", "send_test_broadcast", "get_broadcast_report", "create_list_import"],
  ],
  ["analytics", ["analytics_support_report", "analytics_query", "funnel_report", "analytics_realtime"]],
  [
    "pages",
    ["create_incident", "post_incident_update", "draft_help_article", "help_search_gaps", "link_feedback_to_idea"],
  ],
  ["migration", ["detect_mail_source", "create_migration", "preview_migration", "start_migration"]],
  ["setup", ["get_setup_state", "get_install_snippet", "create_chat_channel", "create_app_channel"]],
]

export function clientNotes(ctx: Ctx) {
  const n = ctx.c.mcp.notes
  return { ...n, cc: fill(n.cc, apiKeyHeader) }
}

export default function McpSection({ ctx, locale }: { ctx: Ctx; locale: Locale }) {
  const { c, s } = ctx
  const t = c.mcp
  const notes = clientNotes(ctx)
  const at = (i: number) => (i < 0 ? "done" : i === 0 ? "cur" : "todo")
  return (
    <section className="sec dark" id="mcp">
      <div className="wrap">
        <div className="ai">
          <div>
            <p className="kick">{t.kick}</p>
            <h2 className="h2">{t.title}</h2>
            <p className="lead" style={{ marginTop: 22 }}>
              {t.lead}
            </p>
            <Tabs
              name="client"
              label={t.assistant}
              value="cc"
              style={{ marginTop: 32 }}
              items={clients.map((x) => [x.id, x.name])}
            />
            <CodeBox name="client" items={[...clients]} value="cc" copyLabel={s.copy} copiedLabel={s.copied} />
            {clients.map((x) => (
              <p key={x.id} className="note2" data-for="client" data-when={x.id} hidden={x.id !== "cc"}>
                {notes[x.id]}
              </p>
            ))}
            <p style={{ marginTop: 28 }}>
              <More href={ai[locale]}>{t.page}</More>
            </p>
          </div>
          <div className="xch" aria-live="polite" data-steps="" data-st="0">
            <div className={`msg you ${at(0)}`} data-step="0">
              <p className="who">{t.to}</p>
              <p>{t.ask}</p>
            </div>
            <div className={`msg bot ${at(1)}`} data-step="1">
              <p className="who">Claude</p>
              <span className="call mono">{t.search}</span>
              <p>{t.found}</p>
              <span className="call mono">get_conversation</span>
            </div>
            <div className={`msg bot ${at(2)}`} data-step="2">
              <p className="who">Claude</p>
              <span className="call mono">draft_reply</span>
              <p>{t.saved}</p>
            </div>
            <div className={`sheet draft ${at(2)}`} data-step="2">
              <p className="who" style={{ color: "#9aa6b6" }}>
                <b style={{ color: "#dfe5ec" }}>{t.draftHead}</b> · {t.forCem}
              </p>
              <p>{t.draft}</p>
              <div className="acts2">
                <button type="button" className="btn sm white" data-send="">
                  {t.sendAs}
                </button>
                <span className="btn sm ghost" aria-disabled="true">
                  {t.edit}
                </span>
              </div>
            </div>
            <div className={`sheet reply ${at(3)}`} data-step="3">
              <span className="pm">
                <Svg html={art.texts(art.sentMark, [c.email.papers.mail.stamp, c.email.sentStamp, "13:41"])} />
              </span>
              <p className="who" style={{ color: "#8a4a2a" }}>
                <b style={{ color: "#5c2208" }}>Elif Kaya</b> · {t.edited}
              </p>
              <p>{t.reply}</p>
            </div>
            <p className="ctl">
              <button type="button" className="btn sm white" data-next="" data-labels={JSON.stringify(t.steps)}>
                {t.steps[0]}
              </button>
              <span>{slot(t.step, <span data-n="">1</span>)}</span>
            </p>
          </div>
        </div>
        <div className="tools">
          {tools.map(([g, names]) => (
            <div key={g}>
              <h3>{t.groups[g]}</h3>
              <p>
                {names.map((x) => (
                  <span key={x}>
                    <code>{x}</code>{" "}
                  </span>
                ))}
                {g === "setup" && <> {slot(t.initPrompt, <code>init</code>)}</>}
              </p>
            </div>
          ))}
        </div>
        <div className="guard">
          <p>{t.guard[0]}</p>
          <p>{slot(t.guard[1]!, <span className="mono">customer_content</span>)}</p>
          <p>{fill(t.guard[2]!, ctx.num(site.limits.mcpPerMinute))}</p>
        </div>
      </div>
    </section>
  )
}
