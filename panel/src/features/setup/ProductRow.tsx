import { useLingui } from "@lingui/react/macro"

import { DoneRow } from "@/features/setup/SetupFrame"
import type { InboxMode, InboxPurpose } from "@/lib/api"
import { useEnumText } from "@/lib/enums"

export function ProductRow({
  name,
  color,
  purpose,
  mode,
  action,
}: {
  name: string
  color: string
  purpose: InboxPurpose
  mode: InboxMode
  action?: React.ReactNode
}) {
  const { t } = useLingui()
  const text = useEnumText()
  return (
    <DoneRow
      icon={
        <span
          aria-hidden
          className="grid size-7 shrink-0 place-items-center rounded-md text-sm font-medium"
          style={{ background: `color-mix(in oklab, ${color} 20%, var(--background))`, color }}
        >
          {[...name][0]?.toLocaleUpperCase()}
        </span>
      }
      title={name}
      text={[purpose === "mail" ? t`Team mail` : t`Support`, ...(purpose === "mail" ? [] : [text.mode[mode]])].join(
        " · "
      )}
      action={action}
    />
  )
}
