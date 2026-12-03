import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query"
import { ArrowUpRightIcon, MailIcon, UserPlusIcon, UsersIcon } from "lucide-react"
import { useCallback, useRef, useState } from "react"
import { Link, useNavigate, useParams, useSearchParams } from "react-router"

import { useShell } from "@/app/shell"
import { byPresence, useMemberStatus } from "@/app/TeamMenu"
import { colorFor, ErrorLine, InboxMark, useConfirm } from "@/components/common"
import { autoOpen } from "@/components/common/autoOpen"
import { DetailLayout, DetailTitle } from "@/components/common/DetailLayout"
import { EmptyRow, EmptyView } from "@/components/common/EmptyView"
import { FormPage } from "@/components/common/FormPage"
import { ListDetail } from "@/components/common/ListDetail"
import { ListPager } from "@/components/common/ListPager"
import { ListRow } from "@/components/common/ListRow"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { ToneChip } from "@/components/common/ToneChip"
import { PreviewBar } from "@/components/common/PreviewBar"
import {
  PropertiesPanel,
  PropertyGroup,
  PropertyItem,
  PropertyRow,
  useDetailsPanel,
} from "@/components/common/PropertiesPanel"
import { RadioChoices } from "@/components/common/RadioChoices"
import { SettingsGroup, SettingsRow } from "@/components/common/SettingsGroup"
import { SHORTCUTS } from "@/components/common/ShortcutSheet"
import { formatDate, formatShort, initials, ROLES, useEnumText } from "@/components/common/text"
import { PageHeader, type PrimaryAction } from "@/components/shell/PageHeader"
import { ViewTabs, type ViewTab } from "@/components/shell/ViewTabs"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Skeleton } from "@/components/ui/skeleton"
import { rememberChip } from "@/features/inbox/ChatList"
import { useInboxFilter } from "@/features/inbox/inboxFilter"
import { useListCursor } from "@/features/inbox/listCursor"
import { useConversations, useCounts, useStats } from "@/features/inbox/queries"
import { MemberAddresses } from "@/features/team/MemberAddresses"
import { RemoveMemberDialog } from "@/features/team/RemoveMemberDialog"
import { LinkRow, Rows, RowText } from "@/components/common/FormParts"
import { TeamsView } from "@/features/settings/teams/TeamsPage"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useIsPhone } from "@/hooks/use-media-query"
import { useNow } from "@/hooks/use-now"
import { locales } from "@/i18n"
import {
  api,
  ApiError,
  unwrap,
  type ConversationListItem,
  type Invite,
  type Locale,
  type Member,
  type Role,
} from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"
import { useAllInboxes, useInboxes, useMembers, useTeams } from "@/lib/workspace"

type Presence = "here" | "away" | "offline"

function presenceOf(m: Member): Presence {
  return m.availability === "away" ? "away" : m.online ? "here" : "offline"
}

function PresenceFace({ m, className }: { m: Member; className?: string }) {
  const name = m.name || m.email
  const presence = presenceOf(m)
  return (
    <span
      aria-hidden
      className={cn(
        "relative grid size-8 shrink-0 place-items-center rounded-full text-tiny font-semibold text-white",
        className
      )}
      style={{ backgroundColor: colorFor(m.id) }}
    >
      {initials(name)}
      <span
        className={cn(
          "absolute -end-px -bottom-px size-2.5 rounded-full border-2 border-card",
          presence === "here" && "bg-success",
          presence === "away" && "bg-warning",
          presence === "offline" && "bg-faint/60"
        )}
      />
    </span>
  )
}

function useRoleHint() {
  const { t } = useLingui()
  return (role: Role) =>
    role === "owner"
      ? t`Owners can do everything, including billing and deleting the workspace.`
      : role === "admin"
        ? t`Admins see every inbox and manage products, channels and members.`
        : t`Agents see the inboxes they were given and answer in them.`
}

function RoleBadge({ role }: { role: Role }) {
  const text = useEnumText()
  return <ToneChip tone={role === "owner" ? "ok" : role === "admin" ? "warn" : "quiet"}>{text.role[role]}</ToneChip>
}

function RoleChoice({
  value,
  onChange,
  disabled,
  label,
}: {
  value: Role
  onChange: (r: Role) => void
  disabled: (r: Role) => boolean
  label: string
}) {
  const text = useEnumText()
  const hint = useRoleHint()
  return (
    <RadioChoices
      id="role"
      look="ruled"
      value={value}
      onChange={onChange}
      label={label}
      items={ROLES.map((r) => ({
        value: r,
        title: text.role[r],
        hint: hint(r),
        disabled: disabled(r),
        testId: `role-${r}`,
      }))}
    />
  )
}

function InviteForm() {
  const { t, i18n } = useLingui()
  const qc = useQueryClient()
  const text = useEnumText()
  const hint = useRoleHint()
  const { membership, workspaceId: ws } = useSession()
  const [email, setEmail] = useState("")
  const [role, setRole] = useState<Role>("agent")
  const [locale, setLocale] = useState<Locale>(i18n.locale === "tr" ? "tr" : "en")
  const [sent, setSent] = useState("")
  const create = useMutation({
    mutationFn: () => unwrap(api.POST("/v1/invites", { body: { email: email.trim(), role, locale } })),
    onSuccess: () => {
      setSent(email.trim())
      setEmail("")
      setRole("agent")
      void qc.invalidateQueries({ queryKey: keys.invites(ws) })
    },
  })
  const isOwner = membership.role === "owner"
  const clear = () => {
    setEmail("")
    setRole("agent")
    create.reset()
  }
  return (
    <FormPage
      inline
      title={<Trans>Invite a teammate</Trans>}
      submit={<Trans>Send invite</Trans>}
      cancel={<Trans>Clear</Trans>}
      onCancel={clear}
      onSubmit={() => create.mutate()}
      ready={!!email.trim()}
      busy={create.isPending}
      error={create.error}
      testId="invite-form"
    >
      <Field>
        <FieldLabel htmlFor="invite-email">
          <Trans>E-mail address</Trans>
        </FieldLabel>
        <Input
          id="invite-email"
          type="email"
          required
          autoFocus
          value={email}
          onChange={(e) => {
            setEmail(e.target.value)
            setSent("")
          }}
          placeholder={t`teammate@company.com`}
        />
        <FieldDescription aria-live="polite">
          {sent ? (
            <span className="text-success" data-testid="invite-sent">
              <Trans>Invite sent to {sent}.</Trans>
            </span>
          ) : (
            <Trans>We send a sign-in link that is valid for 7 days.</Trans>
          )}
        </FieldDescription>
      </Field>
      <Field>
        <FieldLabel htmlFor="invite-role">
          <Trans>Role</Trans>
        </FieldLabel>
        <NativeSelect
          id="invite-role"
          value={role}
          onChange={(e) => setRole(e.target.value as Role)}
          className="w-full"
          data-testid="invite-role"
        >
          {ROLES.map((r) => (
            <NativeSelectOption key={r} value={r} disabled={r === "owner" && !isOwner}>
              {text.role[r]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <FieldDescription>{hint(role)}</FieldDescription>
      </Field>
      <Field>
        <FieldLabel htmlFor="invite-locale">
          <Trans>Language of the invite</Trans>
        </FieldLabel>
        <NativeSelect
          id="invite-locale"
          value={locale}
          onChange={(e) => setLocale(e.target.value as Locale)}
          className="w-full"
        >
          {Object.entries(locales).map(([k, v]) => (
            <NativeSelectOption key={k} value={k}>
              {v}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
    </FormPage>
  )
}

function InviteFace() {
  return (
    <span
      aria-hidden
      className="grid size-6.5 shrink-0 place-items-center rounded-full bg-raise text-muted-foreground [&_svg]:size-3.5"
    >
      <MailIcon />
    </span>
  )
}

function useExpired(invite: Invite) {
  const now = useNow(60_000)
  return new Date(invite.expires_at).getTime() < now
}

function InviteState({ invite }: { invite: Invite }) {
  const { i18n } = useLingui()
  return useExpired(invite) ? (
    <ToneChip tone="bad">
      <Trans>Expired</Trans>
    </ToneChip>
  ) : (
    <span title={formatDate(invite.expires_at, i18n.locale)}>
      <ToneChip tone="info">
        <Trans>Pending</Trans>
      </ToneChip>
    </span>
  )
}

function InviteRow({
  invite,
  current,
  cursor,
  onOpen,
}: {
  invite: Invite
  current: boolean
  cursor: boolean
  onOpen: () => void
}) {
  const { i18n } = useLingui()
  const text = useEnumText()
  return (
    <ListRow
      variant="queue"
      onClick={onOpen}
      rowId={invite.id}
      current={current}
      cursor={cursor}
      icon={<InviteFace />}
      sender={<bdi>{invite.email}</bdi>}
      title={text.role[invite.role]}
      labels={<InviteState invite={invite} />}
      secondary={locales[invite.locale]}
      date={
        <time dateTime={invite.created_at} title={formatDate(invite.created_at, i18n.locale)}>
          {formatShort(invite.created_at, i18n.locale)}
        </time>
      }
      label={`${invite.email}, ${text.role[invite.role]}`}
      testId="invite-row"
    />
  )
}

function InviteDetail({ invite, onGone }: { invite: Invite; onGone: () => void }) {
  const { t } = useLingui()
  const qc = useQueryClient()
  const text = useEnumText()
  const { workspaceId: ws } = useSession()
  const [confirm, confirmDialog] = useConfirm()
  const refresh = () => qc.invalidateQueries({ queryKey: keys.invites(ws) })
  const resend = useMutation({
    mutationFn: () =>
      unwrap(api.POST("/v1/invites", { body: { email: invite.email, role: invite.role, locale: invite.locale } })),
    onSuccess: refresh,
  })
  const withdraw = useMutation({
    mutationFn: () => unwrap(api.DELETE("/v1/invites/{inviteId}", { params: { path: { inviteId: invite.id } } })),
    onSuccess: () => {
      onGone()
      void refresh()
    },
  })
  return (
    <div className="flex min-w-0 flex-col gap-6" data-testid="invite-page">
      <div className="flex items-start gap-3.5">
        <span
          aria-hidden
          className="grid size-12 shrink-0 place-items-center rounded-full bg-raise text-muted-foreground [&_svg]:size-5"
        >
          <MailIcon />
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <DetailTitle value={invite.email} className="truncate" testId="invite-email" />
          <p className="m-0 mt-0.5 truncate text-small text-muted-foreground">
            {text.role[invite.role]} · {locales[invite.locale]}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="line"
          size="bar"
          onClick={() => resend.mutate()}
          disabled={resend.isPending || resend.isSuccess}
          aria-label={t`Send the invite for ${invite.email} again`}
          data-testid="invite-resend"
        >
          {resend.isSuccess ? <Trans>Sent</Trans> : <Trans>Resend</Trans>}
        </Button>
        <Button
          variant="line-bad"
          size="bar"
          disabled={withdraw.isPending}
          onClick={() =>
            confirm({
              title: t`Withdraw the invite for ${invite.email}`,
              confirm: <Trans>Withdraw</Trans>,
              run: () => withdraw.mutate(),
            })
          }
          data-testid="invite-withdraw"
        >
          <Trans>Withdraw</Trans>
        </Button>
      </div>
      <ErrorLine error={resend.error ?? withdraw.error} />
      <p className="m-0 text-caption text-muted-foreground">
        <Trans>
          An invite is accepted when the person signs in with a code sent to that address. It expires after 7 days.
        </Trans>
      </p>
      {confirmDialog}
    </div>
  )
}

function InviteProperties({ invite }: { invite: Invite }) {
  const { t, i18n } = useLingui()
  const text = useEnumText()
  const expired = useExpired(invite)
  return (
    <PropertiesPanel label={t`Details`} look="ruled" docked={false}>
      <PropertyGroup title={t`Details`} testId="invite-info">
        <PropertyRow label={t`Role`} value={text.role[invite.role]} />
        <PropertyRow label={t`Language`} value={locales[invite.locale]} />
        <PropertyRow label={t`Status`} value={expired ? t`Expired` : t`Pending`} tone={expired ? "bad" : undefined} />
        <PropertyRow label={t`Sent`} value={formatDate(invite.created_at, i18n.locale)} />
        <PropertyRow label={t`Expires`} value={formatDate(invite.expires_at, i18n.locale)} />
      </PropertyGroup>
    </PropertiesPanel>
  )
}

function useInvites(enabled: boolean) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: keys.invites(ws),
    queryFn: () => unwrap(api.GET("/v1/invites")).then((r) => r.items),
    enabled,
  })
}

type Product = { id: string; name: string; color?: string }

function DetailSection({
  title,
  count,
  children,
}: {
  title: React.ReactNode
  count?: number
  children: React.ReactNode
}) {
  return (
    <SettingsGroup
      plain
      title={
        <span className="flex items-center gap-2">
          {title}
          {count !== undefined && <span className="font-normal text-muted-foreground tabular-nums">{count}</span>}
        </span>
      }
    >
      {children}
    </SettingsGroup>
  )
}

function AssignedRows({ items, pending }: { items: ConversationListItem[]; pending: boolean }) {
  const { t, i18n } = useLingui()
  const inboxes = useInboxes().data ?? []
  if (pending) return <Skeleton className="h-13 w-full" />
  if (items.length === 0)
    return (
      <EmptyRow>
        <Trans>No conversations here.</Trans>
      </EmptyRow>
    )
  return (
    <Rows className="border-y border-hairline" data-testid="member-conversations">
      {items.map((c) => {
        const inbox = inboxes.find((i) => i.id === c.inbox_id)
        const who = c.contact.name || c.contact.email
        return (
          <LinkRow
            key={c.id}
            to={`/conversations/${c.id}`}
            value={formatShort(c.last_activity_at, i18n.locale)}
            testId="member-conversation"
          >
            <RowText
              title={c.subject || c.last_message?.text || t`No subject`}
              detail={[who, inbox?.name].filter(Boolean).join(" · ") || undefined}
            />
          </LinkRow>
        )
      })}
    </Rows>
  )
}

function MemberDetail({ member: m }: { member: Member }) {
  const { t } = useLingui()
  const hint = useRoleHint()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const status = useMemberStatus()
  const { membership, canManage, workspaceId: ws } = useSession()
  const open = useConversations({ assignee: m.id, status: ["open"], purpose: "support" })
  const [confirm, confirmDialog] = useConfirm()
  const [handling, setHandling] = useState(false)
  const owned = (useAllInboxes().data ?? []).filter((i) => i.owner_member_id === m.id)
  const isOwner = membership.role === "owner"
  const you = m.id === membership.member_id
  const name = m.name || m.email
  const s = status(m)
  const items = open.data?.pages.flatMap((p) => p.items) ?? []
  const refresh = () => qc.invalidateQueries({ queryKey: keys.members(ws) })
  const setRole = useMutation({
    mutationFn: (role: Role) =>
      unwrap(api.PATCH("/v1/members/{memberId}", { params: { path: { memberId: m.id } }, body: { role } })),
    onSuccess: refresh,
  })
  const remove = useMutation({
    mutationFn: () => unwrap(api.DELETE("/v1/members/{memberId}", { params: { path: { memberId: m.id } } })),
    onSuccess: () => {
      void refresh()
      navigate("/team", { replace: true })
    },
    onError: (e) => {
      if (e instanceof ApiError && e.code === "personal_mailbox") {
        void qc.invalidateQueries({ queryKey: keys.inboxes(ws) })
        setHandling(true)
      }
    },
  })
  const roleNote = you
    ? t`You cannot change your own role.`
    : m.role === "owner" && !isOwner
      ? t`Only an owner can change an owner's role.`
      : ""
  const rolesLocked = !canManage || you || (m.role === "owner" && !isOwner)
  const removeNote = you
    ? t`You cannot remove yourself.`
    : m.role === "owner"
      ? t`An owner cannot be removed. Change their role first.`
      : t`Their conversations stay; they lose access at once.`
  const removable = canManage && !you && m.role !== "owner"
  const askRemove = () =>
    owned.length > 0
      ? setHandling(true)
      : confirm({
          title: <Trans>Remove {name}?</Trans>,
          description: removeNote,
          confirm: <Trans>Remove</Trans>,
          run: () => remove.mutate(),
        })
  return (
    <div className="flex min-w-0 flex-col gap-8" data-testid="member-page">
      <div className="flex flex-col gap-3">
        <div className="flex items-start gap-3.5">
          <PresenceFace m={m} className="size-12 text-base" />
          <div className="flex min-w-0 flex-1 flex-col">
            <DetailTitle value={you ? t`${name} (you)` : name} className="truncate" testId="member-name" />
            <p className="m-0 mt-0.5 truncate text-small text-muted-foreground">
              {m.title && <span data-testid="member-title">{m.title} · </span>}
              <bdi>{m.email}</bdi>
            </p>
          </div>
        </div>
        {s.conversationId && !you && (
          <Button
            variant="outline"
            size="bar"
            className="self-start"
            render={<Link to={`/conversations/${s.conversationId}`} />}
            data-testid="member-viewing"
          >
            <Trans>Open what they see</Trans>
            <ArrowUpRightIcon />
          </Button>
        )}
      </div>
      <DetailSection title={<Trans>Role</Trans>}>
        {canManage ? (
          <RoleChoice
            value={m.role}
            onChange={(r) => setRole.mutate(r)}
            disabled={(r) => rolesLocked || setRole.isPending || (r === "owner" && !isOwner)}
            label={t`Role of ${name}`}
          />
        ) : (
          <div className="flex flex-col gap-1">
            <RoleBadge role={m.role} />
            <span className="text-caption text-muted-foreground">{hint(m.role)}</span>
          </div>
        )}
        {canManage && roleNote && <span className="text-caption text-muted-foreground">{roleNote}</span>}
        <ErrorLine error={setRole.error} />
      </DetailSection>
      <DetailSection
        title={<Trans>Open conversations assigned</Trans>}
        count={open.isPending ? undefined : items.length}
      >
        <AssignedRows items={items} pending={open.isPending} />
        {open.hasNextPage && (
          <Button
            variant="line"
            size="bar"
            className="self-start"
            onClick={() => void open.fetchNextPage()}
            disabled={open.isFetchingNextPage}
          >
            <Trans>Load more</Trans>
          </Button>
        )}
      </DetailSection>
      {canManage && (
        <div data-flat="" className="-mt-6">
          <MemberAddresses memberId={m.id} name={name} />
        </div>
      )}
      {canManage && (
        <SettingsGroup flush>
          <SettingsRow title={<Trans>Remove from the workspace</Trans>} description={removeNote}>
            <Button
              variant="line-bad"
              size="bar"
              disabled={!removable || remove.isPending}
              onClick={askRemove}
              aria-label={t`Remove ${name}`}
              data-testid="member-remove"
            >
              <Trans>Remove</Trans>
            </Button>
          </SettingsRow>
          {remove.error ? <ErrorLine error={remove.error} className="py-2" /> : null}
        </SettingsGroup>
      )}
      {handling && owned.length > 0 && (
        <RemoveMemberDialog
          member={m}
          mailboxes={owned}
          onClose={() => setHandling(false)}
          onRemoved={() => {
            setHandling(false)
            void refresh()
            void qc.invalidateQueries({ queryKey: keys.inboxes(ws) })
            navigate("/team", { replace: true })
          }}
        />
      )}
      {confirmDialog}
    </div>
  )
}

function useTeam() {
  const { i18n } = useLingui()
  const { workspaceId: ws } = useSession()
  const members = useMembers()
  const counts = useCounts().data
  const [inboxId] = useInboxFilter()
  const stats = useStats(inboxId).data
  const inboxes = useInboxes().data ?? []
  const queue = useConversations(
    { status: ["open"], assignee: "unassigned", purpose: "support", inbox_id: inboxId || undefined },
    !!inboxId
  )
  const granted = useQueries({
    queries: inboxes.map((inbox) => ({
      queryKey: keys.inboxMembers(ws, inbox.id),
      queryFn: () =>
        unwrap(api.GET("/v1/inboxes/{inboxId}/members", { params: { path: { inboxId: inbox.id } } })).then(
          (r) => r.items
        ),
      staleTime: 60_000,
    })),
  })
  const load = new Map((counts?.assignees ?? []).map((a) => [a.id, a.count]))
  const where = (m: Member): Product[] =>
    (m.role === "agent" ? inboxes.filter((_, i) => granted[i]?.data?.some((g) => g.id === m.id)) : inboxes).map(
      (i) => ({ id: i.id, name: i.name, color: i.branding.color })
    )
  const scopedIndex = inboxes.findIndex((i) => i.id === inboxId)
  const inScope = (m: Member) =>
    !inboxId || m.role !== "agent" || !!granted[scopedIndex]?.data?.some((g) => g.id === m.id)
  const order = [...(members.data ?? [])]
    .filter(inScope)
    .sort((a, b) => byPresence(a, b) || (load.get(b.id) ?? 0) - (load.get(a.id) ?? 0))
  const fmt = new Intl.NumberFormat(i18n.locale)
  const available = fmt.format(order.filter((m) => m.online && m.availability === "auto").length)
  const total = fmt.format(order.length)
  const unassigned = inboxId
    ? queue.data && !queue.hasNextPage
      ? queue.data.pages.flatMap((p) => p.items).length
      : undefined
    : counts?.unassigned
  return { members, stats, load, where, order, available, total, unassigned }
}

function MemberRow({
  m,
  load,
  replies,
  current,
  cursor,
}: {
  m: Member
  load: number
  replies: number | undefined
  current: boolean
  cursor: boolean
}) {
  const { t, i18n } = useLingui()
  const text = useEnumText()
  const status = useMemberStatus()
  const { membership } = useSession()
  const fmt = new Intl.NumberFormat(i18n.locale)
  const name = m.name || m.email
  const s = status(m)
  return (
    <ListRow
      variant="queue"
      to={`/team/${m.id}`}
      rowId={m.id}
      current={current}
      cursor={cursor}
      icon={<PresenceFace m={m} className="size-6.5 text-caption font-semibold" />}
      sender={m.id === membership.member_id ? t`${name} (you)` : name}
      title={<span className={cn(s.conversationId && "text-ok")}>{s.text}</span>}
      labels={m.role !== "agent" && <RoleBadge role={m.role} />}
      date={
        <span
          className={cn("tabular-nums", load > 0 ? "text-fg2" : "text-faint")}
          title={`${t`open, assigned`}: ${fmt.format(load)} · ${t`replies today`}: ${replies === undefined ? "–" : fmt.format(replies)}`}
          data-testid="team-load"
        >
          {fmt.format(load)}
        </span>
      }
      label={`${name}, ${text.role[m.role]}, ${s.text}`}
      testId="team-member"
    />
  )
}

function MemberProperties({ m, load, products }: { m: Member; load: number; products: Product[] }) {
  const { t, i18n } = useLingui()
  const text = useEnumText()
  const status = useMemberStatus()
  const [inboxId] = useInboxFilter()
  const today = useStats(inboxId).data?.members.find((x) => x.member_id === m.id)
  const fmt = new Intl.NumberFormat(i18n.locale)
  const sentence = (label: string) => <span className="inline-block first-letter:uppercase">{label}</span>
  return (
    <PropertiesPanel label={t`Details`} look="ruled" docked={false}>
      <PropertyGroup title={t`Details`} testId="member-info">
        <PropertyRow label={t`Role`} value={text.role[m.role]} />
        <PropertyRow label={t`Status`} value={status(m).text} tone={presenceOf(m) === "here" ? "ok" : undefined} />
        <PropertyRow label={t`E-mail`} value={<bdi>{m.email}</bdi>} title={m.email} />
      </PropertyGroup>
      <PropertyGroup title={t`Today`} testId="member-tiles">
        <PropertyRow label={sentence(t`open, assigned`)} value={fmt.format(load)} />
        <PropertyRow label={sentence(t`replies today`)} value={today ? fmt.format(today.replies) : undefined} />
        <PropertyRow label={sentence(t`closed today`)} value={today ? fmt.format(today.closed) : undefined} />
      </PropertyGroup>
      {products.length > 0 && (
        <PropertyGroup title={t`Products`}>
          {products.map((p) => (
            <PropertyItem
              key={p.id}
              lead={<InboxMark name={p.name} color={p.color} className="size-4 rounded-sm text-nano" />}
              testId="product-tag"
            >
              {p.name}
            </PropertyItem>
          ))}
        </PropertyGroup>
      )}
    </PropertiesPanel>
  )
}

function MembersView({ team, header }: { team: ReturnType<typeof useTeam>; header: React.ReactNode }) {
  const { t, i18n } = useLingui()
  const navigate = useNavigate()
  const phone = useIsPhone()
  const { memberId } = useParams()
  const { membership } = useSession()
  const { openShortcuts } = useShell()
  const listRef = useRef<HTMLDivElement>(null)
  const { members, stats, load, where, order, available, total, unassigned } = team
  const current = memberId ? order.find((m) => m.id === memberId) : undefined
  const missing = !!memberId && members.data !== undefined && !current
  const side = useDetailsPanel(memberId)
  const browsing = !memberId
  const { cursorId, step } = useListCursor(
    order,
    memberId ?? null,
    (id) => navigate(`/team/${id}`),
    true,
    listRef,
    browsing,
    browsing
  )
  useHotkeys({ Escape: () => navigate("/team") }, !!memberId && phone)
  const openFirst = useCallback((id: string) => navigate(`/team/${id}`, autoOpen), [navigate])
  const fmt = new Intl.NumberFormat(i18n.locale)

  const list = (
    <>
      {header}
      <div ref={listRef} className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto" data-testid="team-panel">
        <p className="m-0 px-4 py-3 text-small text-muted-foreground phone:px-3" data-testid="team-lede">
          {members.data ? (
            <Trans>
              {available} of {total} available now
            </Trans>
          ) : (
            <Trans>Who answers, where, and who is online</Trans>
          )}
          {" · "}
          {membership.workspace.name}
          {unassigned !== undefined && (
            <>
              {" · "}
              <Link
                to="/conversations"
                onClick={() => rememberChip("unassigned")}
                className="underline-offset-4 hover:text-foreground hover:underline"
                data-testid="team-queue"
              >
                <Trans>{fmt.format(unassigned)} open, unassigned</Trans>
              </Link>
            </>
          )}
        </p>
        <ul
          className="m-0 flex list-none flex-col border-t border-hairline p-0"
          aria-busy={members.isPending}
          data-testid="team-members"
        >
          {members.isPending ? (
            <ListSkeleton rows={3} />
          ) : (
            order.map((m) => (
              <MemberRow
                key={m.id}
                m={m}
                load={load.get(m.id) ?? 0}
                replies={stats?.members.find((x) => x.member_id === m.id)?.replies}
                current={m.id === memberId}
                cursor={m.id === cursorId}
              />
            ))
          )}
        </ul>
        {members.error && !members.data ? (
          <ErrorLine error={members.error} className="px-4 py-4" />
        ) : (
          !members.isPending &&
          order.length === 0 && (
            <EmptyView
              icon={<UsersIcon aria-hidden className="size-6.5 text-faint" />}
              title={<Trans>Nobody on the team works on this product yet.</Trans>}
            />
          )
        )}
        <p className="m-0 mt-auto px-4 pt-4 pb-3 text-caption text-muted-foreground phone:px-3">
          <Trans>
            Owners and admins see every inbox; agents see the inboxes they were given. Only owners and admins can
            invite, change roles or remove members.
          </Trans>
        </p>
      </div>
    </>
  )

  const name = current ? current.name || current.email : ""
  const at = memberId ? order.findIndex((m) => m.id === memberId) : -1
  const detail = memberId && (
    <DetailLayout
      key={memberId}
      header={
        phone ? undefined : (
          <PreviewBar
            pager={
              <ListPager
                variant="compact"
                at={at}
                total={order.length}
                place={t`Members`}
                position={at < 0 ? name || t`Member` : undefined}
                onPrevious={() => step(-1)}
                onNext={() => step(1)}
                previousLabel={t`Previous member (${SHORTCUTS.previous})`}
                nextLabel={t`Next member (${SHORTCUTS.next})`}
              />
            }
            onShortcuts={openShortcuts}
            details={current && { open: side.open, onToggle: () => side.set(!side.open) }}
            testId="detail-header"
          />
        )
      }
      panel={current && <MemberProperties m={current} load={load.get(current.id) ?? 0} products={where(current)} />}
      panelOpen={phone || side.open}
      onPanelOpenChange={phone ? undefined : side.set}
      panelLabel={t`Details`}
      sheet={!phone && !side.wide}
      testId="member-detail"
    >
      {current ? (
        <MemberDetail key={current.id} member={current} />
      ) : missing ? (
        <p className="m-0 text-body text-muted-foreground">
          <Trans>This member is not in the workspace any more.</Trans>
        </p>
      ) : (
        <Skeleton className="h-40 w-full" />
      )}
    </DetailLayout>
  )

  return (
    <ListDetail
      size="queue"
      open={!!memberId}
      back={{ label: t`Members`, to: "/team" }}
      list={list}
      detail={detail}
      listEmpty={!members.isPending && order.length === 0}
      first={members.isPending ? undefined : order[0]?.id}
      onOpenFirst={openFirst}
      empty={
        <EmptyView
          look="hero"
          className="flex-1"
          icon={<UsersIcon aria-hidden className="size-6.5 text-faint" />}
          title={t`No member open`}
          text={t`Pick a member from the list, or move with j and k and open them with Enter.`}
          testId="detail-empty"
        />
      }
      testId="team-members-view"
    />
  )
}

function InvitesView({ header }: { header: React.ReactNode }) {
  const { t } = useLingui()
  const phone = useIsPhone()
  const { canManage } = useSession()
  const { openShortcuts } = useShell()
  const invites = useInvites(canManage)
  const [params, setParams] = useSearchParams()
  const [openId, setOpenId] = useState<string | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const items = invites.data ?? []
  const adding = params.has("new")
  const current = adding ? undefined : items.find((i) => i.id === openId)
  const shown = adding ? "new" : (current?.id ?? null)
  const side = useDetailsPanel(shown ?? undefined)
  const pick = useCallback(
    (id: string | null) => {
      setOpenId(id)
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          next.delete("new")
          return next
        },
        { replace: true }
      )
    },
    [setParams]
  )
  const browsing = !shown
  const { cursorId, step } = useListCursor(items, current?.id ?? null, pick, true, listRef, browsing, browsing)
  useHotkeys({ Escape: () => pick(null) }, !!shown && phone)
  const at = current ? items.findIndex((i) => i.id === current.id) : -1

  const list = (
    <>
      {header}
      <div ref={listRef} className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto" data-testid="invites-view">
        <ul className="m-0 flex list-none flex-col p-0" aria-busy={invites.isPending} data-testid="invites">
          {invites.isPending ? (
            <ListSkeleton rows={2} />
          ) : (
            items.map((inv) => (
              <InviteRow
                key={inv.id}
                invite={inv}
                current={inv.id === current?.id}
                cursor={inv.id === cursorId}
                onOpen={() => pick(inv.id)}
              />
            ))
          )}
        </ul>
        {invites.error && !invites.data ? (
          <ErrorLine error={invites.error} className="px-4 py-4" />
        ) : (
          !invites.isPending &&
          items.length === 0 && (
            <EmptyView
              icon={<MailIcon aria-hidden className="size-6.5 text-faint" />}
              title={<Trans>No pending invites.</Trans>}
              text={<Trans>Invites you send wait here until they are accepted.</Trans>}
            />
          )
        )}
        <ErrorLine error={invites.data ? invites.error : null} className="px-4 py-2" />
      </div>
    </>
  )

  const detail = shown && (
    <DetailLayout
      key={shown}
      header={
        phone ? undefined : (
          <PreviewBar
            pager={
              current && (
                <ListPager
                  variant="compact"
                  at={at}
                  total={items.length}
                  place={t`Invites`}
                  onPrevious={() => step(-1)}
                  onNext={() => step(1)}
                  previousLabel={t`Previous invite (${SHORTCUTS.previous})`}
                  nextLabel={t`Next invite (${SHORTCUTS.next})`}
                />
              )
            }
            onShortcuts={openShortcuts}
            details={current && { open: side.open, onToggle: () => side.set(!side.open) }}
            testId="detail-header"
          />
        )
      }
      panel={current && <InviteProperties invite={current} />}
      panelOpen={phone || side.open}
      onPanelOpenChange={phone ? undefined : side.set}
      panelLabel={t`Details`}
      sheet={!phone && !side.wide}
      testId="invite-detail"
    >
      {current ? <InviteDetail invite={current} onGone={() => pick(null)} /> : <InviteForm />}
    </DetailLayout>
  )

  return (
    <ListDetail
      size="queue"
      open={!!shown}
      back={{ label: t`Invites`, onClick: () => pick(null) }}
      list={list}
      detail={detail}
      listEmpty={!invites.isPending && items.length === 0}
      first={invites.isPending ? undefined : items[0]?.id}
      onOpenFirst={pick}
      testId="team-invites-view"
    />
  )
}

export function TeamPage({ tab = "members" }: { tab?: "members" | "teams" | "invites" }) {
  const { t } = useLingui()
  const { canManage } = useSession()
  const team = useTeam()
  const teams = useTeams().data
  const pending = useInvites(canManage).data
  const [editing, setEditing] = useState<string | "new" | null>(null)
  const view = tab === "invites" && !canManage ? "members" : tab
  const tabs: ViewTab[] = [
    { key: "members", label: t`Members`, to: "/team", count: team.members.data?.length, testId: "team-tab-members" },
    { key: "teams", label: t`Teams`, to: "/team/teams", count: teams?.length, testId: "team-nav-teams" },
    ...(canManage
      ? [
          {
            key: "invites",
            label: t`Invites`,
            to: "/team/invites",
            count: pending?.length,
            testId: "team-tab-invites",
          },
        ]
      : []),
  ]
  const primary: PrimaryAction | undefined = !canManage
    ? undefined
    : view === "teams"
      ? { label: t`New team`, onClick: () => setEditing("new"), testId: "team-new" }
      : { label: t`Invite a teammate`, icon: UserPlusIcon, to: "/team/invites?new=1", testId: "team-invite-open" }
  const header = (
    <>
      <PageHeader size="pane" title={t`Team`} primary={primary} testId="team-head" />
      {tabs.length > 1 && <ViewTabs tabs={tabs} current={view} label={t`Team`} />}
    </>
  )
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background" data-testid="team-home">
      {view === "teams" ? (
        <TeamsView editing={editing} setEditing={setEditing} header={header} />
      ) : view === "invites" ? (
        <InvitesView header={header} />
      ) : (
        <MembersView team={team} header={header} />
      )}
    </div>
  )
}
