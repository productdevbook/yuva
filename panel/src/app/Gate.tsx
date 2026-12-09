import { Trans } from "@lingui/react/macro"
import { useCallback, useEffect } from "react"
import { Navigate, Outlet, useLocation, useNavigate } from "react-router"

import { EmptyPage } from "@/components/EmptyPage"
import { Button } from "@/components/ui/button"
import { activate, i18n } from "@/i18n"
import { useVersion } from "@/lib/api"
import { chosenPath } from "@/lib/autoOpen"
import { lazy } from "@/lib/lazy"
import { signInPath } from "@/lib/next"
import { pickMembership, SessionProvider, useMe, useWorkspaceChoice } from "@/lib/session"

const LINK_PARAMS = ["workspace", "workspace_id"]

const entry = () => import("@/features/auth/Entry")
const NoWorkspace = lazy(() => entry().then((m) => ({ default: m.NoWorkspace })))
const WorkspacePicker = lazy(() => entry().then((m) => ({ default: m.WorkspacePicker })))
const CreateWorkspace = lazy(() =>
  import("@/features/auth/CreateWorkspace").then((m) => ({ default: m.CreateWorkspace }))
)

export function Gate() {
  const me = useMe()
  const version = useVersion()
  const location = useLocation()
  const navigate = useNavigate()
  const [chosen, choose] = useWorkspaceChoice()
  const params = new URLSearchParams(location.search)
  const linkParam = LINK_PARAMS.find((p) => params.has(p))
  const linked = linkParam ? params.get(linkParam) : null
  const linkedMember = !!linked && !!me.data?.memberships.some((m) => m.workspace.id === linked)
  useEffect(() => {
    if (!linkedMember || !linked) return
    if (linked !== chosen) choose(linked)
    const rest = new URLSearchParams(location.search)
    LINK_PARAMS.forEach((p) => rest.delete(p))
    const search = rest.toString()
    navigate(
      { pathname: location.pathname, search: search ? `?${search}` : "", hash: location.hash },
      { replace: true, state: location.state }
    )
  }, [linkedMember, linked, chosen, choose, navigate, location])
  const personLocale = me.data?.person.locale
  useEffect(() => {
    if (personLocale && personLocale !== i18n.locale) void activate(personLocale)
  }, [personLocale])
  const onSwitch = useCallback(
    (id: string, to = "/") => {
      choose(id)
      navigate(to)
    },
    [choose, navigate]
  )

  if (me.isPending) return null
  if (me.error && !me.data) {
    return (
      <div className="flex min-h-svh flex-col">
        <EmptyPage
          title={<Trans>Could not reach the server</Trans>}
          action={
            <Button onClick={() => void me.refetch()}>
              <Trans>Try again</Trans>
            </Button>
          }
        />
      </div>
    )
  }
  if (!me.data) return <Navigate to={signInPath(chosenPath(location), location.search)} replace />
  if (me.data.memberships.length === 0) {
    if (version.isPending) return null
    if (version.data?.signup === "open") return <CreateWorkspace me={me.data} onCreated={(id) => onSwitch(id)} />
    return <NoWorkspace email={me.data.person.email} />
  }
  const membership = pickMembership(me.data, linkedMember ? linked : chosen)
  if (!membership) return <WorkspacePicker me={me.data} onChoose={choose} />
  return (
    <SessionProvider key={membership.workspace.id} me={me.data} membership={membership} onSwitch={onSwitch}>
      <Outlet />
    </SessionProvider>
  )
}
