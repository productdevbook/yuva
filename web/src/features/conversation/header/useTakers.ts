import { useSession } from "@/lib/session"
import { useAssignableMembers, useTeams } from "@/lib/workspace"

const rank = (m: { online: boolean; availability: string }) =>
  m.online && m.availability === "auto" ? 0 : m.availability === "away" ? 2 : 1

function useInboxTeams(inboxId: string) {
  return (useTeams().data ?? []).filter((team) => team.inbox_ids.includes(inboxId))
}

export function useTakers(inboxId: string) {
  const me = useSession().membership.member_id
  const people = useAssignableMembers(inboxId)
    .filter((m) => m.id !== me)
    .toSorted((a, b) => rank(a) - rank(b))
  const teams = useInboxTeams(inboxId)
  return { people, teams, any: people.length > 0 || teams.length > 0 }
}
