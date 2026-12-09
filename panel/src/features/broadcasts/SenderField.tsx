import { Trans, useLingui } from "@lingui/react/macro"

import { LinkButton } from "@/components/LinkButton"
import { PickSelect } from "@/components/PickSelect"
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Part } from "@/features/broadcasts/DraftParts"
import { useInboxChannels } from "@/features/broadcasts/listQueries"
import { addressOf, senderState, useSenderText } from "@/features/broadcasts/sender"
import type { Editing } from "@/features/broadcasts/useDraftEditing"

const NONE = "none"

export function SenderField({ edit }: { edit: Editing }) {
  const { t } = useLingui()
  const text = useSenderText()
  const { b, d, set, locked } = edit
  const query = useInboxChannels(b.inbox_id)
  const channels = (query.data ?? []).filter((c) => c.kind === "email")
  const current = channels.find((c) => c.id === d.channel_id)
  const usable = channels.filter((c) => senderState(c) === "ready" || c.id === d.channel_id)
  const missing = query.data && !channels.some((c) => senderState(c) === "ready")
  const broken = current && senderState(current) !== "ready"
  const rate = current?.email?.broadcast_rate
  return (
    <>
      {channels.length > 0 && (
        <Field>
          <FieldLabel htmlFor="broadcast-channel">
            <Trans>Sends from</Trans>
          </FieldLabel>
          <PickSelect
            id="broadcast-channel"
            value={d.channel_id || NONE}
            disabled={locked("channel")}
            options={[
              [NONE, t`No channel yet`],
              ...usable.map((c): [string, string] => {
                const state = senderState(c)
                return [c.id, [c.name, addressOf(c), state !== "ready" && text[state]].filter(Boolean).join(" · ")]
              }),
            ]}
            onChange={(id) => {
              const channel_id = id === NONE ? "" : id
              set({ channel_id }, { channel_id: channel_id || null }, 0)
            }}
          />
          {current && !broken && (
            <FieldDescription>
              {current.email?.broadcast_smtp ? (
                <Trans>through its own broadcast account</Trans>
              ) : (
                <Trans>through the support account</Trans>
              )}
              {rate !== undefined && ` · ${t`${rate} mails a second`}`}
            </FieldDescription>
          )}
        </Field>
      )}
      {(missing || broken) && (
        <Alert>
          <AlertDescription>
            {channels.length === 0 ? (
              <Trans>This inbox has no e-mail channel. Add one with an SMTP account to send broadcasts.</Trans>
            ) : (
              <Trans>
                A broadcast goes out through an e-mail channel with an SMTP account, ideally a separate one for
                broadcasts so complaints never reach your support mail.
              </Trans>
            )}
          </AlertDescription>
          <AlertAction>
            <LinkButton variant="outline" size="sm" to={`/settings/inboxes/${b.inbox_id}`}>
              <Trans>Open the inbox settings</Trans>
            </LinkButton>
          </AlertAction>
        </Alert>
      )}
    </>
  )
}

export function SenderPart({ edit }: { edit: Editing }) {
  return (
    <Part
      title={<Trans>Sender</Trans>}
      text={
        <Trans>
          A broadcast goes from an e-mail channel with an SMTP account. A channel of its own for broadcasts keeps
          complaints away from your support mail.
        </Trans>
      }
    >
      <FieldGroup id="broadcast-sender">
        <SenderField edit={edit} />
      </FieldGroup>
    </Part>
  )
}
