import { Trans } from "@lingui/react/macro"

import { KeyValues } from "@/components/SettingsBlocks"
import { Card } from "@/components/SettingsCard"

export function FactsCard({ rows }: { rows: [React.ReactNode, React.ReactNode][] }) {
  return (
    <Card
      title={<Trans>Settings</Trans>}
      foot={
        <p>
          <Trans>Owners and admins change this setting.</Trans>
        </p>
      }
    >
      <KeyValues rows={rows} />
    </Card>
  )
}
