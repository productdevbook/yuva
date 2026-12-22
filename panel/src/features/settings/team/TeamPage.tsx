import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { PlusIcon, UsersIcon } from "lucide-react"
import { useState } from "react"
import { useRoute, useRouter } from "@hamur/adapter-react"

import { EmptyPage } from "@/components/EmptyPage"
import { PersonAvatar } from "@/components/PersonAvatar"
import { ProductMark } from "@/components/ProductMark"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { LinkForm } from "@/features/linking/LinkForm"
import { capValid } from "@/features/settings/AssignmentFields"
import { DangerCard, SaveCard } from "@/components/SettingsCard"
import { Handle } from "@/features/settings/team/TeamHandle"
import { useSaveTeam } from "@/features/settings/team/queries"
import { Lead, Optional, RadioList } from "@/components/SettingsBlocks"
import { TextField } from "@/features/settings/inputs"
import { Loaded } from "@/features/settings/Loaded"
import { useChange } from "@/features/settings/queries"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { FactsCard } from "@/components/FactsCard"
import { ListCard } from "@/components/ListCard"
import { ApiError, api, unwrap, type AssignmentMode, type Team } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { formatDate } from "@/lib/format"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { memberName, useInboxes, useMembers, useTeams } from "@/lib/workspace"

function General({ team }: { team: Team }) {
  const teams = useTeams().data ?? []
  const save = useSaveTeam(team)
  const [name, setName] = useState(team.name)
  const [description, setDescription] = useState(team.description)
  const [touched, setTouched] = useState(false)
  const n = name.trim()
  const taken = teams.some((x) => x.id !== team.id && x.name.toLocaleLowerCase() === n.toLocaleLowerCase())
  const conflict = save.error instanceof ApiError && save.error.status === 409
  return (
    <SaveCard
      title={<Trans>Name and description</Trans>}
      text={<Trans>Used in assignment and filters; the description shows under the name in the team list.</Trans>}
      changed={n !== team.name || description.trim() !== team.description}
      ready={!!n && !taken}
      saving={save.isPending}
      error={conflict ? undefined : save.error}
      onSave={() => save.mutate({ name: n, description: description.trim() })}
    >
      <TextField
        id="team-name"
        label={<Trans>Name</Trans>}
        hint={<Trans>Unique in the workspace; up to 64 characters.</Trans>}
        error={((touched && taken) || conflict) && <Trans>There is already a team with this name.</Trans>}
        maxLength={64}
        className="max-w-[400px]"
        value={name}
        onBlur={() => setTouched(true)}
        onChange={setName}
      />
      <TextField
        id="team-description"
        label={
          <>
            <Trans>Description</Trans> <Optional />
          </>
        }
        hint={<Trans>Up to 500 characters.</Trans>}
        maxLength={500}
        value={description}
        onChange={setDescription}
      />
    </SaveCard>
  )
}

function Assignment({ team }: { team: Team }) {
  const { t } = useLingui()
  const save = useSaveTeam(team)
  const [mode, setMode] = useState(team.assignment_mode)
  const saved = team.assignment_cap ? String(team.assignment_cap) : ""
  const [cap, setCap] = useState(saved)
  const [touched, setTouched] = useState(false)
  const bad = !capValid(cap)
  return (
    <SaveCard
      title={<Trans>Automatic assignment</Trans>}
      text={<Trans>Who gets a conversation given to the team without a member.</Trans>}
      note={<Trans>From 1 to 500, or empty for no limit. Assigning by hand ignores these settings.</Trans>}
      changed={mode !== team.assignment_mode || cap !== saved}
      ready={!bad}
      saving={save.isPending}
      error={save.error}
      onSave={() => save.mutate({ assignment_mode: mode, assignment_cap: cap === "" ? null : Number(cap) })}
    >
      <RadioList<AssignmentMode>
        id="team-assignment"
        label={t`Automatic assignment`}
        value={mode}
        onChange={setMode}
        options={[
          { value: "off", title: t`Off`, hint: t`Conversations wait unassigned; a team member takes one.` },
          {
            value: "round_robin",
            title: t`Round robin`,
            hint: t`The member who waited longest since their last conversation gets it.`,
          },
          {
            value: "least_open",
            title: t`Fewest open conversations`,
            hint: t`On a tie, the member who waited longest gets it.`,
          },
        ]}
      />
      <div className="flex flex-col gap-1">
        <label htmlFor="team-cap" className="text-[13px] font-medium">
          <Trans>Most open conversations per member</Trans> <Optional />
        </label>
        <Input
          id="team-cap"
          type="number"
          inputMode="numeric"
          min={1}
          max={500}
          placeholder={t`No limit`}
          className="max-w-32"
          aria-invalid={(touched && bad) || undefined}
          value={cap}
          onBlur={() => setTouched(true)}
          onChange={(e) => setCap(e.target.value)}
        />
        <p className={touched && bad ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
          {touched && bad ? (
            <Trans>Enter a whole number from 1 to 500, or leave it empty.</Trans>
          ) : (
            <Trans>A member at this number gets no new ones; open conversations count across the workspace.</Trans>
          )}
        </p>
      </div>
    </SaveCard>
  )
}

function TeamFacts({ team }: { team: Team }) {
  const { t } = useLingui()
  const modes: Record<AssignmentMode, string> = {
    off: t`Off`,
    round_robin: t`Round robin`,
    least_open: t`Fewest open conversations`,
  }
  return (
    <FactsCard
      rows={[
        [t`Name`, <bdi key="name">{team.name}</bdi>],
        [t`Description`, <bdi key="description">{team.description || "–"}</bdi>],
        [t`Handle`, team.handle ? `@${team.handle}` : "–"],
        [t`Automatic assignment`, modes[team.assignment_mode]],
        [t`Most open conversations per member`, team.assignment_cap ?? t`No limit`],
      ]}
    />
  )
}

type Adding = "members" | "inboxes" | null

function Access({
  team,
  editable,
  adding,
  setAdding,
}: {
  team: Team
  editable: boolean
  adding: Adding
  setAdding: (a: Adding) => void
}) {
  const { t } = useLingui()
  const text = useEnumText()
  const { workspaceId: ws } = useSession()
  const members = useMembers().data ?? []
  const inboxes = useInboxes().data ?? []
  const change = useChange(async ({ kind, ids, on }: { kind: "members" | "inboxes"; ids: string[]; on: boolean }) => {
    for (const id of ids) {
      if (kind === "members") {
        const member = { params: { path: { teamId: team.id, memberId: id } } }
        await unwrap(
          on
            ? api.PUT("/v1/teams/{teamId}/members/{memberId}", member)
            : api.DELETE("/v1/teams/{teamId}/members/{memberId}", member)
        )
      } else {
        const inbox = { params: { path: { teamId: team.id, inboxId: id } } }
        await unwrap(
          on
            ? api.PUT("/v1/teams/{teamId}/inboxes/{inboxId}", inbox)
            : api.DELETE("/v1/teams/{teamId}/inboxes/{inboxId}", inbox)
        )
      }
    }
  }, keys.teams(ws))
  const inTeam = members.filter((m) => team.member_ids.includes(m.id))
  const outside = members.filter((m) => !team.member_ids.includes(m.id))
  const granted = inboxes.filter((i) => team.inbox_ids.includes(i.id))
  const closed = inboxes.filter((i) => !team.inbox_ids.includes(i.id))
  const names = (xs: { name: string }[]) =>
    xs.length > 2
      ? t`${xs.length} others`
      : new Intl.ListFormat(undefined, { type: "conjunction" }).format(xs.map((x) => x.name))
  const run = (kind: "members" | "inboxes", ids: string[], on: boolean) =>
    change.mutate({ kind, ids, on }, { onSuccess: () => setAdding(null) })
  return (
    <>
      <ListCard
        title={<Trans>Members</Trans>}
        text={
          <Trans>They see the conversations in the team’s inboxes; conversations given to the team go to them.</Trans>
        }
        note={<Trans>Adding and removing take effect at once; a team has at most 500 members.</Trans>}
        addLabel={t`Add member`}
        editable={editable}
        busy={change.isPending}
        error={change.error}
        adding={adding === "members"}
        onAdding={(on) => setAdding(on ? "members" : null)}
        outside={
          outside.length > 0 && <Trans>{names(outside.map((m) => ({ name: memberName(m) })))} not in the team</Trans>
        }
        items={inTeam.map((m) => ({
          id: m.id,
          name: memberName(m),
          icon: <PersonAvatar name={memberName(m)} size="sm" />,
          end: <span className="text-muted-foreground max-sm:hidden">{text.role[m.role]}</span>,
        }))}
        choices={outside.map((m) => ({ id: m.id, name: memberName(m), text: text.role[m.role] }))}
        onAdd={(ids) => run("members", ids, true)}
        onRemove={(id) => run("members", [id], false)}
      />
      <ListCard
        title={<Trans>Inboxes</Trans>}
        text={<Trans>The team’s members see the conversations of these inboxes.</Trans>}
        note={<Trans>Adding and removing take effect at once; a team sees at most 100 inboxes.</Trans>}
        addLabel={t`Add inbox`}
        editable={editable}
        busy={change.isPending}
        error={null}
        adding={adding === "inboxes"}
        onAdding={(on) => setAdding(on ? "inboxes" : null)}
        outside={closed.length > 0 && <Trans>{names(closed)} not open to this team</Trans>}
        items={granted.map((i) => ({ id: i.id, name: i.name, icon: <ProductMark inbox={i} /> }))}
        choices={closed.map((i) => ({ id: i.id, name: i.name }))}
        onAdd={(ids) => run("inboxes", ids, true)}
        onRemove={(id) => run("inboxes", [id], false)}
      />
    </>
  )
}

function DeleteTeam({ team, open, onOpen }: { team: Team; open: boolean; onOpen: (on: boolean) => void }) {
  const { replace } = useRouter()
  const { workspaceId: ws } = useSession()
  const remove = useChange(
    () => unwrap(api.DELETE("/v1/teams/{teamId}", { params: { path: { teamId: team.id } } })),
    keys.teams(ws)
  )
  const name = team.name
  return (
    <>
      <DangerCard
        title={<Trans>Delete team</Trans>}
        text={
          <Trans>
            Members lose the inbox access the team gave them; conversations given to the team lose it but keep their
            assignee.
          </Trans>
        }
        note={<Trans>This cannot be undone; the members and inboxes stay in the workspace.</Trans>}
        action={
          <Button variant="destructive" size="sm" onClick={() => onOpen(true)}>
            <Trans>Delete team…</Trans>
          </Button>
        }
      />
      {open && (
        <LinkForm
          title={<Trans>Delete {name}?</Trans>}
          description={
            <Trans>
              Its members lose the inbox access the team gave them, and its conversations lose the team but keep their
              assignee.
            </Trans>
          }
          submit={<Trans>Delete team</Trans>}
          destructive
          ready
          busy={remove.isPending}
          error={remove.error}
          onSubmit={() => remove.mutate(undefined, { onSuccess: () => void replace("/team/teams", { block: false }) })}
          onClose={() => onOpen(false)}
        >
          {null}
        </LinkForm>
      )}
    </>
  )
}

function Summary({ team }: { team: Team }) {
  const modes = {
    off: null,
    round_robin: <Trans>in turn</Trans>,
    least_open: <Trans>by fewest open conversations</Trans>,
  }
  const how = modes[team.assignment_mode]
  const cap = team.assignment_cap
  if (!how)
    return (
      <Lead>
        <Trans>Conversations given to the team and nobody else wait until a team member takes them.</Trans>
      </Lead>
    )
  return (
    <Lead>
      <Trans>
        Conversations given to the team and nobody else are assigned <b>{how}</b>
      </Trans>
      {cap ? (
        <>
          {" "}
          <Trans>
            to a member with <b>fewer than {cap}</b> open conversations.
          </Trans>
        </>
      ) : (
        "."
      )}
    </Lead>
  )
}

export function TeamPage() {
  const { teamId } = useRoute("team-teams-teamId").params
  const { i18n } = useLingui()
  const { canManage } = useSession()
  const teams = useTeams()
  const team = teams.data?.find((x) => x.id === teamId)
  const [deleting, setDeleting] = useState(false)
  const [adding, setAdding] = useState<Adding>(null)
  return (
    <SettingsPage
      part="teams"
      back={{ label: <Trans>Teams</Trans>, to: "/team/teams" }}
      title={team?.name ?? <Trans>Team</Trans>}
      icon={
        <span className="grid size-10 shrink-0 place-items-center rounded-[10px] bg-muted text-muted-foreground">
          <UsersIcon className="size-4" />
        </span>
      }
      intro={team && <Trans>Team · created {formatDate(team.created_at, i18n.locale)}</Trans>}
      meta={
        team && (
          <>
            <Badge variant="outline">
              <Plural value={team.member_ids.length} one="# member" other="# members" />
            </Badge>
            <Badge variant="outline">
              <Plural value={team.inbox_ids.length} one="# inbox" other="# inboxes" />
            </Badge>
          </>
        )
      }
      actions={
        team &&
        canManage && (
          <Button onClick={() => setAdding("members")}>
            <PlusIcon data-icon="inline-start" />
            <Trans>Add member</Trans>
          </Button>
        )
      }
      menu={
        team && canManage
          ? [{ label: <Trans>Delete team…</Trans>, danger: true, onSelect: () => setDeleting(true) }]
          : undefined
      }
    >
      <Loaded query={teams}>
        {() =>
          team ? (
            <>
              <Summary team={team} />
              {canManage ? (
                <>
                  <General key={`${team.name}|${team.description}`} team={team} />
                  <Handle key={team.handle ?? ""} team={team} />
                  <Assignment key={`${team.assignment_mode}|${team.assignment_cap}`} team={team} />
                </>
              ) : (
                <TeamFacts team={team} />
              )}
              <Access team={team} editable={canManage} adding={adding} setAdding={setAdding} />
              {canManage && <DeleteTeam team={team} open={deleting} onOpen={setDeleting} />}
            </>
          ) : (
            <EmptyPage title={<Trans>This team does not exist any more.</Trans>} />
          )
        }
      </Loaded>
    </SettingsPage>
  )
}
