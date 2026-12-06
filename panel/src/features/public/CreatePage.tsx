import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { PickSelect } from "@/components/PickSelect"
import { Input } from "@/components/ui/input"
import { LinkField, LinkForm } from "@/features/linking/LinkForm"
import { usePublicError } from "@/features/public/errors"
import { slugify, validSlug } from "@/features/public/slug"
import type { Inbox } from "@/lib/api"

export type NewPage = { inbox_id: string; name: string; slug: string }

export function CreatePage({
  title,
  description,
  inboxes,
  busy,
  error,
  ready = () => true,
  extra,
  onCreate,
  onClose,
}: {
  title: React.ReactNode
  description: React.ReactNode
  inboxes: Inbox[]
  busy: boolean
  error: unknown
  ready?: (inboxId: string) => boolean
  extra?: (inboxId: string) => React.ReactNode
  onCreate: (page: NewPage) => void
  onClose: () => void
}) {
  const { t } = useLingui()
  const errorText = usePublicError()
  const [inboxId, setInboxId] = useState(inboxes[0]?.id ?? "")
  const product = inboxes.find((i) => i.id === inboxId)?.name ?? ""
  const [typedName, setName] = useState<string>()
  const [typedSlug, setSlug] = useState<string>()
  const name = typedName ?? product
  const slug = typedSlug ?? slugify(name)
  return (
    <LinkForm
      title={title}
      description={description}
      submit={<Trans>Create</Trans>}
      busy={busy}
      ready={!!inboxId && !!name.trim() && validSlug(slug) && ready(inboxId)}
      error={errorText(error)}
      onSubmit={() => onCreate({ inbox_id: inboxId, name: name.trim(), slug })}
      onClose={onClose}
    >
      {inboxes.length > 1 && (
        <LinkField id="new-page-product" label={<Trans>Product</Trans>}>
          <PickSelect
            id="new-page-product"
            label={t`Product`}
            value={inboxId}
            options={inboxes.map((i) => [i.id, i.name])}
            onChange={setInboxId}
          />
        </LinkField>
      )}
      <LinkField id="new-page-name" label={<Trans>Name</Trans>}>
        <Input id="new-page-name" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
      </LinkField>
      <LinkField
        id="new-page-slug"
        label={<Trans>Address</Trans>}
        hint={<Trans>3 to 48 letters, numbers and hyphens. It is unique on this server.</Trans>}
      >
        <Input
          id="new-page-slug"
          dir="ltr"
          maxLength={48}
          value={slug}
          spellCheck={false}
          autoCapitalize="none"
          onChange={(e) => setSlug(e.target.value.toLowerCase())}
        />
      </LinkField>
      {extra?.(inboxId)}
    </LinkForm>
  )
}
