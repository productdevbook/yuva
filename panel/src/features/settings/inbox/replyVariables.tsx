import { Trans, useLingui } from "@lingui/react/macro"
import { BracesIcon } from "lucide-react"
import { useQuery } from "@tanstack/react-query"

import { MenuButton } from "@/components/MenuButton"
import { Button } from "@/components/ui/button"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { api, unwrap } from "@/lib/api"
import { useSession } from "@/lib/session"

const VARIABLE = /\{\{\s*([a-z_]+(?:\.[a-z_]+)*)\s*\}\}/g

export function useReplyVariables() {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: ["ws", ws, "canned-reply-variables"],
    queryFn: () => unwrap(api.GET("/v1/canned-replies/variables")).then((r) => r.items),
    staleTime: Infinity,
  })
}

export function fillVariables(body: string, values: Record<string, string>) {
  return body.replace(VARIABLE, (all, key: string) => values[key] ?? all)
}

export function unknownVariables(body: string, known: string[]) {
  return [...body.matchAll(VARIABLE)].map((m) => m[1]).filter((k) => !known.includes(k))
}

export function insertAt(area: HTMLTextAreaElement | null, value: string, text: string) {
  const start = area?.selectionStart ?? value.length
  const end = area?.selectionEnd ?? value.length
  const next = value.slice(0, start) + text + value.slice(end)
  requestAnimationFrame(() => {
    if (!area) return
    area.focus()
    area.setSelectionRange(start + text.length, start + text.length)
  })
  return next
}

export function VariableMenu({ onPick }: { onPick: (token: string) => void }) {
  const { t } = useLingui()
  const variables = useReplyVariables().data ?? []
  if (variables.length === 0) return null
  return (
    <MenuButton
      align="end"
      button={
        <Button type="button" variant="ghost" size="sm" className="max-sm:h-10" aria-label={t`Insert a variable`}>
          <BracesIcon data-icon="inline-start" />
          <Trans>Insert variable</Trans>
        </Button>
      }
    >
      {variables.map((v) => (
        <DropdownMenuItem key={v.key} onClick={() => onPick(`{{${v.key}}}`)}>
          <span className="flex min-w-0 flex-col">
            <span>{v.description}</span>
            <code className="text-xs text-muted-foreground">{v.key}</code>
          </span>
        </DropdownMenuItem>
      ))}
    </MenuButton>
  )
}

export function useSampleValues(inboxName: string | undefined): Record<string, string> {
  const { t } = useLingui()
  const { me } = useSession()
  const name = me.person.name || me.person.email
  return {
    "contact.name": t`Alex Morgan`,
    "contact.first_name": t`Alex`,
    "member.name": name,
    "member.first_name": name.split(/\s+/)[0] ?? "",
    "inbox.name": inboxName ?? t`Support`,
    "conversation.number": "1234",
  }
}
