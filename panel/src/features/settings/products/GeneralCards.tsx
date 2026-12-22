import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { EyeIcon, PlusIcon } from "lucide-react"
import { useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { ColorValue, LongValue, type FactRow } from "@/components/FactsCard"
import { LanguagePicker } from "@/components/LanguagePicker"
import { PopoverButton } from "@/components/PopoverButton"
import { ProductMark } from "@/components/ProductMark"
import { RemovableChip } from "@/components/RemovableChip"
import { CardIntro, CardPreview, DangerCard } from "@/components/SettingsCard"
import { RadioList } from "@/components/SettingsBlocks"
import { Button } from "@/components/ui/button"
import { ColorField } from "@/features/settings/ColorField"
import { AreaField, FieldRow, TextField } from "@/features/settings/inputs"
import { ChatPreview } from "@/features/settings/products/ChatTab"
import { DeleteProduct } from "@/features/settings/products/DeleteProduct"
import { problems } from "@/features/settings/products/draft"
import { ProductCard, type CardDraft } from "@/features/settings/products/ProductCard"
import { ProductChoice } from "@/features/settings/products/ProductChoice"
import type { InboxPurpose } from "@/lib/api"
import { languageName, useLanguageName } from "@/lib/format"
import { useInboxes } from "@/lib/workspace"

export function GeneralIntro({ draft, open }: { draft: CardDraft; open?: number }) {
  const { i18n } = useLingui()
  const { inbox } = draft
  const name = inbox.name
  const language = languageName(inbox.default_locale, i18n.locale)
  const c = inbox.channel_counts
  const channels = c ? c.email + c.chat + c.app + c.api : undefined
  return (
    <CardIntro>
      {inbox.purpose === "mail" ? (
        <Trans>
          {name} is <strong className="font-medium">team mail</strong>: a shared mailbox kept out of support views and
          stats; automatic messages go out in {language}.
        </Trans>
      ) : (
        <>
          <Trans>
            {name} is a <strong className="font-medium">support</strong> product; its automatic messages go out in{" "}
            {language}.
          </Trans>{" "}
          {channels !== undefined && (
            <Plural
              value={channels}
              _0="It has no channels yet."
              one="Customers write to it through # channel."
              other="Customers write to it through # channels."
            />
          )}{" "}
          {!!open && <Plural value={open} one="# conversation is open." other="# conversations are open." />}
        </>
      )}
    </CardIntro>
  )
}

export function UsageCard({ draft }: { draft: CardDraft }) {
  const { t } = useLingui()
  const products = useInboxes().data ?? []
  const { d, setD, inbox } = draft
  const name = inbox.name
  if (inbox.mailbox) return null
  return (
    <ProductCard
      draft={draft}
      keys={["purpose", "product"]}
      title={<Trans>Use</Trans>}
      text={<Trans>Which tools work for {name}.</Trans>}
      note={<Trans>Team mail turns automatic assignment off.</Trans>}
      facts={[
        [t`Use`, d.purpose === "mail" ? t`Team mail` : t`Support`],
        ...(d.purpose === "mail"
          ? [
              [
                t`Product`,
                d.product
                  ? (products.find((p) => p.id === d.product)?.name ?? t`A product you cannot see`)
                  : t`No product`,
              ] as FactRow,
            ]
          : []),
      ]}
    >
      <RadioList<InboxPurpose>
        id="purpose"
        label={t`Use`}
        value={d.purpose}
        onChange={(purpose) => setD((x) => ({ ...x, purpose }))}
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
      />
      {d.purpose === "mail" && (
        <ProductChoice name={d.name} value={d.product} onChange={(product) => setD((x) => ({ ...x, product }))} />
      )}
    </ProductCard>
  )
}

export function NameCard({ draft }: { draft: CardDraft }) {
  const { t } = useLingui()
  const { d, setD, inbox } = draft
  const bad = problems(d)
  const set = (p: Partial<typeof d>) => setD((x) => ({ ...x, ...p }))
  return (
    <ProductCard
      draft={draft}
      keys={["name", "slug", "color", "description"]}
      title={<Trans>Name and colour</Trans>}
      text={<Trans>Your team sees this name and colour in the panel, your customers in the chat window.</Trans>}
      note={<Trans>The short name shows in addresses and the chat window; at most 64 characters.</Trans>}
      facts={[
        [t`Name`, <bdi key="name">{d.name}</bdi>],
        [t`Short name`, d.slug],
        [t`Description`, <LongValue key="description">{d.description}</LongValue>],
        [t`Colour`, <ColorValue key="color" color={d.color} />],
      ]}
      preview={
        inbox.purpose !== "mail" && (
          <CardPreview icon={<EyeIcon />} label={<Trans>How your team and customers see it</Trans>}>
            <div className="flex flex-wrap items-start gap-4">
              <div className="flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm">
                <ProductMark
                  inbox={{ ...inbox, name: d.name || inbox.name, branding: { ...inbox.branding, color: d.color } }}
                  size="sm"
                />
                <span className="truncate font-medium">{d.name}</span>
              </div>
              <div className="w-full max-w-64">
                <ChatPreview d={d} />
              </div>
            </div>
          </CardPreview>
        )
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          id="inbox-name"
          label={<Trans>Name</Trans>}
          maxLength={200}
          error={bad.name && <Trans>Give it a name.</Trans>}
          value={d.name}
          onChange={(name) => set({ name })}
        />
        <TextField
          id="inbox-slug"
          label={<Trans>Short name</Trans>}
          error={bad.slug && <Trans>Use lowercase letters, digits and single dashes.</Trans>}
          maxLength={64}
          value={d.slug}
          onChange={(slug) => set({ slug })}
        />
      </div>
      <AreaField
        id="inbox-description"
        label={
          <>
            <Trans>Description</Trans>
            <span className="font-normal text-muted-foreground">
              <Trans>Optional</Trans>
            </span>
          </>
        }
        rows={2}
        maxLength={1000}
        value={d.description}
        hint={<Trans>What {inbox.name} is, for your team; customers do not see it.</Trans>}
        onChange={(description) => set({ description })}
      />
      <ColorField id="inbox-color" label={<Trans>Colour</Trans>} value={d.color} onChange={(color) => set({ color })} />
    </ProductCard>
  )
}

export function LanguageCard({ draft }: { draft: CardDraft }) {
  const { t } = useLingui()
  const language = useLanguageName()
  const { d, setD, inbox } = draft
  const name = inbox.name
  return (
    <ProductCard
      draft={draft}
      keys={["locale", "languages"]}
      title={<Trans>Language</Trans>}
      text={<Trans>The language of the automatic messages Yuva sends for {name}.</Trans>}
      note={<Trans>Feedback categories need a name in this language.</Trans>}
      facts={[
        [t`Language`, language(d.locale)],
        [t`Languages the team answers in`, d.languages.map(language).join(", ") || "–"],
      ]}
    >
      <FieldRow id="inbox-language" label={<span className="sr-only">{t`Language`}</span>}>
        <div className="max-w-xs">
          <LanguagePicker
            id="inbox-language"
            label={t`Language`}
            value={d.locale}
            onChange={(locale) => setD((x) => ({ ...x, locale }))}
          />
        </div>
      </FieldRow>
      <Languages value={d.languages} onChange={(languages) => setD((x) => ({ ...x, languages }))} />
    </ProductCard>
  )
}

function Languages({ value, onChange }: { value: string[]; onChange: (tags: string[]) => void }) {
  const { t } = useLingui()
  const name = useLanguageName()
  return (
    <FieldRow
      id="inbox-languages"
      label={<Trans>Languages the team answers in</Trans>}
      hint={<Trans>Shown to the team on the product page; at most 20.</Trans>}
    >
      <div id="inbox-languages" className="flex flex-wrap items-center gap-2">
        {value.map((tag) => (
          <RemovableChip
            key={tag}
            label={t`Remove ${name(tag)}`}
            onRemove={() => onChange(value.filter((x) => x !== tag))}
          >
            {name(tag)}
          </RemovableChip>
        ))}
        {value.length < 20 && (
          <PopoverButton
            align="start"
            button={
              <Button type="button" variant="outline" size="sm" className="max-sm:h-10">
                <PlusIcon data-icon="inline-start" />
                <Trans>Add language</Trans>
              </Button>
            }
          >
            <LanguagePicker
              label={t`Language`}
              value=""
              exclude={value}
              onChange={(tag) => onChange([...value, tag])}
            />
          </PopoverButton>
        )}
      </div>
    </FieldRow>
  )
}

export function DeleteCard({ draft }: { draft: CardDraft }) {
  const { replace } = useRouter()
  const [deleting, setDeleting] = useState(false)
  const { inbox, locked } = draft
  const name = inbox.name
  if (locked) return null
  return (
    <DangerCard
      title={inbox.mailbox ? <Trans>Delete the mailbox</Trans> : <Trans>Delete the product</Trans>}
      text={<Trans>{name} is deleted with its channels, conversations, messages and attachments.</Trans>}
      note={<Trans>This cannot be undone; you type “{name}” to confirm.</Trans>}
      action={
        <>
          <Button variant="destructive" size="sm" className="max-sm:h-10" onClick={() => setDeleting(true)}>
            <Trans>Delete {name}…</Trans>
          </Button>
          {deleting && (
            <DeleteProduct
              inbox={inbox}
              onDeleted={() => void replace("/settings/products", { block: false })}
              onClose={() => setDeleting(false)}
            />
          )}
        </>
      }
    />
  )
}
