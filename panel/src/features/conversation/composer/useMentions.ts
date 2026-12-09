import { plural } from "@lingui/core/macro"
import { useLingui } from "@lingui/react/macro"

import { firstName } from "@/features/conversation/firstName"
import { expandMentions, type Mentioned } from "@/features/conversation/composer/mentions"
import { useCurrent } from "@/features/conversation/current"
import { useSession } from "@/lib/session"
import { memberName, useAssignableMembers, useMemberMap, useTeams } from "@/lib/workspace"

export function useMentions(body: string, picked: Mentioned[], enabled: boolean) {
  const { t, i18n } = useLingui()
  const { c } = useCurrent()
  const me = useSession().membership.member_id
  const teams = useTeams().data ?? []
  const assignable = useAssignableMembers(c.inbox_id)
  const members = useMemberMap()
  if (!enabled) return { ids: [], notice: "" }
  const visible = new Set(assignable.map((m) => m.id))
  const { ids, teams: expanded, empty } = expandMentions({ body, picked, teams, visible, me })
  const n = ids.length
  const names = new Intl.ListFormat(i18n.locale, { type: "conjunction" }).format(
    ids.map((id) => {
      const m = members.get(id)
      return firstName(m ? memberName(m) : (picked.find((x) => x.id === id)?.label ?? ""))
    })
  )
  const handles = new Intl.ListFormat(i18n.locale, { type: "conjunction" }).format(empty.map((h) => `@${h}`))
  const parts = [
    n === 0
      ? ""
      : expanded
        ? plural(n, { one: "# person will be notified", other: "# people will be notified" })
        : t`${names} will be notified`,
    empty.length > 0 ? t`Nobody in ${handles} sees this inbox, so no one there is notified.` : "",
  ]
  return { ids, notice: parts.filter(Boolean).join(" ") }
}
