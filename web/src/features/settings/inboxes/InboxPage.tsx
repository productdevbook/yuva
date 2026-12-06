import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useMemo, useState } from "react"
import { createContext, useContext } from "react"
import { Link, useNavigate, useParams } from "react-router"

import { ErrorLine, Notice, toast } from "@/components/common"
import { AssignmentFields, capValid } from "@/components/common/AssignmentFields"
import { ChipGroup } from "@/components/common/ChipGroup"
import { SignatureEditor } from "@/components/common/SignatureEditor"
import { SaveBar } from "@/components/common/SaveBar"
import { formatRelative, useEnumText, useErrorText, WEEKDAYS } from "@/components/common/text"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { Toggle } from "@/components/ui/toggle"
import {
  categoriesInvalid,
  cleanCategories,
  FeedbackCategoriesBlock,
} from "@/features/settings/inboxes/FeedbackCategories"
import { ColorPicker } from "@/features/settings/inboxes/colors"
import { DeleteProduct, IdentitySecretRow } from "@/features/settings/inboxes/InboxSecurity"
import { DelegatesTab, LockedMailbox } from "@/features/settings/inboxes/Mailbox"
import { ProductChoice } from "@/features/settings/inboxes/ProductChoice"
import { useInbox, useSaveInbox } from "@/features/settings/inboxes/queries"
import { SettingsGroup, SettingsRow } from "@/components/common/SettingsGroup"
import { StatusTag } from "@/components/common/FormParts"
import type { PrimaryAction } from "@/components/shell/PageHeader"
import { ProductChannels } from "@/features/settings/inboxes/ProductChannels"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { useTab } from "@/features/settings/useTab"
import {
  api,
  unwrap,
  type AssignmentMode,
  type BusinessHours,
  type Inbox,
  type InboxFeedbackCategory,
  type InboxPurpose,
  type InboxSender,
  type InboxUpdate,
  type Weekday,
} from "@/lib/api"
import { keys } from "@/lib/keys"
import { managesInbox, readsMailbox } from "@/lib/mailbox"
import { productOf, useProducts } from "@/lib/products"
import { useSession } from "@/lib/session"
import { timeZones } from "@/lib/utils"
import { useInboxMembers, useMembers, useTeams } from "@/lib/workspace"
import { InboxMark } from "@/components/common"

const InboxContext = createContext<{ inbox: Inbox } | null>(null)

export function useInboxOutlet() {
  const v = useContext(InboxContext)
  if (!v) throw new Error("useInboxOutlet outside an inbox page")
  return v
}

export const LANGS = ["en", "tr", "de", "fr", "es", "it", "nl", "pt", "ar", "ja"]
const PROMISES = [15, 60, 240, 1440]
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/

function senderComplete(s: InboxSender) {
  return !!(s.legal_name && s.postal_address && s.contact)
}

type SenderKey = keyof InboxSender
type Draft = {
  name: string
  purpose: InboxPurpose
  product: string | null
  locale: string
  color: string
  greeting: string
  mode: Inbox["mode"]
  promise: number | null
  rating: boolean
  hoursOn: boolean
  days: Weekday[]
  start: string
  end: string
  zone: string
  slug: string
  sender: Record<SenderKey, string>
  categories: InboxFeedbackCategory[]
  assignMode: AssignmentMode
  assignCap: string
  signature: string
}

function uniform(h: BusinessHours) {
  const first = h.intervals[0]
  const days = new Set(h.intervals.map((i) => i.day))
  const same =
    h.intervals.every((i) => i.start === first?.start && i.end === first?.end) && days.size === h.intervals.length
  return { same, days, start: first?.start ?? "09:00", end: first?.end ?? "18:00" }
}

function draftOf(inbox: Inbox): Draft {
  const h = inbox.business_hours
  const u = uniform(h)
  const sender = inbox.sender ?? {}
  return {
    name: inbox.name,
    purpose: inbox.purpose,
    product: inbox.product_inbox_id,
    locale: inbox.default_locale,
    color: inbox.branding.color ?? "#d4431c",
    greeting: inbox.branding.greeting ?? "",
    mode: inbox.mode,
    promise: inbox.expected_reply_minutes ?? null,
    rating: inbox.ask_for_rating,
    hoursOn: h.enabled,
    days: WEEKDAYS.filter((d) =>
      h.intervals.length ? u.days.has(d) : ["mon", "tue", "wed", "thu", "fri"].includes(d)
    ),
    start: u.start,
    end: u.end === "24:00" ? "23:59" : u.end,
    zone: inbox.timezone,
    slug: inbox.slug,
    sender: {
      legal_name: sender.legal_name ?? "",
      postal_address: sender.postal_address ?? "",
      registration: sender.registration ?? "",
      contact: sender.contact ?? "",
    },
    categories: inbox.feedback_categories,
    assignMode: inbox.assignment_mode,
    assignCap: inbox.assignment_cap ? String(inbox.assignment_cap) : "",
    signature: inbox.signature,
  }
}

function problems(d: Draft) {
  return {
    name: !d.name.trim(),
    slug: !SLUG.test(d.slug),
    zone: !timeZones().includes(d.zone),
    categories: categoriesInvalid(d.categories, d.locale),
    cap: !capValid(d.assignCap),
  }
}

function changes(inbox: Inbox, d: Draft): InboxUpdate {
  const base = draftOf(inbox)
  const body: InboxUpdate = {}
  if (d.name.trim() !== base.name) body.name = d.name.trim()
  if (d.purpose !== base.purpose) body.purpose = d.purpose
  if (d.purpose === "mail" && d.product !== base.product) body.product_inbox_id = d.product
  if (d.locale !== base.locale) body.default_locale = d.locale
  if (d.mode !== base.mode) body.mode = d.mode
  if (d.promise !== base.promise) body.expected_reply_minutes = d.promise
  if (d.rating !== base.rating) body.ask_for_rating = d.rating
  if (d.color !== base.color || d.greeting !== base.greeting)
    body.branding = { ...inbox.branding, color: d.color, greeting: d.greeting || undefined }
  if (d.hoursOn !== base.hoursOn || d.start !== base.start || d.end !== base.end || d.days.join() !== base.days.join())
    body.business_hours = {
      enabled: d.hoursOn,
      intervals: WEEKDAYS.filter((x) => d.days.includes(x)).map((day) => ({ day, start: d.start, end: d.end })),
    }
  if (d.zone !== base.zone) body.timezone = d.zone
  if (d.slug !== base.slug) body.slug = d.slug
  const sender: Partial<Record<SenderKey, string | null>> = {}
  for (const k of Object.keys(d.sender) as SenderKey[])
    if (d.sender[k].trim() !== base.sender[k]) sender[k] = d.sender[k].trim() || null
  if (Object.keys(sender).length) body.sender = sender
  if (d.purpose === "mail" && base.purpose !== "mail" && base.assignMode !== "off") body.assignment_mode = "off"
  else if (d.assignMode !== base.assignMode && d.purpose !== "mail") body.assignment_mode = d.assignMode
  if (d.assignCap !== base.assignCap && capValid(d.assignCap))
    body.assignment_cap = d.assignCap === "" ? null : Number(d.assignCap)
  if (d.signature !== base.signature) body.signature = d.signature
  const categories = cleanCategories(d.categories)
  if (JSON.stringify(categories) !== JSON.stringify(cleanCategories(base.categories)))
    body.feedback_categories = categories
  return body
}

type Form = { d: Draft; set: (p: Partial<Draft>) => void; inbox: Inbox; locked: boolean }

function languageName(tag: string, locale: string) {
  try {
    return new Intl.DisplayNames([locale], { type: "language" }).of(tag) ?? tag
  } catch {
    return tag
  }
}

function usePromiseText() {
  const { t } = useLingui()
  return (m: number) =>
    m === 15
      ? t`Within minutes`
      : m === 60
        ? t`Within an hour`
        : m === 240
          ? t`Within 4 hours`
          : m === 1440
            ? t`Within a day`
            : t`Within ${m} minutes`
}

function ChatPreview({ d, inbox }: { d: Draft; inbox: Inbox }) {
  const { t } = useLingui()
  const promiseText = usePromiseText()
  const status = d.mode === "live" ? t`Online now` : d.promise ? promiseText(d.promise) : t`Replies when available`
  return (
    <div
      className="flex flex-col overflow-hidden rounded-panel border border-hairline"
      aria-hidden
      data-testid="chat-preview"
    >
      <div className="flex items-center gap-2.5 px-4 py-3 text-white" style={{ backgroundColor: d.color }}>
        <InboxMark name={d.name || inbox.name} color="var(--on-brand-wash)" className="size-8 rounded-full text-body" />
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="truncate font-semibold">{d.name || inbox.name}</span>
          <span className="truncate text-caption opacity-90">{status}</span>
        </span>
      </div>
      <div className="flex min-h-36 flex-col gap-2 bg-raise p-4">
        <span className="max-w-17/20 rounded-2xl rounded-es-sm border bg-card px-3.5 py-2">
          {d.greeting || t`Hi! Ask us anything.`}
        </span>
      </div>
      <div className="border-t px-4 py-3 text-muted-foreground">
        <Trans>Write a message…</Trans>
      </div>
    </div>
  )
}

function ChatTab({ d, set, inbox, locked }: Form) {
  const { t, i18n } = useLingui()
  const promiseText = usePromiseText()
  const langs = LANGS.includes(d.locale) ? LANGS : [d.locale, ...LANGS]
  const promises =
    d.promise && !PROMISES.includes(d.promise) ? [...PROMISES, d.promise].sort((a, b) => a - b) : PROMISES
  const bad = problems(d)
  const mail = d.purpose === "mail"
  const { canManage } = useSession()
  return (
    <>
      {!inbox.mailbox && <PurposeBlock d={d} set={set} locked={locked} />}
      <SettingsGroup flush title={mail ? <Trans>Name and look</Trans> : <Trans>What the customer sees</Trans>}>
        <SettingsRow fill title={<Trans>Name</Trans>} htmlFor="inbox-name">
          <Input
            id="inbox-name"
            value={d.name}
            maxLength={200}
            disabled={locked}
            aria-invalid={bad.name || undefined}
            onChange={(e) => set({ name: e.target.value })}
            className="max-w-80"
          />
        </SettingsRow>
        {mail && (
          <SettingsRow
            fill
            title={<Trans>Product</Trans>}
            htmlFor="inbox-product"
            description={<Trans>Shown together with this product’s support conversations</Trans>}
          >
            <ProductChoice
              id="inbox-product"
              name={d.name}
              value={d.product}
              disabled={!canManage}
              onChange={(product) => set({ product })}
            />
          </SettingsRow>
        )}
        <SettingsRow fill title={<Trans>Language</Trans>}>
          <ChipGroup
            label={t`Language`}
            value={d.locale}
            disabled={locked}
            onChange={(locale) => set({ locale })}
            options={langs.map((l) => [l, languageName(l, i18n.locale)] as const)}
          />
        </SettingsRow>
        <SettingsRow fill title={<Trans>Colour</Trans>}>
          <ColorPicker value={d.color} disabled={locked} onChange={(color) => set({ color })} />
        </SettingsRow>
        {!mail && (
          <SettingsRow fill title={<Trans>Greeting</Trans>} htmlFor="inbox-greeting">
            <Textarea
              id="inbox-greeting"
              rows={3}
              maxLength={500}
              value={d.greeting}
              disabled={locked}
              placeholder={t`Hi! Ask us anything.`}
              onChange={(e) => set({ greeting: e.target.value })}
            />
          </SettingsRow>
        )}
      </SettingsGroup>
      {!mail && (
        <SettingsGroup flush title={<Trans>Replies and ratings</Trans>}>
          <SettingsRow
            fill
            title={<Trans>Online status</Trans>}
            description={
              d.mode === "live" ? (
                <Trans>The chat shows who is available and typing</Trans>
              ) : (
                <Trans>The chat shows when you usually reply</Trans>
              )
            }
          >
            <ChipGroup<Inbox["mode"]>
              label={t`Online status`}
              value={d.mode}
              disabled={locked}
              onChange={(mode) => set({ mode })}
              options={[
                ["live", t`Show who is online`],
                ["async", t`Show the reply time`],
              ]}
            />
          </SettingsRow>
          <SettingsRow fill title={<Trans>Reply time</Trans>}>
            <ChipGroup
              label={t`Reply time`}
              value={d.promise ? String(d.promise) : "none"}
              disabled={locked}
              onChange={(v) => set({ promise: v === "none" ? null : Number(v) })}
              options={[["none", t`Not shown`] as const, ...promises.map((m) => [String(m), promiseText(m)] as const)]}
            />
          </SettingsRow>
          <SettingsRow
            title={<Trans>Ask for a rating after closing</Trans>}
            description={
              <Trans>
                The customer taps thumbs up or down when a conversation is closed. E-mail contacts get a short e-mail
                with two links; chat and app contacts are asked in the widget or app.
              </Trans>
            }
          >
            <Switch
              checked={d.rating}
              disabled={locked}
              onCheckedChange={(rating) => set({ rating })}
              aria-label={t`Ask for a rating after closing`}
              data-testid="ask-for-rating"
            />
          </SettingsRow>
        </SettingsGroup>
      )}
      {!mail && (
        <FeedbackCategoriesBlock
          list={d.categories}
          saved={inbox.feedback_categories}
          locale={d.locale}
          langs={LANGS}
          locked={locked}
          onChange={(categories) => set({ categories })}
        />
      )}
    </>
  )
}

function PurposeBlock({ d, set, locked }: Pick<Form, "d" | "set" | "locked">) {
  const { t } = useLingui()
  return (
    <SettingsGroup
      flush
      title={<Trans>Purpose</Trans>}
      description={
        d.purpose === "mail" ? (
          <Trans>Team mail: a shared mailbox, kept out of support views, stats and SLA.</Trans>
        ) : (
          <Trans>Support: conversations with customers, with chat, ratings, assignment and SLA.</Trans>
        )
      }
      testId="inbox-purpose"
    >
      <SettingsRow
        fill
        title={<Trans>This inbox is for</Trans>}
        description={
          locked ? (
            <Trans>Only owners and admins can change it.</Trans>
          ) : (
            <Trans>Team mail takes e-mail channels only. Automatic assignment is turned off.</Trans>
          )
        }
      >
        <ChipGroup<InboxPurpose>
          label={t`Purpose`}
          value={d.purpose}
          disabled={locked}
          onChange={(purpose) => set({ purpose })}
          options={[
            ["support", t`Support`],
            ["mail", t`Team mail`],
          ]}
        />
      </SettingsRow>
    </SettingsGroup>
  )
}

function WhoCanReply({ inbox }: { inbox: Inbox }) {
  const { t, i18n } = useLingui()
  const text = useEnumText()
  const errorText = useErrorText()
  const qc = useQueryClient()
  const { workspaceId: ws, canManage } = useSession()
  const members = useMembers().data ?? []
  const access = new Map((useInboxMembers(inbox.id).data ?? []).map((m) => [m.id, m]))
  const teams = new Map((useTeams().data ?? []).map((team) => [team.id, team.name]))
  const toggle = useMutation({
    mutationFn: ({ memberId, on }: { memberId: string; on: boolean }) => {
      const params = { params: { path: { inboxId: inbox.id, memberId } } }
      return on
        ? unwrap(api.PUT("/v1/inboxes/{inboxId}/members/{memberId}", params))
        : unwrap(api.DELETE("/v1/inboxes/{inboxId}/members/{memberId}", params))
    },
    onSuccess: () => {
      toast(t`Saved`)
      void qc.invalidateQueries({ queryKey: keys.inboxMembers(ws, inbox.id) })
    },
    onError: (e) => toast(errorText(e)),
  })
  return (
    <SettingsGroup
      title={<Trans>Who can reply</Trans>}
      description={<Trans>Owners and admins see every product; agents see the products they are given.</Trans>}
      flush
    >
      <ul className="m-0 list-none divide-y divide-hairline p-0">
        {members.map((m) => {
          const name = m.name || m.email
          const always = m.role !== "agent"
          const entry = access.get(m.id)
          const through = new Intl.ListFormat(i18n.locale, { type: "conjunction" }).format(
            (entry?.team_ids ?? []).map((id) => teams.get(id)).filter((x): x is string => !!x)
          )
          return (
            <li key={m.id} className="flex min-h-13 items-center gap-3 py-2.5">
              <span className="flex min-w-0 flex-1 flex-col leading-snug">
                <span className="truncate">{name}</span>
                <span className="text-caption text-faint">{text.role[m.role]}</span>
                {!always && through && (
                  <span className="truncate text-caption text-faint" data-testid="access-teams">
                    <Trans>Through {through}</Trans>
                  </span>
                )}
              </span>
              {always ? (
                <span className="text-caption text-faint">
                  <Trans>Always</Trans>
                </span>
              ) : (
                <Switch
                  checked={entry?.via === "direct"}
                  disabled={!canManage || toggle.isPending}
                  onCheckedChange={(on) => toggle.mutate({ memberId: m.id, on })}
                  aria-label={t`${name} can reply`}
                />
              )}
            </li>
          )
        })}
      </ul>
    </SettingsGroup>
  )
}

function HoursTab({ d, set, locked }: Form) {
  const { t } = useLingui()
  const text = useEnumText()
  const zones = useMemo(() => timeZones(), [])
  const bad = problems(d)
  return (
    <SettingsGroup flush title={<Trans>Business hours</Trans>}>
      <SettingsRow
        title={<Trans>Appear online only in business hours</Trans>}
        description={<Trans>Outside them the product counts as closed.</Trans>}
      >
        <Switch
          checked={d.hoursOn}
          disabled={locked}
          onCheckedChange={(hoursOn) => set({ hoursOn })}
          aria-label={t`Appear online only in business hours`}
        />
      </SettingsRow>
      {d.hoursOn ? (
        <>
          <SettingsRow fill title={<Trans>Days</Trans>}>
            <span className="flex flex-wrap gap-1" role="group" aria-label={t`Days`}>
              {WEEKDAYS.map((x) => {
                const on = d.days.includes(x)
                return (
                  <Toggle
                    key={x}
                    pressed={on}
                    disabled={locked}
                    aria-label={text.weekday[x]}
                    title={text.weekday[x]}
                    onPressedChange={() => set({ days: on ? d.days.filter((y) => y !== x) : [...d.days, x] })}
                    className="size-8 min-w-8 rounded-full border border-border px-0 hover:border-faint hover:bg-transparent aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                  >
                    {text.weekday[x].slice(0, 2)}
                  </Toggle>
                )
              })}
            </span>
            {d.days.length === 0 && (
              <p className="text-caption text-warn">
                <Trans>No days picked: the product counts as closed all week.</Trans>
              </p>
            )}
          </SettingsRow>
          <SettingsRow fill title={<Trans>Opens</Trans>} htmlFor="inbox-open">
            <Input
              id="inbox-open"
              type="time"
              value={d.start}
              disabled={locked}
              onChange={(e) => set({ start: e.target.value })}
              className="w-auto max-w-40"
            />
          </SettingsRow>
          <SettingsRow fill title={<Trans>Closes</Trans>} htmlFor="inbox-close">
            <Input
              id="inbox-close"
              type="time"
              value={d.end}
              disabled={locked}
              onChange={(e) => set({ end: e.target.value })}
              className="w-auto max-w-40"
            />
          </SettingsRow>
        </>
      ) : (
        <p className="m-0 py-3 text-caption text-muted-foreground">
          <Trans>The product always counts as open.</Trans>
        </p>
      )}
      <SettingsRow fill title={<Trans>Time zone</Trans>} htmlFor="inbox-zone">
        <Input
          id="inbox-zone"
          list="inbox-zones"
          value={d.zone}
          disabled={locked}
          aria-invalid={bad.zone || undefined}
          onChange={(e) => set({ zone: e.target.value })}
          className="max-w-80"
        />
        <datalist id="inbox-zones">
          {zones.map((z) => (
            <option key={z} value={z} />
          ))}
        </datalist>
      </SettingsRow>
    </SettingsGroup>
  )
}

function MembersTab({ d, set, locked, inbox }: Form) {
  return (
    <>
      <WhoCanReply inbox={inbox} />
      {d.purpose !== "mail" && (
        <SettingsGroup title={<Trans>Automatic assignment</Trans>}>
          <AssignmentFields
            scope="inbox"
            mode={d.assignMode}
            cap={d.assignCap}
            disabled={locked}
            onMode={(assignMode) => set({ assignMode })}
            onCap={(assignCap) => set({ assignCap })}
          />
        </SettingsGroup>
      )}
    </>
  )
}

function SesTenant({ inbox }: { inbox: Inbox }) {
  const { t, i18n } = useLingui()
  const name = inbox.name
  const { canManage } = useSession()
  const ses = inbox.ses_tenant
  if (!ses)
    return (
      <SettingsGroup
        title={<Trans>Amazon SES tenant</Trans>}
        description={<Trans>Sending reputation of this product, kept apart from the others</Trans>}
      >
        <div className="flex flex-wrap items-center gap-3">
          <p className="m-0 min-w-0 flex-1 text-small text-muted-foreground">
            <Trans>
              {name} sends through its own SMTP account, so there is no Amazon SES tenant. Checks for SPF, DKIM and
              DMARC are on its e-mail channel.
            </Trans>
          </p>
          <Button variant="line" size="bar" render={<Link to={`/settings/inboxes/${inbox.id}`} />}>
            <Trans>Open channels</Trans>
          </Button>
        </div>
      </SettingsGroup>
    )
  const paused = ses.sending_status === "disabled"
  const status = {
    enabled: t({ message: "Sending", context: "SES tenant status" }),
    reinstated: t`Reinstated`,
    disabled: t`Paused`,
  }[ses.sending_status]
  const impact = { none: t`None`, low: t`Low`, high: t`High` }[ses.reputation_impact]
  return (
    <div className="flex flex-col gap-4">
      {paused && canManage && (
        <Notice tone="danger" data-testid="ses-paused">
          <p>
            <Trans>
              Amazon SES paused this inbox’s sending. Its replies and broadcasts through the server’s SES account are
              refused until the operator reinstates it. Other inboxes keep sending.
            </Trans>
          </p>
          {ses.paused_by === "aws" && (
            <p>
              <Trans>Amazon SES itself paused it; the operator has to open a case with AWS.</Trans>
            </p>
          )}
        </Notice>
      )}
      <SettingsGroup
        flush
        title={<Trans>Amazon SES tenant</Trans>}
        description={<Trans>Sending reputation of this product, kept apart from the others</Trans>}
      >
        <SettingsRow
          fill
          title={<Trans>Sending</Trans>}
          description={
            ses.state === "pending" ? (
              <Trans>Setting up the tenant…</Trans>
            ) : ses.state === "missing" ? (
              <Trans>
                The tenant is gone from Amazon SES. Broadcasts are blocked until the server sets it up again.
              </Trans>
            ) : ses.state === "error" ? (
              <Trans>Amazon SES refused to set up the tenant.</Trans>
            ) : undefined
          }
        >
          <StatusTag tone={paused ? "danger" : ses.sending_status === "reinstated" ? "warning" : "success"}>
            {status}
          </StatusTag>
        </SettingsRow>
        <SettingsRow fill title={<Trans>Reputation impact</Trans>} description={ses.cause || undefined}>
          <StatusTag
            tone={ses.reputation_impact === "high" ? "danger" : ses.reputation_impact === "low" ? "warning" : "muted"}
          >
            {impact}
          </StatusTag>
        </SettingsRow>
        {ses.checked_at && (
          <SettingsRow fill title={<Trans>Last checked</Trans>}>
            <span className="text-faint">{formatRelative(ses.checked_at, i18n.locale)}</span>
          </SettingsRow>
        )}
      </SettingsGroup>
    </div>
  )
}

function MailTab({ d, set, inbox, locked }: Form) {
  const { t } = useLingui()
  const complete = senderComplete({
    legal_name: d.sender.legal_name.trim(),
    postal_address: d.sender.postal_address.trim(),
    contact: d.sender.contact.trim(),
  })
  const field = (k: SenderKey) => ({
    value: d.sender[k],
    disabled: locked,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      set({ sender: { ...d.sender, [k]: e.target.value } }),
  })
  const footer = Object.values(d.sender)
    .map((v) => v.trim())
    .filter(Boolean)
  return (
    <>
      <SettingsGroup
        flush
        title={<Trans>Sender identity</Trans>}
        description={
          <Trans>
            The law asks every marketing mail to say who sends it and how to reach them (CAN-SPAM, CASL, Türkiye's
            Regulation on Commercial Communication). Yuva puts this in the footer of every broadcast from this inbox, so
            fill it in before the first one.
          </Trans>
        }
        action={
          complete ? (
            <StatusTag tone="success">
              <Trans>Complete</Trans>
            </StatusTag>
          ) : (
            <StatusTag tone="warning" data-testid="sender-missing">
              <Trans>Needed for broadcasts</Trans>
            </StatusTag>
          )
        }
      >
        <SettingsRow
          fill
          title={<Trans>Legal name</Trans>}
          htmlFor="sender-name"
          description={<Trans>Your company or your own name</Trans>}
        >
          <Input
            id="sender-name"
            maxLength={200}
            placeholder={t`Example Ltd.`}
            className="max-w-96"
            {...field("legal_name")}
          />
        </SettingsRow>
        <SettingsRow
          fill
          title={<Trans>Postal address</Trans>}
          htmlFor="sender-address"
          description={<Trans>A real address where you receive post</Trans>}
        >
          <Textarea id="sender-address" rows={2} maxLength={500} {...field("postal_address")} />
        </SettingsRow>
        <SettingsRow
          fill
          title={<Trans>Registration</Trans>}
          htmlFor="sender-registration"
          description={<Trans>Such as a MERSİS number, trade register or VAT id, if you have one</Trans>}
        >
          <Input id="sender-registration" maxLength={200} className="max-w-96" {...field("registration")} />
        </SettingsRow>
        <SettingsRow
          fill
          title={<Trans>Contact</Trans>}
          htmlFor="sender-contact"
          description={<Trans>An e-mail address, phone number or web address</Trans>}
        >
          <Input
            id="sender-contact"
            maxLength={320}
            placeholder="hello@example.com"
            className="max-w-96"
            {...field("contact")}
          />
        </SettingsRow>
        {footer.length > 0 && (
          <div className="py-3" data-testid="sender-footer-preview">
            <p className="mb-1.5 text-caption text-faint">
              <Trans>In the footer</Trans>
            </p>
            <p className="text-center text-caption whitespace-pre-line text-muted-foreground">{footer.join("\n")}</p>
          </div>
        )}
      </SettingsGroup>
      <SettingsGroup
        flush
        title={<Trans>Signature</Trans>}
        description={
          <Trans>
            Replies by e-mail from this inbox end with it, unless the member has their own. Chat replies and notes carry
            none.
          </Trans>
        }
      >
        <SettingsRow fill title={<Trans>Default signature</Trans>} htmlFor="inbox-signature">
          <SignatureEditor
            id="inbox-signature"
            value={d.signature}
            disabled={locked}
            placeholder={t`Best regards,`}
            onChange={(signature) => set({ signature })}
          />
        </SettingsRow>
      </SettingsGroup>
      <SesTenant inbox={inbox} />
    </>
  )
}

function DeveloperTab({ d, set, inbox }: Form) {
  const bad = problems(d)
  return (
    <>
      <SettingsGroup flush title={<Trans>For developers</Trans>}>
        <SettingsRow
          fill
          title={<Trans>Slug</Trans>}
          htmlFor="inbox-slug"
          description={<Trans>Used in addresses and the widget</Trans>}
        >
          <Input
            id="inbox-slug"
            value={d.slug}
            maxLength={64}
            aria-invalid={bad.slug || undefined}
            onChange={(e) => set({ slug: e.target.value })}
            className="max-w-80"
          />
          {bad.slug && (
            <p role="alert" className="text-caption text-bad">
              <Trans>Use lowercase letters, digits and single dashes.</Trans>
            </p>
          )}
        </SettingsRow>
        {!inbox.mailbox && (
          <>
            <SettingsRow fill title={<Trans>Webhooks for this product</Trans>}>
              <div>
                <Button variant="line" size="bar" render={<Link to="webhooks" />}>
                  <Trans>Manage</Trans>
                </Button>
              </div>
            </SettingsRow>
            <IdentitySecretRow />
          </>
        )}
      </SettingsGroup>
      <DeleteProduct />
    </>
  )
}

export function InboxProvider({ children }: { children: (inbox: Inbox) => React.ReactNode }) {
  const { inboxId = "" } = useParams()
  const inbox = useInbox(inboxId)
  if (!inbox.data)
    return (
      <SettingsPage part="products">
        {inbox.isPending ? <Skeleton className="h-64 w-full" /> : <ErrorLine error={inbox.error} />}
      </SettingsPage>
    )
  return <InboxContext.Provider value={{ inbox: inbox.data }}>{children(inbox.data)}</InboxContext.Provider>
}

const TABS = ["channels", "chat", "hours", "members", "delegates", "mail", "developer"] as const

function useProductBack(inbox: Inbox) {
  const { t } = useLingui()
  const product = productOf(useProducts(), inbox.id)
  return product && product.id !== inbox.id
    ? { to: `/settings/inboxes/${product.id}`, label: product.inbox.name }
    : { to: "/settings/products", label: t`Products` }
}

function Editor({ inbox }: { inbox: Inbox }) {
  const { t } = useLingui()
  const errorText = useErrorText()
  const { canManage: manager } = useSession()
  const canManage = managesInbox(inbox, manager)
  const personal = !!inbox.mailbox
  const back = useProductBack(inbox)
  const { tab: asked, to } = useTab(TABS, "channels")
  const [adding, setAdding] = useState(false)
  const [d, setD] = useState(() => draftOf(inbox))
  const save = useSaveInbox(inbox)
  const body = changes(inbox, d)
  const dirty = Object.keys(body).length > 0
  const bad = problems(d)
  const invalid = bad.name || bad.slug || bad.zone || bad.categories || bad.cap
  const form: Form = { d, set: (p) => setD((x) => ({ ...x, ...p })), inbox, locked: !canManage }
  const label: Record<(typeof TABS)[number], string> = {
    channels: t`Channels`,
    chat: d.purpose === "mail" ? t({ message: "General", context: "inbox settings tab" }) : t`Chat`,
    hours: t`Hours`,
    members: t`Members`,
    delegates: t`Delegates`,
    mail: t`Sender`,
    developer: t`Developers`,
  }
  const tabs = TABS.filter((x) =>
    x === "members" ? !personal : x === "delegates" ? personal : x === "developer" ? canManage : true
  )
  const tab = tabs.includes(asked) ? asked : "channels"
  const add: PrimaryAction | undefined =
    tab === "channels" && manager && !adding
      ? { label: t`Add channel`, onClick: () => setAdding(true), testId: "channels-add" }
      : undefined
  return (
    <SettingsPage
      part="products"
      back={back}
      title={inbox.name}
      primary={add}
      width={tab === "channels" ? "list" : "form"}
      parts={{
        label: inbox.name,
        current: tab,
        items: tabs.map((key) => ({ key, label: label[key], to: to(key), testId: `product-tab-${key}` })),
      }}
      aside={tab === "chat" && d.purpose !== "mail" && <ChatPreview d={d} inbox={inbox} />}
    >
      {tab === "channels" && (
        <ProductChannels inbox={inbox} adding={adding} onClose={() => setAdding(false)} add={add} />
      )}
      {tab === "chat" && <ChatTab {...form} />}
      {tab === "hours" && <HoursTab {...form} />}
      {tab === "members" && <MembersTab {...form} />}
      {tab === "delegates" && <DelegatesTab inbox={inbox} />}
      {tab === "mail" && <MailTab {...form} />}
      {tab === "developer" && <DeveloperTab {...form} />}
      {dirty && canManage && (
        <SaveBar
          what={inbox.name}
          pending={save.isPending}
          blocked={invalid}
          error={save.error}
          onDiscard={() => {
            save.reset()
            setD(draftOf(inbox))
          }}
          onSave={() =>
            save.mutate(body, {
              onSuccess: (saved) => {
                setD(draftOf(saved))
                toast(t`Saved`)
              },
              onError: (e) => toast(errorText(e)),
            })
          }
        />
      )}
    </SettingsPage>
  )
}

function ClosedMailbox({ inbox }: { inbox: Inbox }) {
  const back = useProductBack(inbox)
  const navigate = useNavigate()
  return (
    <SettingsPage part="products" back={back} title={inbox.name}>
      {readsMailbox(inbox) ? (
        <Notice>
          <Trans>Only the owner of a personal mailbox manages its settings.</Trans>
        </Notice>
      ) : (
        <LockedMailbox inbox={inbox} onDeleted={() => navigate("/settings/products")} />
      )}
    </SettingsPage>
  )
}

export function InboxPage() {
  return (
    <InboxProvider>
      {(inbox) =>
        inbox.mailbox && inbox.mailbox.access !== "owner" ? (
          <ClosedMailbox key={inbox.id} inbox={inbox} />
        ) : (
          <Editor key={inbox.id} inbox={inbox} />
        )
      }
    </InboxProvider>
  )
}

export function InboxWebhooks({ children }: { children: React.ReactNode }) {
  return (
    <InboxProvider>
      {(inbox) => (
        <SettingsPage
          part="products"
          width="list"
          back={{ to: `/settings/inboxes/${inbox.id}?tab=developer`, label: inbox.name }}
          title={<Trans>Webhooks</Trans>}
        >
          {children}
        </SettingsPage>
      )}
    </InboxProvider>
  )
}
