import { Trans } from "@lingui/react/macro"
import { useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { PanelDialog } from "@/components/PanelDialog"
import { SubmitRow } from "@/components/SubmitRow"
import { Input } from "@/components/ui/input"
import type { InboxAddress } from "@/features/inbox/address"
import type { Choice } from "@/features/inbox/filters/useChoices"

export function FilterDialog({ c, address, onClose }: { c: Choice; address: InboxAddress; onClose: () => void }) {
  const { navigate } = useRouter()
  const [value, setValue] = useState(address.params.get(c.key) ?? "")
  return (
    <PanelDialog title={c.label} onClose={onClose}>
      <form
        className="flex flex-col gap-6"
        onSubmit={(e) => {
          e.preventDefault()
          void navigate(address.href({ [c.key]: value.trim() || undefined }))
          onClose()
        }}
      >
        <Input
          name="filter-value"
          aria-label={c.label}
          type={c.input}
          step={c.input === "number" ? "any" : undefined}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          autoFocus
        />
        <SubmitRow submit={<Trans>Filter</Trans>} onCancel={onClose} />
      </form>
    </PanelDialog>
  )
}
