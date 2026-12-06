import { Trans } from "@lingui/react/macro"
import { lazy, useCallback, useEffect } from "react"
import { Navigate, useLocation, useNavigate } from "react-router"

import { AppShell } from "@/app/AppShell"
import { ProductScope } from "@/app/ProductScope"
import { chosenPath } from "@/components/common/autoOpen"
import { Button } from "@/components/ui/button"
import { activate, i18n } from "@/i18n"
import { useVersion } from "@/lib/api"
import { signInPath } from "@/lib/next"
import { pickMembership, SessionProvider, useMe, useWorkspaceChoice } from "@/lib/session"
import { EmptyView } from "@/components/common/EmptyView"

const LINK_PARAMS = ["workspace", "workspace_id"]

const load = () => import("@/app/Entry")
const NoWorkspace = lazy(() => load().then((m) => ({ default: m.NoWorkspace })))
const WorkspacePicker = lazy(() => load().then((m) => ({ default: m.WorkspacePicker })))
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
    if (personLocale && personLocale !== i18n.locale) activate(personLocale)
  }, [personLocale])
  const onSwitch = useCallback(
    (id: string, to = "/") => {
      choose(id)
      navigate(to)
    },
    [choose, navigate]
  )

  if (me.isPending) return <div className="min-h-svh bg-background" />
  if (me.error && !me.data) {
    return (
      <div className="flex min-h-svh flex-col bg-background">
        <EmptyView
          className="flex-1"
          title={<Trans>Could not reach the server</Trans>}
          action={
            <Button size="bar" onClick={() => me.refetch()}>
              <Trans>Try again</Trans>
            </Button>
          }
        />
      </div>
    )
  }
  if (!me.data) return <Navigate to={signInPath(chosenPath(location), location.search)} replace />
  if (me.data.memberships.length === 0) {
    if (version.isPending) return <div className="min-h-svh bg-background" />
    if (version.data?.signup === "open") return <CreateWorkspace me={me.data} onCreated={(id) => onSwitch(id, "/")} />
    return <NoWorkspace email={me.data.person.email} />
  }
  const membership = pickMembership(me.data, linkedMember ? linked : chosen)
  if (!membership) return <WorkspacePicker me={me.data} onChoose={choose} />
  return (
    <SessionProvider key={membership.workspace.id} me={me.data} membership={membership} onSwitch={onSwitch}>
      <ProductScope>
        <AppShell />
      </ProductScope>
    </SessionProvider>
  )
}
