import { useLingui } from "@lingui/react/macro"

import type { Member, MessageAuthor } from "@/lib/api"
import { memberName, useMemberMap } from "@/lib/workspace"

export function useAuthorLabel() {
  const { t } = useLingui()
  const members = useMemberMap()
  return (a: MessageAuthor) => {
    const member: Member | undefined = a.member_id ? members.get(a.member_id) : undefined
    const name =
      a.type === "bot"
        ? a.name || t`Bot`
        : a.type === "member"
          ? member
            ? memberName(member)
            : t`Deleted member`
          : a.name || t`Contact`
    const via = a.via
    return via ? t`${name} via ${via}` : name
  }
}
