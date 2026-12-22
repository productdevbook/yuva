import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { TextField } from "@/features/settings/inputs"
import { Optional } from "@/components/SettingsBlocks"
import { useChange } from "@/features/settings/queries"
import { useReturnFocus } from "@/hooks/use-return-focus"
import { api, unwrap, type ApiKey } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"

export type Bot = { name: string; botName: string; avatar: string }

export const avatarValid = (url: string) => !url.trim() || /^https:\/\/\S+$/.test(url.trim())

export function BotFields({
  bot,
  autoFocus,
  onChange,
}: {
  bot: Bot
  autoFocus?: boolean
  onChange: (bot: Bot) => void
}) {
  const { t } = useLingui()
  const [touched, setTouched] = useState(false)
  return (
    <>
      <TextField
        id="key-name"
        label={<Trans>Name</Trans>}
        hint={<Trans>Name it after the backend, script or bot that will use it.</Trans>}
        autoFocus={autoFocus}
        maxLength={200}
        placeholder={t`Production backend`}
        className="max-w-[400px]"
        value={bot.name}
        onChange={(name) => onChange({ ...bot, name })}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField
          id="key-bot-name"
          label={
            <>
              <Trans>Bot name</Trans> <Optional />
            </>
          }
          hint={<Trans>Shown on its messages; the key’s name when empty.</Trans>}
          maxLength={200}
          placeholder={bot.name.trim() || t`Billing bot`}
          value={bot.botName}
          onChange={(botName) => onChange({ ...bot, botName })}
        />
        <TextField
          id="key-bot-avatar"
          label={
            <>
              <Trans>Bot picture</Trans> <Optional />
            </>
          }
          hint={<Trans>An https image address.</Trans>}
          error={touched && !avatarValid(bot.avatar) && <Trans>The address must start with https.</Trans>}
          type="url"
          maxLength={2000}
          placeholder="https://"
          value={bot.avatar}
          onBlur={() => setTouched(true)}
          onChange={(avatar) => onChange({ ...bot, avatar })}
        />
      </div>
    </>
  )
}

export function EditKey({ apiKey, onRevoke, onClose }: { apiKey: ApiKey; onRevoke: () => void; onClose: () => void }) {
  const form = useReturnFocus()
  const { workspaceId: ws } = useSession()
  const [bot, setBot] = useState<Bot>({
    name: apiKey.name,
    botName: apiKey.bot_name ?? "",
    avatar: apiKey.bot_avatar_url ?? "",
  })
  const save = useChange(
    () =>
      unwrap(
        api.PATCH("/v1/api-keys/{apiKeyId}", {
          params: { path: { apiKeyId: apiKey.id } },
          body: {
            name: bot.name.trim(),
            bot_name: bot.botName.trim() || null,
            bot_avatar_url: bot.avatar.trim() || null,
          },
        })
      ),
    keys.apiKeys(ws)
  )
  const ready = !!bot.name.trim() && avatarValid(bot.avatar)
  return (
    <form
      ref={form}
      className="flex flex-col gap-3 border-t bg-band/60 px-4 py-3 sm:px-[18px]"
      onSubmit={(e) => {
        e.preventDefault()
        if (ready) save.mutate(undefined, { onSuccess: onClose })
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation()
          onClose()
        }
      }}
    >
      <BotFields bot={bot} autoFocus onChange={setBot} />
      {save.error && (
        <p role="alert" className="text-[13px] text-destructive">
          <Trans>Could not save the key. Check the fields and try again.</Trans>
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={!ready || save.isPending}>
          <Trans>Save</Trans>
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onClose}>
          <Trans>Cancel</Trans>
        </Button>
        <Button type="button" size="sm" variant="ghost" className="ms-auto text-destructive" onClick={onRevoke}>
          <Trans>Revoke…</Trans>
        </Button>
      </div>
    </form>
  )
}
