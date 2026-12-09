export type MentionTeam = { handle?: string; member_ids: string[] }
export type Mentioned = { id: string; label: string }

export function typedHandles(body: string) {
  return [...body.matchAll(/(?:^|\s)@([a-z0-9][a-z0-9_-]{1,31})(?![\w-])/gi)].map((m) => m[1].toLowerCase())
}

export function expandMentions({
  body,
  picked,
  teams,
  visible,
  me,
}: {
  body: string
  picked: Mentioned[]
  teams: MentionTeam[]
  visible: Set<string>
  me: string
}) {
  const ids = new Set(picked.filter((x) => body.includes(`@${x.label}`)).map((x) => x.id))
  const direct = ids.size
  const empty: string[] = []
  for (const handle of new Set(typedHandles(body))) {
    const team = teams.find((x) => x.handle?.toLowerCase() === handle)
    if (!team?.handle) continue
    const seeing = team.member_ids.filter((id) => id !== me && visible.has(id))
    if (seeing.length === 0) empty.push(team.handle)
    for (const id of seeing) ids.add(id)
  }
  return { ids: [...ids], teams: ids.size > direct || empty.length > 0, empty }
}
