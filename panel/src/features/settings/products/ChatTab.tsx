import { Trans, useLingui } from "@lingui/react/macro"
import { EyeIcon } from "lucide-react"

import { RadioCards } from "@/components/RadioCards"
import { CardPreview } from "@/components/SettingsCard"
import { CheckLine, RadioList } from "@/components/SettingsBlocks"
import { FieldLegend, FieldSet } from "@/components/ui/field"
import { AreaField, PickField } from "@/features/settings/inputs"
import { chatErrorField, isGreetingField } from "@/features/settings/products/chatForm"
import { GreetingLanguages } from "@/features/settings/products/GreetingLanguages"
import { GREETING_MAX, greetingMissing } from "@/features/settings/products/greetings"
import { ReplyTimeStat } from "@/features/settings/products/ReplyTimeStat"
import { PROMISES, type ProductDraft } from "@/features/settings/products/draft"
import { FeedbackCategories } from "@/features/settings/products/FeedbackCategories"
import { ProductCard, type CardDraft } from "@/features/settings/products/ProductCard"
import { ApiError, type Inbox, type InboxPurpose } from "@/lib/api"

export function usePromiseText() {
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

export function ChatPreview({ d }: { d: ProductDraft }) {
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

export function ChatCards({ draft }: { draft: CardDraft }) {
  const { t } = useLingui()
  const promise = usePromiseText()
  const { d, setD, inbox, locked } = draft
  const set = (p: Partial<ProductDraft>) => setD((x) => ({ ...x, ...p }))
  const promises =
    d.promise && !PROMISES.includes(d.promise) ? [...PROMISES, d.promise].sort((a, b) => a - b) : PROMISES
  const name = inbox.name
  const greetingError = (error: unknown) => {
    if (greetingMissing(d.greeting, d.greetings))
      return <Trans>This greeting has translations, so it cannot be empty.</Trans>
    return chatErrorField(error, "branding") === "greeting" && <Trans>Use at most 500 characters.</Trans>
  }
  return (
    <>
      <ProductCard
        draft={draft}
        atField={(error) => isGreetingField(chatErrorField(error, "branding"))}
        keys={["greeting", "greetings", "mode", "promise", "rating"]}
        title={<Trans>Chat window</Trans>}
        text={<Trans>What customers see when they open a conversation in the chat window or the app.</Trans>}
        note={<Trans>E-mail contacts get a short e-mail with two links for the rating.</Trans>}
        preview={
          <CardPreview icon={<EyeIcon />} label={<Trans>How the customer sees it</Trans>}>
            <div className="max-w-72">
              <ChatPreview d={d} />
            </div>
          </CardPreview>
        }
      >
        {(error) => (
          <>
            <AreaField
              id="inbox-greeting"
              label={<Trans>Greeting</Trans>}
              hint={
                <Trans>
                  Shown at the start of a conversation; at most 500 characters. A chat channel can have its own.
                </Trans>
              }
              error={greetingError(error)}
              rows={3}
              maxLength={GREETING_MAX}
              disabled={locked}
              placeholder={t`Hi! Ask us anything.`}
              value={d.greeting}
              onChange={(greeting) => set({ greeting })}
            />
            <GreetingLanguages
              id="inbox-greeting"
              texts={d.greetings}
              refused={chatErrorField(error, "branding")}
              detail={error instanceof ApiError ? error.detail : undefined}
              disabled={locked}
              onChange={(greetings) => set({ greetings })}
            />
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium">
                <Trans>How do you answer?</Trans>
              </span>
              <RadioList<Inbox["mode"]>
                id="mode"
                label={t`How do you answer?`}
                value={d.mode}
                disabled={locked}
                onChange={(mode) => set({ mode })}
                options={[
                  {
                    value: "live",
                    title: <Trans>Live chat</Trans>,
                    hint: <Trans>The chat shows who is available and typing.</Trans>,
                  },
                  {
                    value: "async",
                    title: <Trans>Async</Trans>,
                    hint: <Trans>The chat shows when you usually reply.</Trans>,
                  },
                ]}
              />
            </div>
            {d.mode === "async" && (
              <div className="max-w-xs">
                <PickField
                  id="inbox-promise"
                  label={<Trans>Reply time</Trans>}
                  hint={<Trans>Shown in the header of the chat window while you answer async.</Trans>}
                  disabled={locked}
                  value={d.promise ? String(d.promise) : "none"}
                  options={[["none", t`Not shown`], ...promises.map((m) => [String(m), promise(m)] as const)]}
                  onChange={(v) => set({ promise: v === "none" ? null : Number(v) })}
                />
              </div>
            )}
            {d.mode === "async" && <ReplyTimeStat inbox={inbox} promise={d.promise} />}
            <CheckLine
              id="inbox-rating"
              title={<Trans>Ask for a rating after closing</Trans>}
              hint={<Trans>The customer taps thumbs up or down when a conversation is closed.</Trans>}
              disabled={locked}
              checked={d.rating}
              onChange={(rating) => set({ rating })}
            />
          </>
        )}
      </ProductCard>
      <ProductCard
        draft={draft}
        keys={["categories"]}
        title={<Trans>Feedback categories</Trans>}
        text={<Trans>People pick one of these when they send feedback from the apps and pages of {name}.</Trans>}
        note={<Trans>At most 20 categories; feedback in a removed one moves to Other when you save.</Trans>}
      >
        <FeedbackCategories
          list={d.categories}
          saved={inbox.feedback_categories}
          locale={d.locale}
          locked={locked}
          onChange={(categories) => set({ categories })}
        />
      </ProductCard>
    </>
  )
}
