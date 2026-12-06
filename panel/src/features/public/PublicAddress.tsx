import { Trans } from "@lingui/react/macro"

import { CopyText } from "@/components/CopyText"
import { SettingsPart } from "@/components/SettingsPart"

export function PublicAddress({ url, published }: { url: string; published: boolean }) {
  return (
    <SettingsPart
      title={<Trans>Public address</Trans>}
      text={!published && <Trans>The address answers “not found” until you publish the page.</Trans>}
    >
      <CopyText value={url} />
    </SettingsPart>
  )
}
