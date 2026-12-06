import { Trans, useLingui } from "@lingui/react/macro"

import { LanguagePicker } from "@/components/LanguagePicker"
import { RadioCards } from "@/components/RadioCards"
import { FieldLegend, FieldSet } from "@/components/ui/field"
import { ColorField } from "@/features/settings/ColorField"
import { AreaField, FieldRow, PickField, SwitchField, TextField } from "@/features/settings/inputs"
import { PROMISES, problems, type ProductDraft } from "@/features/settings/products/draft"
import { FeedbackCategories } from "@/features/settings/products/FeedbackCategories"
import { ProductChoice } from "@/features/settings/products/ProductChoice"
import type { Inbox, InboxPurpose } from "@/lib/api"
import { useSession } from "@/lib/session"

export type TabProps = {
  d: ProductDraft
  set: (p: Partial<ProductDraft>) => void
  inbox: Inbox
  locked: boolean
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

export function PurposeField({
  value,
  disabled,
  onChange,
}: {
  value: InboxPurpose
  disabled?: boolean
  onChange: (purpose: InboxPurpose) => void
}) {
  const { t } = useLingui()
  return (
    <FieldSet>
      <FieldLegend variant="label">
        <Trans>What is this inbox for?</Trans>
      </FieldLegend>
      <RadioCards
        id="purpose"
        label={t`Purpose`}
        value={value}
        disabled={disabled}
        options={[
          {
            value: "support",
            title: <Trans>Support</Trans>,
            hint: <Trans>Customers write by chat, app or e-mail; ratings, assignment and SLA work here.</Trans>,
          },
          {
            value: "mail",
            title: <Trans>Team mail</Trans>,
            hint: <Trans>A shared mailbox like hello@ or billing@, kept out of support views and stats.</Trans>,
          },
        ]}
        onChange={onChange}
      />
    </FieldSet>
  )
}

export function ModeField({
  value,
  disabled,
  onChange,
}: {
  value: Inbox["mode"]
  disabled?: boolean
  onChange: (mode: Inbox["mode"]) => void
}) {
  const { t } = useLingui()
  return (
    <FieldSet>
      <FieldLegend variant="label">
        <Trans>How do you answer?</Trans>
      </FieldLegend>
      <RadioCards
        id="mode"
        label={t`How do you answer?`}
        value={value}
        disabled={disabled}
        options={[
          {
            value: "live",
            title: <Trans>Live chat</Trans>,
            hint: <Trans>The chat shows who is available and typing</Trans>,
          },
          {
            value: "async",
            title: <Trans>Async</Trans>,
            hint: <Trans>The chat shows when you usually reply</Trans>,
          },
        ]}
        onChange={onChange}
      />
    </FieldSet>
  )
}

function ChatPreview({ d }: { d: ProductDraft }) {
  const { t } = useLingui()
  const promise = usePromiseText()
  return (
    <div aria-hidden className="overflow-hidden rounded-lg border text-sm">
      <div className="flex flex-col px-4 py-3 text-white" style={{ background: d.color }}>
        <span className="truncate font-medium">{d.name}</span>
        <span>{d.mode === "live" ? t`Online now` : d.promise ? promise(d.promise) : t`Replies when available`}</span>
      </div>
      <p className="m-4 w-fit max-w-[85%] rounded-lg bg-muted px-3 py-2" dir="auto">
        {d.greeting || t`Hi! Ask us anything.`}
      </p>
    </div>
  )
}

export function GeneralTab({ d, set, inbox, locked }: TabProps) {
  const { t } = useLingui()
  const { canManage } = useSession()
  return (
    <>
      {!inbox.mailbox && <PurposeField value={d.purpose} disabled={locked} onChange={(purpose) => set({ purpose })} />}
      <TextField
        id="inbox-name"
        label={<Trans>Name</Trans>}
        maxLength={200}
        disabled={locked}
        aria-invalid={problems(d).name || undefined}
        value={d.name}
        onChange={(name) => set({ name })}
      />
      {d.purpose === "mail" && (
        <ProductChoice name={d.name} value={d.product} disabled={!canManage} onChange={(product) => set({ product })} />
      )}
      <TextField
        id="inbox-slug"
        label={<Trans>Slug</Trans>}
        hint={<Trans>Used in addresses and the widget</Trans>}
        error={problems(d).slug && <Trans>Use lowercase letters, digits and single dashes.</Trans>}
        maxLength={64}
        disabled={locked}
        value={d.slug}
        onChange={(slug) => set({ slug })}
      />
      <FieldRow id="inbox-language" label={<Trans>Language</Trans>} hint={<Trans>For automatic messages</Trans>}>
        <LanguagePicker
          id="inbox-language"
          label={t`Language`}
          value={d.locale}
          onChange={(locale) => !locked && set({ locale })}
        />
      </FieldRow>
      <ColorField
        id="inbox-color"
        label={<Trans>Colour</Trans>}
        disabled={locked}
        value={d.color}
        onChange={(color) => set({ color })}
      />
    </>
  )
}

export function ChatTab({ d, set, inbox, locked }: TabProps) {
  const { t } = useLingui()
  const promise = usePromiseText()
  const promises =
    d.promise && !PROMISES.includes(d.promise) ? [...PROMISES, d.promise].sort((a, b) => a - b) : PROMISES
  return (
    <>
      <AreaField
        id="inbox-greeting"
        label={<Trans>Greeting</Trans>}
        rows={3}
        maxLength={500}
        disabled={locked}
        placeholder={t`Hi! Ask us anything.`}
        value={d.greeting}
        onChange={(greeting) => set({ greeting })}
      />
      <ModeField value={d.mode} disabled={locked} onChange={(mode) => set({ mode })} />
      <PickField
        id="inbox-promise"
        label={<Trans>Reply time</Trans>}
        disabled={locked}
        value={d.promise ? String(d.promise) : "none"}
        options={[["none", t`Not shown`], ...promises.map((m) => [String(m), promise(m)] as const)]}
        onChange={(v) => set({ promise: v === "none" ? null : Number(v) })}
      />
      <ChatPreview d={d} />
      <SwitchField
        id="inbox-rating"
        label={<Trans>Ask for a rating after closing</Trans>}
        hint={
          <Trans>
            The customer taps thumbs up or down when a conversation is closed. E-mail contacts get a short e-mail with
            two links; chat and app contacts are asked in the widget or app.
          </Trans>
        }
        disabled={locked}
        checked={d.rating}
        onChange={(rating) => set({ rating })}
      />
      <FeedbackCategories
        list={d.categories}
        saved={inbox.feedback_categories}
        locale={d.locale}
        locked={locked}
        onChange={(categories) => set({ categories })}
      />
    </>
  )
}
