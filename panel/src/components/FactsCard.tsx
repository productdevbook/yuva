import { Trans } from "@lingui/react/macro"

import { KeyValues } from "@/components/SettingsBlocks"
import { Card } from "@/components/SettingsCard"

export type FactRow = [React.ReactNode, React.ReactNode]

export function LongValue({ children }: { children: string }) {
  return (
    <span className="wrap-anywhere whitespace-pre-wrap" dir="auto">
      {children || "–"}
    </span>
  )
}

export function ColorValue({ color }: { color: string }) {
  return (
    <span className="flex items-center gap-1.5" dir="ltr">
      <span aria-hidden className="size-3 rounded-full border" style={{ background: color }} />
      {color}
    </span>
  )
}

export function OwnersChange() {
  return (
    <p>
      <Trans>Owners and admins change this setting.</Trans>
    </p>
  )
}

export function FactsCard({
  title = <Trans>Settings</Trans>,
  text,
  rows,
  preview,
  children,
}: {
  title?: React.ReactNode
  text?: React.ReactNode
  rows?: FactRow[]
  preview?: React.ReactNode
  children?: React.ReactNode
}) {
  return (
    <Card title={title} text={text} preview={preview} foot={<OwnersChange />}>
      {children}
      {rows && <KeyValues rows={rows} />}
    </Card>
  )
}
