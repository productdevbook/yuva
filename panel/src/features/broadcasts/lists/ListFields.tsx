import { Trans, useLingui } from "@lingui/react/macro"
import { Fragment } from "react"
import { TriangleAlertIcon } from "lucide-react"

import { PickSelect } from "@/components/PickSelect"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Field, FieldContent, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { useInboxChannels } from "@/features/broadcasts/listQueries"
import { canSend } from "@/features/broadcasts/lists/queries"

const NONE = "none"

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
  taken: boolean
  autoFocus?: boolean
}) {
  const { t } = useLingui()
  return (
    <>
      <Field data-invalid={taken || undefined}>
        <FieldLabel htmlFor="list-name">
          <Trans>Name</Trans>
        </FieldLabel>
        <Input
          id="list-name"
          autoFocus={autoFocus}
          maxLength={100}
          value={name}
          placeholder={t`Product news`}
          aria-invalid={taken || undefined}
          onChange={(e) => onChange({ name: e.target.value })}
        />
        {taken && (
          <FieldError>
            <Trans>This inbox already has a list with this name.</Trans>
          </FieldError>
        )}
      </Field>
      <Field>
        <FieldLabel htmlFor="list-description">
          <Trans>Description (optional)</Trans>
        </FieldLabel>
        <Textarea
          id="list-description"
          rows={2}
          maxLength={500}
          value={description}
          placeholder={t`One e-mail a month about what is new.`}
          onChange={(e) => onChange({ description: e.target.value })}
        />
        <FieldDescription>
          <Trans>Shown on subscribe forms and the preference page, so say what people will get and how often.</Trans>
        </FieldDescription>
      </Field>
    </>
  )
}

export function ListSender({
  inboxId,
  value,
  onChange,
}: {
  inboxId: string
  value: string
  onChange: (id: string) => void
}) {
  const { t } = useLingui()
  const channels = (useInboxChannels(inboxId).data ?? []).filter((c) => c.kind === "email")
  return (
    <Field>
      <FieldLabel htmlFor="list-sender">
        <Trans>Sends its mail from</Trans>
      </FieldLabel>
      <PickSelect
        id="list-sender"
        value={value || NONE}
        options={[
          [NONE, t`None`],
          ...channels
            .filter((c) => canSend(c) || c.id === value)
            .map((c): [string, string] => [
              c.id,
              [c.name, c.email?.address, !canSend(c) && t`no SMTP account`].filter(Boolean).join(" · "),
            ]),
        ]}
        onChange={(id) => onChange(id === NONE ? "" : id)}
      />
      <FieldDescription>
        {channels.length === 0 ? (
          <Trans>This inbox has no e-mail channel yet. Add one in the inbox settings.</Trans>
        ) : (
          <Trans>The e-mail channel that sends the confirmation and welcome mails. It needs an SMTP account.</Trans>
        )}
      </FieldDescription>
    </Field>
  )
}

export type Rules = { double_opt_in: boolean; public: boolean; welcome: boolean; commercial: boolean }

export function RuleFields({ values, onChange }: { values: Rules; onChange: (patch: Partial<Rules>) => void }) {
  const rules: [keyof Rules, React.ReactNode, React.ReactNode][] = [
    [
      "double_opt_in",
      <Fragment key="t">
        <Trans>Ask for a confirmation</Trans>
      </Fragment>,
      <Fragment key="h">
        <Trans>People who sign up on a form confirm by clicking a link in a mail before they are subscribed.</Trans>
      </Fragment>,
    ],
    [
      "public",
      <Fragment key="t">
        <Trans>Public</Trans>
      </Fragment>,
      <Fragment key="h">
        <Trans>
          Offered on subscribe forms and the preference page. Private lists are filled by the team and the API.
        </Trans>
      </Fragment>,
    ],
    [
      "commercial",
      <Fragment key="t">
        <Trans>Marketing content</Trans>
      </Fragment>,
      <Fragment key="h">
        <Trans>
          Turn off for service announcements to existing customers. Consent is needed either way; this is recorded in
          the consent export.
        </Trans>
      </Fragment>,
    ],
    [
      "welcome",
      <Fragment key="t">
        <Trans>Welcome receipt</Trans>
      </Fragment>,
      <Fragment key="h">
        <Trans>Right after subscribing, people get a short mail that confirms it, with an unsubscribe link.</Trans>
      </Fragment>,
    ],
  ]
  return (
    <>
      {rules.map(([key, title, hint]) => (
        <Field key={key} orientation="horizontal">
          <FieldContent>
            <FieldLabel htmlFor={`list-${key}`}>{title}</FieldLabel>
            <FieldDescription>{hint}</FieldDescription>
          </FieldContent>
          <Switch id={`list-${key}`} checked={values[key]} onCheckedChange={(on) => onChange({ [key]: on })} />
        </Field>
      ))}
      {!values.double_opt_in && (
        <Alert>
          <TriangleAlertIcon className="text-warn" />
          <AlertDescription>
            <Trans>
              Without a confirmation anyone can type someone else's address into your form, and you cannot show that the
              owner of the address agreed. Keep it on unless your forms are only shown to people whose address you have
              already verified.
            </Trans>
          </AlertDescription>
        </Alert>
      )}
    </>
  )
}
