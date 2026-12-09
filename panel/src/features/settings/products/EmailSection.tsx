import { Trans } from "@lingui/react/macro"
import { useState } from "react"

import { SaveCard } from "@/components/SettingsCard"
import { Note } from "@/features/settings/Note"
import { useLatestChannel, usePatchChannel } from "@/features/settings/products/channelQueries"
import {
  emailErrorField,
  emailForm,
  emailInput,
  useEmailFieldErrors,
  type EmailField,
  type EmailForm,
} from "@/features/settings/products/emailForm"
import { ApiError, type Channel } from "@/lib/api"

export type EmailProps = {
  f: EmailForm
  set: (patch: Partial<EmailForm>) => void
  error: (field: EmailField) => React.ReactNode
}

function domainOf(f: EmailForm) {
  const address = f.fromAddress.trim() || f.address.trim()
  return address.slice(address.lastIndexOf("@") + 1).toLowerCase()
}

export function EmailSection({
  channel,
  id,
  title,
  text,
  note,
  after,
  preview,
  children,
}: {
  channel: Channel
  id: string
  title: React.ReactNode
  text?: React.ReactNode
  note?: React.ReactNode
  after?: React.ReactNode
  preview?: (f: EmailForm) => React.ReactNode
  children: (p: EmailProps) => React.ReactNode
}) {
  const patch = usePatchChannel(channel)
  const latest = useLatestChannel(channel)
  const fieldErrors = useEmailFieldErrors()
  const [draft, setDraft] = useState<Partial<EmailForm>>({})
  const base = emailForm(channel.email)
  const f: EmailForm = { ...base, ...draft }
  const changed = (Object.keys(draft) as (keyof EmailForm)[]).some((k) => draft[k] !== base[k])
  const bad = emailErrorField(patch.error)
  const taken = patch.error instanceof ApiError && patch.error.code === "email_address_taken"
  const error = (field: EmailField) =>
    bad !== field ? undefined : taken ? (
      <Trans>Another channel already receives mail at this address.</Trans>
    ) : (
      fieldErrors[field]
    )
  return (
    <SaveCard
      id={id}
      title={title}
      text={text}
      note={note}
      changed={changed}
      saving={patch.isPending}
      error={bad ? null : patch.error}
      onCancel={() => {
        patch.reset()
        setDraft({})
      }}
      onSave={() =>
        patch.mutate(
          { email: emailInput({ ...emailForm(latest().email), ...draft }) },
          { onSuccess: () => setDraft({}) }
        )
      }
      after={after}
      preview={preview?.(f)}
    >
      {children({
        f,
        error,
        set: (p) => {
          patch.reset()
          setDraft((d) => ({ ...d, ...p }))
        },
      })}
      {channel.email?.dkim?.enabled && domainOf(f) !== domainOf(base) && (
        <Note>
          <Trans>
            Changing the sending domain turns DKIM signing off until you enable it again for the new domain.
          </Trans>
        </Note>
      )}
    </SaveCard>
  )
}
