import { Trans, useLingui } from "@lingui/react/macro"
import { XIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { Item, ItemActions, ItemContent, ItemGroup } from "@/components/ui/item"
import { Section } from "@/features/conversation/details/Section"
import { useLinks, useUnlink } from "@/features/conversation/details/useLinks"

const link = "truncate underline-offset-4 hover:underline"

export function Links() {
  const { t } = useLingui()
  const rows = useLinks()
  const unlink = useUnlink()
  if (rows.length === 0) return null
  return (
    <Section title={<Trans>Linked</Trans>}>
      <ItemGroup className="gap-0!">
        {rows.map((r) => {
          const { label } = r
          return (
            <Item key={r.id} size="xs" className="px-0" role="listitem">
              <ItemContent className="min-w-0">
                {r.to ? (
                  <Link to={r.to} className={link}>
                    {label || r.kind}
                  </Link>
                ) : (
                  <a href={r.href} target="_blank" rel="noreferrer" className={link}>
                    {label}
                  </a>
                )}
                {label && <span className="truncate text-muted-foreground">{r.kind}</span>}
              </ItemContent>
              {r.unlink && (
                <ItemActions>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={t`Unlink ${label}`}
                    disabled={unlink.isPending}
                    onClick={() => unlink.mutate(r)}
                  >
                    <XIcon />
                  </Button>
                </ItemActions>
              )}
            </Item>
          )
        })}
      </ItemGroup>
      <ErrorAlert error={unlink.error} />
    </Section>
  )
}
