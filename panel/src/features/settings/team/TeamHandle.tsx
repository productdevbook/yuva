import { Trans, useLingui } from "@lingui/react/macro"
import { StickyNoteIcon } from "lucide-react"
import { useState } from "react"

import { CardPreview, SaveCard } from "@/components/SettingsCard"
import { TextField } from "@/features/settings/inputs"
import { useSaveTeam } from "@/features/settings/team/queries"
import { ApiError, type Team } from "@/lib/api"
import { useSession } from "@/lib/session"

const HANDLE = /^[a-z0-9][a-z0-9_-]{1,31}$/

export function Handle({ team, editable }: { team: Team; editable: boolean }) {
  const { t } = useLingui()
  const { me } = useSession()
  const save = useSaveTeam(team)
  const saved = team.handle ?? ""
  const [handle, setHandle] = useState(saved)
  const h = handle.trim().toLowerCase()
  const valid = !h || HANDLE.test(h)
  const taken = save.error instanceof ApiError && save.error.code === "handle_taken"
  const author = me.person.name || me.person.email
  const shown = h || t`handle`
  return (
    <SaveCard
      title={<Trans>Mention handle</Trans>}
      text={<Trans>Writing @{shown} in a note notifies every member of the team.</Trans>}
      note={
        <Trans>
          Lowercase letters, digits, dashes and underscores; 2 to 32 characters. Left empty, the team cannot be
          mentioned.
        </Trans>
      }
      changed={h !== saved}
      ready={valid}
      saving={save.isPending}
      error={taken ? undefined : save.error}
      onCancel={() => setHandle(saved)}
      onSave={() => save.mutate({ handle: h || null })}
      preview={
        h &&
        valid && (
          <CardPreview icon={<StickyNoteIcon />} label={<Trans>How it looks in a conversation note</Trans>}>
            <div className="flex flex-col gap-1 rounded-lg border bg-card p-3 text-sm">
              <span className="text-[13px] font-medium">{author}</span>
              <p>
                <span className="rounded bg-primary/10 px-1 font-medium text-primary">@{h}</span>
              </p>
            </div>
          </CardPreview>
        )
      }
    >
      <TextField
        id="team-handle"
        label={<Trans>Handle</Trans>}
        prefix="@"
        maxLength={32}
        className="max-w-[400px]"
        disabled={!editable}
        value={handle}
        error={
          taken ? (
            <Trans>Another team already uses this handle.</Trans>
          ) : (
            !valid && <Trans>Use 2 to 32 lowercase letters, digits, dashes or underscores.</Trans>
          )
        }
        onChange={(v) => {
          save.reset()
          setHandle(v)
        }}
      />
    </SaveCard>
  )
}
