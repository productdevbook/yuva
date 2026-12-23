import { Trans, useLingui } from "@lingui/react/macro"

import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item"
import type { EmailDesign } from "@/lib/api"
import { formatRelative } from "@/lib/format"
import { useMemberMap } from "@/lib/workspace"

export function ConflictDialog({
  theirs,
  busy,
  onTheirs,
  onMine,
  onCopy,
  onDownload,
}: {
  theirs: EmailDesign
  busy: boolean
  onTheirs: () => void
  onMine: () => void
  onCopy: () => void
  onDownload: () => void
}) {
  const { t, i18n } = useLingui()
  const members = useMemberMap()
  const who = theirs.updated_by ? members.get(theirs.updated_by)?.name : undefined
  const when = formatRelative(theirs.updated_at, i18n.locale)
  const ways: [title: string, text: string, run: () => void][] = [
    [t`Keep mine`, t`Save your version over theirs. Theirs is kept in Versions as “Kept from a conflict”.`, onMine],
    [t`Save mine as a copy`, t`Your version becomes a new design; this one keeps theirs.`, onCopy],
    [t`Load theirs`, t`Show their version. Undo brings yours back.`, onTheirs],
  ]
  return (
    <AlertDialog open>
      <AlertDialogContent className="gap-4 p-4 sm:w-[min(32rem,100%)]">
        <AlertDialogHeader>
          <AlertDialogTitle>
            <Trans>This design changed somewhere else</Trans>
          </AlertDialogTitle>
          <AlertDialogDescription>
            {who ? (
              <Trans>
                {who} saved it {when}, after you started editing. Your changes are kept on this device until you choose.
              </Trans>
            ) : (
              <Trans>
                It was saved {when} in another tab or by someone else, after you started editing. Your changes are kept
                on this device until you choose.
              </Trans>
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <ItemGroup>
          {ways.map(([title, text, run]) => (
            <Item key={title} role="listitem" size="sm" variant="outline">
              <ItemContent>
                <ItemTitle id={`conflict-${title}`}>{title}</ItemTitle>
                <ItemDescription>{text}</ItemDescription>
              </ItemContent>
              <ItemActions>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  aria-describedby={`conflict-${title}`}
                  onClick={run}
                >
                  <Trans>Choose</Trans>
                </Button>
              </ItemActions>
            </Item>
          ))}
        </ItemGroup>
        <AlertDialogFooter>
          <Button variant="outline" onClick={onDownload}>
            <Trans>Download my version as JSON</Trans>
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
