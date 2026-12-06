import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Trash2Icon, UsersIcon } from "lucide-react"
import { useRef } from "react"

import { useShell } from "@/app/shell"
import { ErrorLine, useConfirm } from "@/components/common"
import { DetailLayout } from "@/components/common/DetailLayout"
import { EmptyView } from "@/components/common/EmptyView"
import { ListDetail } from "@/components/common/ListDetail"
import { ListPager } from "@/components/common/ListPager"
import { ListRow } from "@/components/common/ListRow"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { PreviewBar } from "@/components/common/PreviewBar"
import { SettingsGroup, SettingsRow } from "@/components/common/SettingsGroup"
import { SHORTCUTS } from "@/components/common/shortcuts"
import { Button } from "@/components/ui/button"
import { TeamEditor } from "@/features/settings/teams/TeamEditor"
import { useListCursor } from "@/features/inbox/listCursor"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { TeamFrame, type TeamHead } from "@/features/team/TeamFrame"
import { useIsPhone } from "@/hooks/use-media-query"
import { api, unwrap, type AssignmentMode, type Team } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { useInboxes, useMembers, useTeams } from "@/lib/workspace"

function TeamFacts({ team }: { team: Team }) {
  const { t } = useLingui()
  const members = new Map((useMembers().data ?? []).map((m) => [m.id, m]))
  const inboxes = new Map((useInboxes().data ?? []).map((i) => [i.id, i]))
  const modes: Record<AssignmentMode, string> = {
    off: t`Off`,
    round_robin: t`Round robin`,
    least_open: t`Fewest open conversations`,
  }
  const who = team.member_ids
    .map((id) => members.get(id))
    .map((m) => (m ? m.name || m.email : ""))
    .filter(Boolean)
  const where = team.inbox_ids.map((id) => inboxes.get(id)?.name).filter(Boolean)
  return (
    <SettingsGroup title={team.name} description={team.description || undefined} flush testId="team-facts">
      <SettingsRow title={<Trans>Members</Trans>} description={who.length > 0 ? who.join(", ") : "–"} />
      <SettingsRow title={<Trans>Inbox access</Trans>} description={where.length > 0 ? where.join(", ") : "–"} />
      <SettingsRow title={<Trans>Automatic assignment</Trans>} description={modes[team.assignment_mode]} />
    </SettingsGroup>
  )
}

function TeamFace() {
  return (
    <span
      aria-hidden
      className="grid size-6.5 shrink-0 place-items-center rounded-full bg-raise text-muted-foreground [&_svg]:size-3.5"
    >
      <UsersIcon />
    </span>
  )
}

export function TeamsView({
  editing,
  setEditing,
  head,
}: {
  editing: string | "new" | null
  setEditing: (id: string | "new" | null) => void
  head: TeamHead
}) {
  const { t } = useLingui()
  const qc = useQueryClient()
  const phone = useIsPhone()
  const { openShortcuts } = useShell()
  const { workspaceId: ws, canManage } = useSession()
  const teams = useTeams()
  const members = new Map((useMembers().data ?? []).map((m) => [m.id, m]))
  const inboxes = new Map((useInboxes().data ?? []).map((i) => [i.id, i]))
  const [confirm, confirmDialog] = useConfirm()
  const listRef = useRef<HTMLDivElement>(null)
  const remove = useMutation({
    mutationFn: (id: string) => unwrap(api.DELETE("/v1/teams/{teamId}", { params: { path: { teamId: id } } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.teams(ws) }),
  })
  const modes: Record<AssignmentMode, string> = {
    off: t`Off`,
    round_robin: t`Round robin`,
    least_open: t`Fewest open conversations`,
  }
  const items = teams.data ?? []
  const ask = (team: Team) => {
    const name = team.name
    confirm({
      title: <Trans>Delete the team {name}?</Trans>,
      description: (
        <Trans>
          Its members lose the inbox access the team gave them, and its conversations lose the team but keep their
          assignee.
        </Trans>
      ),
      confirm: <Trans>Delete</Trans>,
      run: () => {
        if (editing === team.id) setEditing(null)
        remove.mutate(team.id)
      },
    })
  }
  const current = editing && editing !== "new" ? items.find((x) => x.id === editing) : undefined
  const browsing = !editing
  const { cursorId, step } = useListCursor(items, current?.id ?? null, setEditing, true, listRef, browsing, browsing)
  useHotkeys({ Escape: () => setEditing(null) }, !!editing && phone)

  const list = (
    <>
      <section
        ref={listRef}
        aria-label={t`Teams`}
        className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto"
        data-testid="teams-page"
      >
        <p className="m-0 px-4 py-3 text-small text-muted-foreground phone:px-3">
          <Trans>A team gives its members the inboxes it covers</Trans>
        </p>
        <ul
          className="m-0 flex list-none flex-col border-t border-hairline p-0"
          aria-busy={teams.isPending}
          data-testid="teams-list"
        >
          {teams.isPending ? (
            <ListSkeleton rows={2} />
          ) : (
            items.map((team) => {
              const who = team.member_ids
                .map((id) => members.get(id))
                .map((m) => (m ? m.name || m.email : ""))
                .filter(Boolean)
              const where = team.inbox_ids.map((id) => inboxes.get(id)?.name).filter(Boolean)
              return (
                <ListRow
                  key={team.id}
                  variant="queue"
                  onClick={() => setEditing(team.id)}
                  current={editing === team.id}
                  cursor={cursorId === team.id}
                  rowId={team.id}
                  icon={<TeamFace />}
                  sender={team.name}
                  title={
                    <>
                      <Plural value={team.member_ids.length} one="# member" other="# members" />
                      {" · "}
                      <Plural value={team.inbox_ids.length} one="# inbox" other="# inboxes" />
                    </>
                  }
                  secondary={
                    <span title={[who.join(", "), where.join(", ")].filter(Boolean).join(" · ")}>
                      {team.description || modes[team.assignment_mode]}
                    </span>
                  }
                  testId="team-row"
                />
              )
            })
          )}
        </ul>
        {!teams.isPending && items.length === 0 && (
          <EmptyView
            testId="teams-empty"
            icon={<UsersIcon aria-hidden className="size-6.5 text-faint" />}
            title={<Trans>No teams yet</Trans>}
            text={
              <Trans>Group members, such as billing or support, and give the group its inboxes in one place.</Trans>
            }
          />
        )}
        <ErrorLine error={teams.error ?? remove.error} className="px-4 py-2" />
      </section>
    </>
  )

  const at = current ? items.findIndex((x) => x.id === current.id) : -1
  const detail = editing && (
    <DetailLayout
      key={editing}
      header={
        phone ? undefined : (
          <PreviewBar
            pager={
              current && (
                <ListPager
                  variant="compact"
                  at={at}
                  total={items.length}
                  place={t`Teams`}
                  onPrevious={() => step(-1)}
                  onNext={() => step(1)}
                  previousLabel={t`Previous team (${SHORTCUTS.previous})`}
                  nextLabel={t`Next team (${SHORTCUTS.next})`}
                />
              )
            }
            onShortcuts={openShortcuts}
            testId="detail-header"
          >
            {current && canManage && (
              <Button variant="plain-bad" size="bar" onClick={() => ask(current)} data-testid="team-delete">
                <Trash2Icon aria-hidden />
                <Trans>Delete</Trans>
              </Button>
            )}
          </PreviewBar>
        )
      }
      testId="team-detail"
    >
      {canManage ? (
        <TeamEditor teamId={editing === "new" ? null : editing} onSaved={setEditing} onClose={() => setEditing(null)} />
      ) : (
        current && <TeamFacts team={current} />
      )}
    </DetailLayout>
  )

  return (
    <TeamFrame head={head} open={!!editing}>
      <ListDetail
        size="queue"
        open={!!editing}
        back={{ label: t`Teams`, onClick: () => setEditing(null) }}
        list={list}
        detail={detail}
        listEmpty={!teams.isPending && items.length === 0}
        first={teams.isPending ? undefined : items[0]?.id}
        onOpenFirst={setEditing}
        empty={
          <EmptyView
            className="flex-1"
            icon={<UsersIcon aria-hidden className="size-6.5 text-faint" />}
            title={t`No team open`}
            text={canManage ? t`Pick a team from the list to change its members and inboxes.` : undefined}
            testId="detail-empty"
          />
        }
        testId="teams"
      />
      {confirmDialog}
    </TeamFrame>
  )
}
