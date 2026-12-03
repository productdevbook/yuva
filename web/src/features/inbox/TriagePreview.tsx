import { Trans, useLingui } from "@lingui/react/macro"
import { SparklesIcon } from "lucide-react"
import { Link } from "react-router"

import { useShell } from "@/app/shell"
import { ActionBar } from "@/components/common/ActionBar"
import { ContactAvatar, InitialsAvatar } from "@/components/common/Avatar"
import { Kbd } from "@/components/common/Kbd"
import { ListPager } from "@/components/common/ListPager"
import { PreviewBar } from "@/components/common/PreviewBar"
import {
  PropertiesPanel,
  PropertyHead,
  PropertyItem,
  PropertyNote,
  PropertyRow,
} from "@/components/common/PropertiesPanel"
import { TRIAGE_KEYS } from "@/components/common/ShortcutSheet"
import { useContactName, useSourceText, sourceOf } from "@/components/common/Source"
import { formatDuration, formatShort, languageName, useEnumText } from "@/components/common/text"
import { ToneChip, type Tone } from "@/components/common/ToneChip"
import { ProductSquare } from "@/components/shell/ProductCrumb"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Skeleton } from "@/components/ui/skeleton"
import { statusDot } from "@/features/contact/ContactCard"
import { useContactConversations } from "@/features/contact/ContactDetails"
import { useContact } from "@/features/contact/queries"
import { useMessages } from "@/features/conversation/queries"
import { slaView, timeZoneCity, toneOf, waitingSince, type Handled } from "@/features/inbox/triage"
import type { Contact, ConversationListItem, Message } from "@/lib/api"
import { useMinute } from "@/lib/sla"
import { cn } from "@/lib/utils"
import { useChannelMap, useInboxes, useLabels, useMemberMap, useSlaPolicies } from "@/lib/workspace"

export type PersonPick = {
  key: string
  name: string
  note: string
  tint?: string
  suggested: boolean
  run: () => void
}

type SnoozePick = { key: string; label: string; detail: string; run: () => void }

export type Menu = "assign" | "snooze" | "bulk-assign" | null

type TriageModel = {
  id: string
  row?: ConversationListItem
  handled?: Handled
  position: string
  total: number
  onPrevious: () => void
  onNext: () => void
  suggestion?: { name: string; why: string }
  primary: { label: string; title: string; run: () => void }
  showTake: boolean
  onTake: () => void
  onClose: () => void
  onSpam: () => void
  onUndo: () => void
  people: PersonPick[]
  snooze: SnoozePick[]
  menu: Menu
  setMenu: (m: Menu) => void
  details: boolean
  setDetails: (open: boolean) => void
  busy: boolean
}

export function useHandledText() {
  const { t } = useLingui()
  return {
    chip: (h: Handled) => {
      const who = h.who ?? ""
      const when = h.when ?? ""
      return {
        mine: t`Assigned to you`,
        assign: t`Assigned: ${who}`,
        snooze: t`Snoozed: ${when}`,
        close: t({ message: "Closed", context: "triage outcome" }),
        spam: t`Spam`,
      }[h.kind]
    },
    line: (h: Handled) => {
      const who = h.who ?? ""
      const when = h.when ?? ""
      return {
        mine: t`Assigned to you. It is in My conversations; write the reply there.`,
        assign: h.team
          ? t`Assigned: ${who}. The team was notified and hands it on.`
          : t`Assigned: ${who}. They were notified and see it in their list.`,
        snooze: t`Snoozed: ${when}. It comes back here then.`,
        close: t`Closed without a reply.`,
        spam: t`Marked as spam; it moved to Spam and trash.`,
      }[h.kind]
    },
  }
}

function PersonMenu({
  people,
  open,
  onOpenChange,
  trigger,
  title,
  side = "top",
  align = "start",
  testId,
}: {
  people: PersonPick[]
  open: boolean
  onOpenChange: (open: boolean) => void
  trigger: React.ReactNode
  title?: string
  side?: "top" | "bottom"
  align?: "start" | "end"
  testId?: string
}) {
  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger
        render={<Button variant="line" size="bar-tall" />}
        aria-keyshortcuts={TRIAGE_KEYS.assign.toUpperCase()}
        title={title}
        data-testid={testId}
      >
        {trigger}
      </DropdownMenuTrigger>
      <DropdownMenuContent side={side} align={align} className="w-72.5 rounded-panel p-1.25 shadow-menu">
        {people.map((p) => (
          <DropdownMenuItem key={p.key} onClick={p.run} className="h-10 gap-2.5 px-2.5 text-small text-fg2">
            <InitialsAvatar name={p.name} size="menu" tint={p.tint} className={p.tint ? undefined : "bg-info"} />
            <span className="flex min-w-0 grow flex-col leading-tight">
              <span className="truncate">{p.name}</span>
              <span className="truncate text-caption text-faint">{p.note}</span>
            </span>
            {p.suggested && (
              <ToneChip tone="info">
                <Trans>Suggested</Trans>
              </ToneChip>
            )}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function planTone(plan: string): Tone {
  const p = plan.toLowerCase()
  if (/free|trial/.test(p)) return "quiet"
  if (/business|enterprise|team/.test(p)) return "gold"
  return "ok"
}

function attr(c: Contact | undefined, key: string) {
  const v = c?.attributes?.[key]
  return typeof v === "string" || typeof v === "number" ? String(v) : ""
}

function localTime(zone: string, locale: string, now: number) {
  try {
    const time = new Intl.DateTimeFormat(locale, { timeZone: zone, hour: "2-digit", minute: "2-digit" }).format(now)
    return `${time} · ${timeZoneCity(zone)}`
  } catch {
    return ""
  }
}

function Details({ c, open }: { c: ConversationListItem; open: boolean }) {
  const { t, i18n } = useLingui()
  const text = useEnumText()
  const now = useMinute()
  const contact = useContact(c.contact_id).data
  const labels = (useLabels().data ?? []).filter((l) => c.labels.includes(l.id))
  const history = useContactConversations(c.contact_id)
  const others = history.items.filter((o) => o.id !== c.id)
  const contactName = useContactName()
  const channel = useChannelMap().get(c.channel_id ?? "")
  const name = contactName(c, channel, c.contact.name, c.contact.email)
  const email = contact?.emails[0] ?? c.contact.email ?? ""
  const plan = attr(contact, "plan")
  const payment = attr(contact, "payment")
  const zone = contact?.client_info?.timezone || attr(contact, "timezone")
  const local = zone ? localTime(zone, i18n.locale, now) : ""
  const tag = contact?.locale || contact?.client_info?.app_locale || contact?.client_info?.device_locale || ""
  const language = tag ? languageName(tag, i18n.locale) : ""
  return (
    <PropertiesPanel look="ruled" open={open} label={t`Details`}>
      <PropertyHead
        title={<Trans>Customer</Trans>}
        action={
          <Link to={`/contacts/${c.contact_id}`} className="truncate text-foreground hover:underline">
            {name} →
          </Link>
        }
        testId="triage-customer"
      />
      {email && (
        <PropertyRow label={<Trans>E-mail</Trans>}>
          <span className="truncate text-info">{email}</span>
        </PropertyRow>
      )}
      {plan && (
        <PropertyRow label={<Trans>Plan</Trans>}>
          <ToneChip tone={planTone(plan)}>{plan}</ToneChip>
        </PropertyRow>
      )}
      {payment && <PropertyRow label={<Trans>Payment</Trans>} value={payment} />}
      {local && <PropertyRow label={<Trans>Local time</Trans>} value={local} />}
      <PropertyHead
        title={<Trans>Detected</Trans>}
        action={
          <span className="font-normal text-faint">
            <Trans>estimate, may be wrong</Trans>
          </span>
        }
      />
      {labels.length > 0 && (
        <PropertyRow label={<Trans>Topic</Trans>}>
          {labels.slice(0, 2).map((l) => (
            <ToneChip key={l.id} tone="raise">
              {l.name}
            </ToneChip>
          ))}
        </PropertyRow>
      )}
      {language && <PropertyRow label={<Trans>Language</Trans>} value={language} />}
      <PropertyRow label={<Trans>Urgency</Trans>} value={text.priority[c.priority]} />
      <PropertyHead
        title={<Trans>Earlier conversations</Trans>}
        action={!history.isPending && <span className="tabular-nums">{others.length}</span>}
      />
      {history.isPending ? (
        <PropertyNote>
          <Skeleton className="h-3 w-40" />
        </PropertyNote>
      ) : others.length === 0 ? (
        <PropertyNote>
          <Trans>Writing for the first time.</Trans>
        </PropertyNote>
      ) : (
        others.slice(0, 8).map((o) => (
          <PropertyItem
            key={o.id}
            lead={<span aria-hidden className={cn("size-1.75 rounded-full", statusDot(o))} />}
            trail={formatShort(o.last_activity_at, i18n.locale)}
          >
            {o.subject.trim() || t`No subject`}
          </PropertyItem>
        ))
      )}
    </PropertiesPanel>
  )
}

function MessageItem({ m, contactName }: { m: Message; contactName: string }) {
  const { t, i18n } = useLingui()
  const members = useMemberMap()
  const now = useMinute()
  const member = m.author.member_id ? members.get(m.author.member_id) : undefined
  const who =
    m.author.type === "contact"
      ? contactName
      : m.author.type === "member"
        ? ((member?.name || member?.email) ?? t`Deleted member`)
        : (m.author.name ?? t`Bot`)
  const age = (now - Date.parse(m.created_at)) / 1000
  const at = age < 86400 ? formatDuration(Math.max(60, age), i18n.locale) : formatShort(m.created_at, i18n.locale)
  return (
    <article
      className="flex flex-col gap-1.5 border-t border-hairline pt-3 ps-4.5 pe-4 pb-4 first:border-t-0 last:border-b phone:px-4"
      aria-label={`${who}, ${at}`}
      data-testid="triage-message"
    >
      <header className="flex min-h-7 items-center gap-2.25">
        {m.author.type === "contact" ? (
          <ContactAvatar name={who} className="size-6 text-tiny" />
        ) : (
          <InitialsAvatar name={who} size="message" />
        )}
        <span className="text-small font-medium">{who}</span>
        <span className="text-caption text-faint">{at}</span>
      </header>
      <div className="max-w-reading ps-8.25 text-body leading-message whitespace-pre-line text-prose">
        {m.redacted_at ? <span className="italic text-faint">{t`Removed`}</span> : m.body}
      </div>
    </article>
  )
}

function Waiting({ c }: { c: ConversationListItem }) {
  const { t, i18n } = useLingui()
  const now = useMinute()
  const sla = slaView(c, useSlaPolicies().data, now)
  const sec = (now - Date.parse(waitingSince(c))) / 1000
  const waited = formatDuration(sec, i18n.locale)
  const wait = sec < 60 ? t`Just arrived` : t`Waiting for ${waited}`
  const span = sla ? formatDuration(Math.max(60, sla.minutes * 60), i18n.locale) : ""
  const first = c.sla?.targets.some((x) => x.target === "first_reply" && x.due_at === c.sla?.due_at)
  const tail = !sla
    ? ""
    : sla.breached
      ? t`SLA breached ${span} ago`
      : first
        ? t`${span} left for the first reply`
        : t`${span} left in the SLA`
  return (
    <div
      className={cn("text-small", sla ? (sla.breached ? "text-bad" : "text-warn") : "text-muted-foreground")}
      data-testid="triage-waiting"
    >
      {wait}
      {tail && ` · ${tail}`}
    </div>
  )
}

export function TriagePreview({ m, phone }: { m: TriageModel; phone: boolean }) {
  const { t } = useLingui()
  const { openShortcuts } = useShell()
  const handledText = useHandledText()
  const sourceText = useSourceText()
  const contactName = useContactName()
  const channels = useChannelMap()
  const c = m.row ?? m.handled?.row
  const messages = useMessages(m.id)
  const inbox = (useInboxes().data ?? []).find((i) => i.id === c?.inbox_id)
  if (!c) {
    return (
      <div className="flex flex-1 flex-col gap-3 px-6 py-5.5" aria-busy data-testid="triage-loading">
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-2.5 w-1/3" />
        <Skeleton className="mt-2.5 h-22.5 w-full rounded-lg" />
      </div>
    )
  }
  const channel = channels.get(c.channel_id ?? "")
  const name = contactName(c, channel, c.contact.name, c.contact.email)
  const source = sourceOf(c, channel)
  const thread = (messages.data?.pages.flatMap((p) => p.items) ?? [])
    .filter((x) => x.kind === "message" && !x.draft)
    .reverse()
  const h = m.handled
  const suggestedName = m.suggestion?.name ?? ""
  const kbdE = TRIAGE_KEYS.apply.toUpperCase()
  return (
    <section aria-label={t`Preview`} className="flex min-h-0 min-w-0 flex-1 flex-col" data-testid="triage-preview">
      <PreviewBar
        onShortcuts={phone ? undefined : openShortcuts}
        shortcutsTestId="triage-shortcuts"
        pager={
          <ListPager
            variant="compact"
            at={0}
            total={m.total}
            position={m.position}
            place={t({ message: "New conversations", context: "triage page" })}
            onPrevious={m.onPrevious}
            onNext={m.onNext}
            previousLabel={t`Previous conversation (K)`}
            nextLabel={t`Next conversation (J)`}
          />
        }
        details={{ open: m.details, onToggle: () => m.setDetails(!m.details), className: "panes:hidden" }}
      />
      <div className="flex min-h-0 grow">
        <div className="flex min-h-0 min-w-0 flex-auto flex-col overflow-y-auto">
          <div className="flex flex-col gap-2 border-b border-hairline px-5 pt-4 pb-3.5">
            <h2 className="text-heading font-semibold" data-testid="triage-subject">
              {c.subject.trim() || t`No subject`}
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-small text-muted-foreground">
              <ContactAvatar name={name} className="size-5 text-nano" />
              <span className="font-medium text-foreground">{name}</span>
              {inbox && (
                <>
                  <span aria-hidden>·</span>
                  <span className="inline-flex items-center gap-1.25">
                    <ProductSquare color={inbox.branding.color ?? ""} className="size-2 rounded-xs" />
                    {inbox.name}
                  </span>
                </>
              )}
              {source && (
                <>
                  <span aria-hidden>·</span>
                  <span>{sourceText[source]}</span>
                </>
              )}
            </div>
            <Waiting c={c} />
            {m.suggestion && !h && (
              <div
                className="flex items-center gap-1.5 text-small text-muted-foreground"
                data-testid="triage-suggestion"
              >
                <SparklesIcon aria-hidden className="size-3.25 shrink-0 text-info" />
                <span>
                  <span className="font-medium text-fg2">{t`Suggested: ${suggestedName}`}</span> · {m.suggestion.why}
                </span>
              </div>
            )}
          </div>
          <div aria-label={t`Messages`} className="flex flex-col">
            {messages.isPending ? (
              <div className="flex flex-col gap-2 px-5 py-4">
                <Skeleton className="h-2.5 w-2/3" />
                <Skeleton className="h-2.5 w-1/2" />
              </div>
            ) : (
              thread.map((x) => <MessageItem key={x.id} m={x} contactName={name} />)
            )}
          </div>
          <div className="grow" />
          {h ? (
            <ActionBar tone={toneOf(h.kind)} role="status" testId="triage-handled">
              <span className="min-w-0 flex-1 basis-50 text-small whitespace-normal">{handledText.line(h)}</span>
              <Button variant="line" size="bar-tall" onClick={m.onUndo} aria-keyshortcuts="Z" data-testid="triage-undo">
                <Trans>Undo</Trans>
                <Kbd look="key">Z</Kbd>
              </Button>
              <Button
                variant="ink"
                size="action"
                onClick={m.onNext}
                aria-keyshortcuts="J Enter"
                data-testid="triage-next"
              >
                <Trans>Next</Trans>
                <Kbd look="on-ink">J</Kbd>
              </Button>
            </ActionBar>
          ) : (
            m.row && (
              <ActionBar label={t`Distribute`} testId="triage-actions">
                <Button
                  variant="ink"
                  size="action"
                  onClick={m.primary.run}
                  disabled={m.busy}
                  aria-keyshortcuts={kbdE}
                  title={m.primary.title}
                  data-testid="triage-primary"
                >
                  {m.primary.label}
                  <Kbd look="on-ink">{kbdE}</Kbd>
                </Button>
                {m.showTake && (
                  <Button
                    variant="line"
                    size="bar-tall"
                    onClick={m.onTake}
                    disabled={m.busy}
                    aria-keyshortcuts={TRIAGE_KEYS.take.toUpperCase()}
                    title={t`Take it (M): it moves to My conversations, where you write the reply`}
                    data-testid="triage-take"
                  >
                    <Trans>Take it</Trans>
                  </Button>
                )}
                <PersonMenu
                  people={m.people}
                  open={m.menu === "assign"}
                  onOpenChange={(o) => m.setMenu(o ? "assign" : null)}
                  trigger={<Trans>Assign…</Trans>}
                  title={t`Assign (A): they are notified`}
                  testId="triage-assign"
                />
                <DropdownMenu open={m.menu === "snooze"} onOpenChange={(o) => m.setMenu(o ? "snooze" : null)}>
                  <DropdownMenuTrigger
                    render={<Button variant="line" size="bar-tall" />}
                    aria-keyshortcuts={TRIAGE_KEYS.snooze.toUpperCase()}
                    title={t`Snooze (H)`}
                    data-testid="triage-snooze"
                  >
                    <Trans>Snooze…</Trans>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent side="top" align="start" className="w-55 rounded-panel p-1.25 shadow-menu">
                    {m.snooze.map((o) => (
                      <DropdownMenuItem key={o.key} onClick={o.run} className="h-10 px-2.5 text-small text-fg2">
                        <span className="flex min-w-0 grow flex-col leading-tight">
                          <span className="truncate">{o.label}</span>
                          {o.detail && <span className="truncate text-caption text-faint">{o.detail}</span>}
                        </span>
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
                <Button
                  variant="plain"
                  size="bar-tall"
                  onClick={m.onClose}
                  disabled={m.busy}
                  aria-keyshortcuts={TRIAGE_KEYS.close.toUpperCase()}
                  title={t`Close without a reply (C): thanks, auto-replies, bounced mail`}
                  data-testid="triage-close"
                >
                  <Trans>Close</Trans>
                </Button>
                <Button
                  variant="plain-bad"
                  size="bar-tall"
                  onClick={m.onSpam}
                  disabled={m.busy}
                  aria-keyshortcuts="Shift+1"
                  title={t`Spam (!)`}
                  data-testid="triage-spam"
                >
                  <Trans>Spam</Trans>
                </Button>
              </ActionBar>
            )
          )}
        </div>
        <Details c={c} open={m.details} />
      </div>
    </section>
  )
}
