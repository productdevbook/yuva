import { Trans, useLingui } from "@lingui/react/macro"
import { EllipsisIcon, PlusIcon } from "lucide-react"

import { EmptyPage } from "@/components/EmptyPage"
import { ErrorAlert } from "@/components/ErrorAlert"
import { MenuButton } from "@/components/MenuButton"
import { RowSkeletons } from "@/components/RowSkeletons"
import { Box, Count } from "@/features/public/Box"
import { ViewTabs } from "@/features/public/ViewTabs"
import { useAddress } from "@/hooks/use-address"
import { Button } from "@/components/ui/button"
import { DropdownMenuGroup, DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu"
import { ItemGroup } from "@/components/ui/item"
import { ComponentForm, GroupForm, type ComponentDraft } from "@/features/status/ComponentForms"
import { ComponentRow } from "@/features/status/ComponentRow"
import {
  useComponentMutations,
  useGroupMutations,
  usePublicStatus,
  useStatusComponents,
  useStatusGroups,
} from "@/features/status/queries"
import type { StatusComponentGroup, StatusPage } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { useSession } from "@/lib/session"

function reorder<T extends { id: string; position: number }>(
  items: T[],
  from: number,
  by: 1 | -1,
  save: (v: { id: string; position: number }) => void
) {
  const next = [...items]
  next.splice(from + by, 0, ...next.splice(from, 1))
  next.forEach((x, position) => x.position !== position && save({ id: x.id, position }))
}

export function Components({
  page,
  draft,
  onDraft,
}: {
  page: StatusPage
  draft?: ComponentDraft
  onDraft: (draft?: ComponentDraft) => void
}) {
  const { t } = useLingui()
  const { canManage } = useSession()
  const groups = useStatusGroups(page.id)
  const components = useStatusComponents(page.id)
  const gm = useGroupMutations(page.id)
  const cm = useComponentMutations(page.id)
  const [confirm, dialog] = useConfirm()
  const seen = new Map((usePublicStatus(page).data?.components ?? []).map((c) => [c.id, c]))
  const gs = groups.data ?? []
  const cs = components.data ?? []
  const loose = cs.filter((c) => !c.group_id)
  const { params, set } = useAddress()
  const view = params.get("view") === "problems" ? "problems" : "all"
  const shown = (items: typeof cs) => (view === "all" ? items : items.filter((c) => c.state !== "operational"))
  const sections: { group?: StatusComponentGroup; items: typeof cs }[] = [
    ...gs.map((group) => ({ group, items: cs.filter((c) => c.group_id === group.id) })),
    ...(loose.length > 0 ? [{ items: loose }] : []),
  ]
  const problems = cs.filter((c) => c.state !== "operational").length
  const close = () => onDraft(undefined)
  const removeGroup = (g: StatusComponentGroup) => {
    const { name } = g
    confirm({
      title: <Trans>Delete {name}?</Trans>,
      description: <Trans>Its components stay, without a group.</Trans>,
      confirm: <Trans>Delete group</Trans>,
      run: () => gm.remove.mutate(g.id),
    })
  }
  if (components.isPending || groups.isPending) return <RowSkeletons count={4} />
  return (
    <Box
      label={t`Components`}
      bar={
        <>
          <h2 className="font-medium">
            <Trans>Components</Trans>
          </h2>
          <Count n={cs.length} />
          <ViewTabs
            label={t`Show`}
            value={view}
            views={[
              ["all", t`All`, cs.length],
              ["problems", t`Not working`, problems],
            ]}
            onChange={(v) => set({ view: v === "all" ? "" : v })}
          />
        </>
      }
      side={
        canManage && (
          <Button variant="outline" size="sm" onClick={() => onDraft({ kind: "component" })}>
            <PlusIcon data-icon="inline-start" />
            <Trans>Add component</Trans>
          </Button>
        )
      }
      foot={<Trans>Customers see these states on the page. A monitor changes its component's state by itself.</Trans>}
    >
      <div className="flex flex-col gap-4 p-4">
        <ErrorAlert error={components.error ?? groups.error ?? gm.update.error ?? gm.remove.error ?? cm.update.error} />
        {sections.length === 0 && (
          <EmptyPage
            title={<Trans>What can break?</Trans>}
            text={<Trans>Add the parts of your product customers depend on: the app, the API, payments.</Trans>}
            action={
              canManage && (
                <Button onClick={() => onDraft({ kind: "component" })}>
                  <PlusIcon data-icon="inline-start" />
                  <Trans>Add component</Trans>
                </Button>
              )
            }
          />
        )}
        {sections.map(({ group, items: all }, gi) => {
          const items = shown(all)
          if (view === "problems" && items.length === 0) return null
          const name = group?.name ?? t`Other`
          return (
            <section key={group?.id ?? "none"} className="flex flex-col gap-1">
              {gs.length > 0 && (
                <header className="flex items-center gap-2">
                  <h3 className="text-sm font-medium text-muted-foreground">{name}</h3>
                  {group && canManage && (
                    <MenuButton
                      button={
                        <Button variant="ghost" size="icon-xs" aria-label={t`More for ${name}`}>
                          <EllipsisIcon />
                        </Button>
                      }
                    >
                      <DropdownMenuGroup>
                        <DropdownMenuItem onClick={() => onDraft({ kind: "component", groupId: group.id })}>
                          <Trans>Add component</Trans>
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => onDraft({ kind: "group", edit: group })}>
                          <Trans>Rename</Trans>
                        </DropdownMenuItem>
                        <DropdownMenuItem disabled={gi === 0} onClick={() => reorder(gs, gi, -1, gm.update.mutate)}>
                          <Trans>Move up</Trans>
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          disabled={gi === gs.length - 1}
                          onClick={() => reorder(gs, gi, 1, gm.update.mutate)}
                        >
                          <Trans>Move down</Trans>
                        </DropdownMenuItem>
                      </DropdownMenuGroup>
                      <DropdownMenuSeparator />
                      <DropdownMenuGroup>
                        <DropdownMenuItem variant="destructive" onClick={() => removeGroup(group)}>
                          <Trans>Delete group</Trans>
                        </DropdownMenuItem>
                      </DropdownMenuGroup>
                    </MenuButton>
                  )}
                </header>
              )}
              <ItemGroup className="gap-0! divide-y">
                {items.map((c, i) => (
                  <ComponentRow
                    key={c.id}
                    page={page}
                    c={c}
                    seen={seen.get(c.id)}
                    first={i === 0}
                    last={i === items.length - 1}
                    onEdit={() => onDraft({ kind: "component", edit: c })}
                    onMove={(by) => reorder(items, i, by, cm.update.mutate)}
                  />
                ))}
              </ItemGroup>
            </section>
          )
        })}
        {view === "problems" && problems === 0 && sections.length > 0 && (
          <p className="text-sm text-muted-foreground">
            <Trans>Every component works.</Trans>
          </p>
        )}
      </div>
      {draft?.kind === "component" && (
        <ComponentForm pageId={page.id} groups={gs} edit={draft.edit} groupId={draft.groupId} onClose={close} />
      )}
      {draft?.kind === "group" && <GroupForm pageId={page.id} edit={draft.edit} position={gs.length} onClose={close} />}
      {dialog}
    </Box>
  )
}
