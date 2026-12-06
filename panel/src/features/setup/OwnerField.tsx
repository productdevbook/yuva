import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { RadioCards } from "@/components/RadioCards"
import { FieldLegend, FieldSet } from "@/components/ui/field"
import { PickField } from "@/features/settings/inputs"
import { useSession } from "@/lib/session"
import { memberName, useMembers } from "@/lib/workspace"

type Who = "team" | "me" | "member"

export function OwnerField({
  value,
  onChange,
}: {
  value: string | undefined
  onChange: (ownerMemberId: string | undefined) => void
}) {
  const { t } = useLingui()
  const { canManage, membership } = useSession()
  const me = membership.member_id
  const others = (useMembers().data ?? []).filter((m) => m.id !== me)
  const [who, setWho] = useState<Who>(value === undefined ? "team" : value === me ? "me" : "member")
  return (
    <>
      <FieldSet>
        <FieldLegend variant="label">
          <Trans>Who reads it?</Trans>
        </FieldLegend>
        <RadioCards<Who>
          id="owner"
          label={t`Who reads it?`}
          value={who}
          options={[
            ...(canManage
              ? [
                  {
                    value: "team" as const,
                    title: <Trans>Shared with the team</Trans>,
                    hint: <Trans>Everyone with access to the inbox reads it.</Trans>,
                  },
                ]
              : []),
            {
              value: "me",
              title: <Trans>Personal (only you)</Trans>,
              hint: <Trans>Nobody else reads it unless you let them. Owners and admins see only that it exists.</Trans>,
            },
            ...(canManage && others.length > 0
              ? [
                  {
                    value: "member" as const,
                    title: <Trans>Personal for a member</Trans>,
                    hint: <Trans>Only that member reads it. You see only that it exists.</Trans>,
                  },
                ]
              : []),
          ]}
          onChange={(next) => {
            setWho(next)
            onChange(next === "team" ? undefined : next === "me" ? me : "")
          }}
        />
      </FieldSet>
      {who === "member" && (
        <PickField
          id="owner-member"
          label={<Trans>Member</Trans>}
          placeholder={t`Pick a member`}
          value={value ?? ""}
          options={others.map((m) => [m.id, memberName(m)] as const)}
          onChange={onChange}
        />
      )}
    </>
  )
}
