import { Trans, useLingui } from "@lingui/react/macro"

import { RadioList } from "@/components/SettingsBlocks"
import type { AiAudience } from "@/lib/api"

export function AudienceField({
  id,
  value,
  onChange,
}: {
  id: string
  value: AiAudience | ""
  onChange: (value: AiAudience | "") => void
}) {
  const { t } = useLingui()
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-sm font-medium">
        <Trans>Who may be told</Trans>
      </p>
      <RadioList<AiAudience | "">
        id={id}
        label={t`Who may be told`}
        value={value}
        options={[
          {
            value: "customers",
            title: <Trans>Customers may be told</Trans>,
            hint: <Trans>The agent may repeat it to anyone who writes to you.</Trans>,
          },
          {
            value: "team",
            title: <Trans>Team only</Trans>,
            hint: <Trans>Used only in drafts that a member reads first.</Trans>,
          },
        ]}
        onChange={onChange}
      />
    </div>
  )
}
