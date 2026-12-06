import { Trans, useLingui } from "@lingui/react/macro"

import { PickField, TextField } from "@/features/settings/inputs"
import type { AssignmentMode } from "@/lib/api"

const CAP_MAX = 500

export function capValid(cap: string) {
  if (cap === "") return true
  const n = Number(cap)
  return Number.isInteger(n) && n >= 1 && n <= CAP_MAX
}

export function useAssignmentModes(): [AssignmentMode, string][] {
  const { t } = useLingui()
  return [
    ["off", t`Off`],
    ["round_robin", t`Round robin`],
    ["least_open", t`Fewest open conversations`],
  ]
}

export function AssignmentFields({
  scope,
  mode,
  cap,
  disabled,
  onMode,
  onCap,
}: {
  scope: "inbox" | "team"
  mode: AssignmentMode
  cap: string
  disabled?: boolean
  onMode: (m: AssignmentMode) => void
  onCap: (c: string) => void
}) {
  const { t } = useLingui()
  const modes = useAssignmentModes()
  return (
    <>
      <PickField
        id={`${scope}-assignment-mode`}
        label={<Trans>Automatic assignment</Trans>}
        hint={
          scope === "team" ? (
            <Trans>Used for conversations given to this team without a member. Only team members are considered.</Trans>
          ) : (
            <Trans>
              Gives a conversation without an assignee to a teammate when it arrives or is reopened by the contact.
              Automation rules run first.
            </Trans>
          )
        }
        value={mode}
        options={modes}
        disabled={disabled}
        onChange={onMode}
      />
      {mode !== "off" && (
        <TextField
          id={`${scope}-assignment-cap`}
          label={<Trans>Most open conversations per member</Trans>}
          hint={
            <Trans>
              A member is eligible while they have access to the product (owners and admins only with a grant), have the
              panel or an app open, are set to Auto availability, the product is inside its business hours and they are
              under the limit. When nobody is eligible the conversation waits and goes to the first teammate who becomes
              available.
            </Trans>
          }
          error={
            !capValid(cap) && (
              <Trans>
                Between 1 and 500, counted across the workspace. Assigning by hand ignores it. Leave empty for no limit.
              </Trans>
            )
          }
          type="number"
          inputMode="numeric"
          min={1}
          max={CAP_MAX}
          placeholder={t`No limit`}
          disabled={disabled}
          value={cap}
          onChange={onCap}
        />
      )}
    </>
  )
}
