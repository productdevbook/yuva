import { Trans, useLingui } from "@lingui/react/macro"
import { MailIcon } from "lucide-react"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { RadioCards } from "@/components/RadioCards"
import { SubmitRow } from "@/components/SubmitRow"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { useAddSubscriber } from "@/features/broadcasts/lists/queries"
import { ApiError, type MailingList } from "@/lib/api"
import { useInboxes } from "@/lib/workspace"

type Props = { list: MailingList; onClose: () => void; onAdded: (id: string) => void }

function localNow() {
  const d = new Date()
  d.setSeconds(0, 0)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

function EmailField({ value, onChange, error }: { value: string; onChange: (v: string) => void; error: unknown }) {
  const invalid = error instanceof ApiError && error.code === "invalid_email"
  return (
    <>
      <Field data-invalid={invalid || undefined}>
        <FieldLabel htmlFor="sub-email">
          <Trans>E-mail address</Trans>
        </FieldLabel>
        <Input
          id="sub-email"
          type="email"
          required
          autoFocus
          maxLength={320}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={invalid || undefined}
          dir="ltr"
        />
        {invalid && (
          <FieldError>
            <Trans>This is not a valid e-mail address.</Trans>
          </FieldError>
        )}
      </Field>
      {!invalid && <ErrorAlert error={error} />}
    </>
  )
}

function AddToStatusList({ list, onClose, onAdded }: Props) {
  const [email, setEmail] = useState("")
  const add = useAddSubscriber(list.id)
  return (
    <PanelDialog
      title={<Trans>Add a subscriber</Trans>}
      description={<Trans>They get a mail with a link and receive notices only after they click it.</Trans>}
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault()
          add.mutate({ email: email.trim(), consent: { confirmed: false } }, { onSuccess: (s) => onAdded(s.id) })
        }}
      >
        <EmailField value={email} onChange={setEmail} error={add.error} />
        <Alert>
          <MailIcon />
          <AlertDescription>
            <Trans>
              Until they click the link they stay waiting for confirmation. Unconfirmed addresses are deleted after 30
              days.
            </Trans>
          </AlertDescription>
        </Alert>
        <SubmitRow
          submit={<Trans>Send the confirmation</Trans>}
          busy={add.isPending}
          ready={!!email.trim()}
          onCancel={onClose}
        />
      </form>
    </PanelDialog>
  )
}

function AddToList({ list, inboxName, onClose, onAdded }: Props & { inboxName: string }) {
  const { t } = useLingui()
  const listName = list.name
  const [now] = useState(localNow)
  const [mode, setMode] = useState<"agreed" | "confirm">("agreed")
  const [attested, setAttested] = useState(false)
  const [touched, setTouched] = useState(false)
  const [form, setForm] = useState(() => ({
    email: "",
    name: "",
    when: now,
    text: t`I want to receive e-mails about ${listName} from ${inboxName}. I can unsubscribe at any time.`,
    page: "",
    reference: "",
  }))
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm({ ...form, [key]: e.target.value })
  const add = useAddSubscriber(list.id)
  const agreed = mode === "agreed"
  const unconfirmed = touched && !attested
  const submit = () => {
    setTouched(true)
    if (agreed && !attested) return
    const reference = form.reference.trim() || undefined
    add.mutate(
      {
        email: form.email.trim(),
        name: form.name.trim() || undefined,
        consent: agreed
          ? {
              confirmed: true,
              obtained_at: new Date(form.when).toISOString(),
              text: form.text.trim(),
              page_url: form.page.trim() || undefined,
              reference,
            }
          : { confirmed: false, reference },
      },
      { onSuccess: (s) => onAdded(s.id) }
    )
  }
  return (
    <PanelDialog
      title={<Trans>Add a subscriber to {listName}</Trans>}
      description={
        <Trans>Only add people who agreed to get this list. What you enter here is kept as their consent record.</Trans>
      }
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <FieldGroup className="-m-1 max-h-[65svh] overflow-y-auto p-1">
          <EmailField value={form.email} onChange={(email) => setForm({ ...form, email })} error={add.error} />
          <Field>
            <FieldLabel htmlFor="sub-name">
              <Trans>Name (optional)</Trans>
            </FieldLabel>
            <Input id="sub-name" maxLength={200} value={form.name} onChange={set("name")} />
          </Field>
          <RadioCards
            id="consent"
            label={t`How did they agree?`}
            value={mode}
            onChange={setMode}
            options={[
              {
                value: "agreed",
                title: <Trans>They already agreed</Trans>,
                hint: (
                  <Trans>For example on your own sign-up form, at checkout or on paper. They are subscribed now.</Trans>
                ),
              },
              {
                value: "confirm",
                title: <Trans>Mail them a confirmation</Trans>,
                hint: list.sender_ready ? (
                  <Trans>They get a mail with a link and are subscribed only after they click it.</Trans>
                ) : (
                  <Trans>This list has no e-mail channel that can send, so it cannot mail a confirmation yet.</Trans>
                ),
                disabled: !list.sender_ready,
              },
            ]}
          />
          {agreed ? (
            <>
              <Field>
                <FieldLabel htmlFor="sub-when">
                  <Trans>When did they agree?</Trans>
                </FieldLabel>
                <Input
                  id="sub-when"
                  type="datetime-local"
                  required
                  max={now}
                  value={form.when}
                  onChange={set("when")}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="sub-text">
                  <Trans>What did they agree to?</Trans>
                </FieldLabel>
                <Textarea id="sub-text" required rows={3} maxLength={2000} value={form.text} onChange={set("text")} />
                <FieldDescription>
                  <Trans>The exact words they saw next to the checkbox or signature.</Trans>
                </FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor="sub-page">
                  <Trans>Page where they agreed (optional)</Trans>
                </FieldLabel>
                <Input
                  id="sub-page"
                  type="url"
                  maxLength={2048}
                  value={form.page}
                  placeholder="https://example.com/signup"
                  onChange={set("page")}
                  dir="ltr"
                />
              </Field>
            </>
          ) : (
            <Alert>
              <MailIcon />
              <AlertDescription>
                <Trans>
                  Until they click the link they stay waiting for confirmation and get no other mail. Unconfirmed
                  subscriptions are deleted after 30 days.
                </Trans>
              </AlertDescription>
            </Alert>
          )}
          <Field>
            <FieldLabel htmlFor="sub-reference">
              <Trans>How they agreed, or your own record (optional)</Trans>
            </FieldLabel>
            <Input
              id="sub-reference"
              maxLength={500}
              value={form.reference}
              placeholder={t`Sign-up sheet at the spring fair`}
              onChange={set("reference")}
            />
            <FieldDescription>
              <Trans>Something you can find again if asked, such as an order number or a signed form.</Trans>
            </FieldDescription>
          </Field>
          {agreed && (
            <Field data-invalid={unconfirmed || undefined}>
              <Field orientation="horizontal">
                <Checkbox
                  id="sub-attest"
                  checked={attested}
                  onCheckedChange={setAttested}
                  aria-invalid={unconfirmed || undefined}
                />
                <FieldLabel htmlFor="sub-attest">
                  <Trans>
                    I confirm that this person agreed to get e-mails from this list as described above, and that we can
                    show how and when if asked.
                  </Trans>
                </FieldLabel>
              </Field>
              {unconfirmed && (
                <FieldError>
                  <Trans>Confirm the consent to add them.</Trans>
                </FieldError>
              )}
            </Field>
          )}
        </FieldGroup>
        <SubmitRow
          submit={agreed ? <Trans>Add subscriber</Trans> : <Trans>Send the confirmation</Trans>}
          busy={add.isPending}
          onCancel={onClose}
        />
      </form>
    </PanelDialog>
  )
}

export function AddSubscriber(props: Props) {
  const inboxes = useInboxes().data
  if (props.list.kind === "status") return <AddToStatusList {...props} />
  if (!inboxes) return null
  return <AddToList {...props} inboxName={inboxes.find((i) => i.id === props.list.inbox_id)?.name ?? ""} />
}
