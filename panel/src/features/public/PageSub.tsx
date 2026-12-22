import { Trans } from "@lingui/react/macro"

import { Pill } from "@/components/Pill"

export function PageSub({
  name,
  published,
  children,
}: {
  name?: React.ReactNode
  published?: boolean
  children?: React.ReactNode
}) {
  return (
    <>
      <span dir="auto">
        {name}
        {name && children && " · "}
        {children}
      </span>
      {published === false && (
        <Pill tone="warn">
          <Trans>Not published</Trans>
        </Pill>
      )}
    </>
  )
}
