import { Plural, Trans } from "@lingui/react/macro"

import { Field, FieldLabel } from "@/components/ui/field"
import { Switch } from "@/components/ui/switch"
import { useNoticeReach } from "@/features/status/monitorQueries"
import type { StatusPage } from "@/lib/api"

export function NotifyField({
  page,
  components,
  checked,
  onChange,
}: {
  page: StatusPage
  components: string[]
  checked: boolean
  onChange: (on: boolean) => void
}) {
  const enabled = page.email_subscribers.enabled && page.published
  const { data } = useNoticeReach(page.id, components, enabled)
  if (!enabled) return null
  return (
    <Field orientation="horizontal" className="w-auto">
      <Switch id="status-notify" checked={checked} onCheckedChange={onChange} />
      <FieldLabel htmlFor="status-notify">
        {data === undefined ? (
          <Trans>Notify subscribers</Trans>
        ) : (
          <Plural value={data} one="E-mail # subscriber" other="E-mail # subscribers" />
        )}
      </FieldLabel>
    </Field>
  )
}
