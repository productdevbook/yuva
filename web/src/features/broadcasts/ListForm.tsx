import { Trans, useLingui } from "@lingui/react/macro"
import { MailWarningIcon, TriangleAlertIcon } from "lucide-react"
import { Link } from "react-router"

import { Dot, Notice } from "@/components/common"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { useInboxChannels } from "@/features/broadcasts/queries"
import { Field, ToggleRow } from "@/components/common/FormParts"
import { ApiError, type Channel } from "@/lib/api"
import { useInboxes } from "@/lib/workspace"

const NONE = "none"

export function canSend(ch: Channel) {
  return ch.kind === "email" && !!ch.email?.smtp
}

export function SenderMissing({ inboxId, className }: { inboxId: string; className?: string }) {
  return (
    <Notice tone="warning" icon={MailWarningIcon} className={className} data-testid="list-needs-sender">
      <p>
        <Trans>
          This list has no e-mail channel that can send. Until it has one, forms send no confirmation mail, new form
          subscribers stay waiting for confirmation and nobody gets a welcome mail. Pick an e-mail channel with an SMTP
          account below, or add the SMTP account in the inbox settings.
        </Trans>
      </p>
      <Link
        to={`/settings/inboxes/${inboxId}`}
        className="w-fit text-brand underline-offset-4 hover:underline"
        data-testid="list-inbox-settings"
      >
        <Trans>Open the inbox settings</Trans>
      </Link>
    </Notice>
  )
}

export function SenderPicker({
  inboxId,
  value,
  onChange,
  invalid,
}: {
  inboxId: string
  value: string
  onChange: (id: string) => void
  invalid: boolean
}) {
  const { t } = useLingui()
  const channels = (useInboxChannels(inboxId).data ?? []).filter((c) => c.kind === "email")
  const items: Record<string, string> = { [NONE]: t`None` }
  for (const c of channels) items[c.id] = c.email ? `${c.name} · ${c.email.address}` : c.name
  return (
    <Field
      label={<Trans>Sends its mail from</Trans>}
      hint={
        channels.length === 0 ? (
          <Trans>This inbox has no e-mail channel yet. Add one in the inbox settings.</Trans>
        ) : (
          <Trans>The e-mail channel that sends the confirmation and welcome mails. It needs an SMTP account.</Trans>
        )
      }
    >
      <Select value={value || NONE} items={items} onValueChange={(v) => onChange(!v || v === NONE ? "" : String(v))}>
        <SelectTrigger
          className="w-full min-w-0"
          aria-label={t`Sends its mail from`}
          aria-invalid={invalid || undefined}
          data-testid="list-channel"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>{t`None`}</SelectItem>
          {channels.map((c) => (
            <SelectItem key={c.id} value={c.id} disabled={!canSend(c)}>
              <span className="flex min-w-0 flex-col">
                <span className="truncate">{c.name}</span>
                <small className="truncate text-caption text-faint">
                  {c.email?.address}
                  {!canSend(c) && <> · {t`no SMTP account`}</>}
                </small>
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  )
}

export function nameTaken(error: unknown) {
  return error instanceof ApiError && error.code === "name_taken"
}

export type Rules = { double_opt_in: boolean; public: boolean; welcome: boolean; commercial: boolean }

export function InboxField({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const { t } = useLingui()
  const inboxes = useInboxes().data ?? []
  const items = Object.fromEntries(inboxes.map((i) => [i.id, i.name]))
  return (
    <Field
      label={<Trans>Inbox</Trans>}
      hint={<Trans>The list sends in this inbox's name, and replies to its mail land there.</Trans>}
    >
      <Select value={value} items={items} onValueChange={(v) => v && onChange(String(v))}>
        <SelectTrigger className="w-full min-w-0" aria-label={t`Inbox`} data-testid="list-inbox">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {inboxes.map((i) => (
            <SelectItem key={i.id} value={i.id}>
              <Dot color={i.branding.color} className="mt-1.5 size-2 rounded-mark" />
              {i.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  )
}

export function NameFields({
  name,
  description,
  onChange,
  taken,
  autoFocus,
}: {
  name: string
  description: string
  onChange: (patch: { name?: string; description?: string }) => void
  taken?: boolean
  autoFocus?: boolean
}) {
  const { t } = useLingui()
  return (
    <>
      <Field
        label={<Trans>Name</Trans>}
        htmlFor="list-name"
        error={taken ? <Trans>This inbox already has a list with this name.</Trans> : undefined}
      >
        <Input
          id="list-name"
          required
          autoFocus={autoFocus}
          maxLength={100}
          value={name}
          placeholder={t`Product news`}
          onChange={(e) => onChange({ name: e.target.value })}
          aria-invalid={taken || undefined}
          data-testid="list-name"
        />
      </Field>
      <Field
        label={<Trans>Description (optional)</Trans>}
        htmlFor="list-description"
        hint={
          <Trans>Shown on subscribe forms and the preference page, so say what people will get and how often.</Trans>
        }
      >
        <Textarea
          id="list-description"
          rows={2}
          maxLength={500}
          value={description}
          placeholder={t`One e-mail a month about what is new.`}
          onChange={(e) => onChange({ description: e.target.value })}
          data-testid="list-description"
        />
      </Field>
    </>
  )
}

export function RulesToggles({
  values,
  onChange,
  disabled,
}: {
  values: Rules
  onChange: (patch: Partial<Rules>) => void
  disabled?: boolean
}) {
  const { t } = useLingui()
  return (
    <div className="flex flex-col gap-4">
      <ToggleRow
        title={<Trans>Ask for a confirmation</Trans>}
        hint={
          <Trans>People who sign up on a form confirm by clicking a link in a mail before they are subscribed.</Trans>
        }
      >
        <Switch
          checked={values.double_opt_in}
          disabled={disabled}
          onCheckedChange={(on) => onChange({ double_opt_in: on })}
          aria-label={t`Ask for a confirmation`}
          data-testid="list-double-opt-in"
        />
      </ToggleRow>
      {!values.double_opt_in && (
        <Notice size="sm" tone="warning" icon={TriangleAlertIcon} data-testid="list-single-opt-in">
          <Trans>
            Without a confirmation anyone can type someone else's address into your form, and you cannot show that the
            owner of the address agreed. Keep it on unless your forms are only shown to people whose address you have
            already verified.
          </Trans>
        </Notice>
      )}
      <ToggleRow
        title={<Trans>Public</Trans>}
        hint={
          <Trans>
            Offered on subscribe forms and the preference page. Private lists are filled by the team and the API.
          </Trans>
        }
      >
        <Switch
          checked={values.public}
          disabled={disabled}
          onCheckedChange={(on) => onChange({ public: on })}
          aria-label={t`Public`}
          data-testid="list-public"
        />
      </ToggleRow>
      <ToggleRow
        title={<Trans>Marketing content</Trans>}
        hint={
          <Trans>
            Turn off for service announcements to existing customers. Consent is needed either way; this is recorded in
            the consent export.
          </Trans>
        }
      >
        <Switch
          checked={values.commercial}
          disabled={disabled}
          onCheckedChange={(on) => onChange({ commercial: on })}
          aria-label={t`Marketing content`}
          data-testid="list-commercial"
        />
      </ToggleRow>
      <ToggleRow
        title={<Trans>Welcome receipt</Trans>}
        hint={
          <Trans>Right after subscribing, people get a short mail that confirms it, with an unsubscribe link.</Trans>
        }
      >
        <Switch
          checked={values.welcome}
          disabled={disabled}
          onCheckedChange={(on) => onChange({ welcome: on })}
          aria-label={t`Welcome receipt`}
          data-testid="list-welcome"
        />
      </ToggleRow>
    </div>
  )
}
