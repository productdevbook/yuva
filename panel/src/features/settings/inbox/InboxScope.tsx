import { Trans, useLingui } from "@lingui/react/macro"

import { ManyField } from "@/features/settings/inputs"
import { isSupport, useInboxes } from "@/lib/workspace"

export function useScopeInboxes() {
  return (useInboxes().data ?? []).filter(isSupport)
}

export function useScopeText() {
  const { t, i18n } = useLingui()
  const inboxes = useScopeInboxes()
  return (ids: string[]) => {
    if (ids.length === 0) return t`Every inbox`
    const names = ids.map((id) => inboxes.find((i) => i.id === id)?.name).filter((n) => n !== undefined)
    return new Intl.ListFormat(i18n.locale, { type: "conjunction" }).format(names)
  }
}

export function InboxScopeField({
  id,
  value,
  onChange,
  hint,
  disabled,
}: {
  id: string
  value: string[]
  onChange: (ids: string[]) => void
  hint: React.ReactNode
  disabled?: boolean
}) {
  const inboxes = useScopeInboxes()
  if (inboxes.length < 2 && value.length === 0) return null
  return (
    <ManyField
      id={id}
      label={<Trans>Inboxes</Trans>}
      hint={hint}
      disabled={disabled}
      value={value}
      options={inboxes.map((i) => [i.id, i.name] as const)}
      onChange={onChange}
    />
  )
}
