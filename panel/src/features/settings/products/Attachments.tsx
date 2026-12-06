import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { SaveForm } from "@/components/SaveForm"
import { SettingsPart } from "@/components/SettingsPart"
import { AreaField, TextField } from "@/features/settings/inputs"
import { MAX_TYPES, mibText, parseMib, parseTypes, TYPE } from "@/features/settings/products/attachmentLimits"
import { usePatchChannel } from "@/features/settings/products/channelQueries"
import { ApiError, type Channel, type ChannelAttachmentsInput } from "@/lib/api"
import { formatBytes } from "@/lib/format"

export function Attachments({ channel }: { channel: Channel }) {
  const { i18n } = useLingui()
  const patch = usePatchChannel(channel)
  const own = channel.attachments
  const [draft, setDraft] = useState<{ size?: string; types?: string }>({})
  const baseSize = mibText(own.max_bytes, i18n.locale)
  const baseTypes = (own.types ?? []).join("\n")
  const size = draft.size ?? baseSize
  const typed = draft.types ?? baseTypes
  const types = parseTypes(typed)
  const bytes = size.trim() === "" ? null : parseMib(size)
  const sizeBad = bytes !== null && !(Number.isFinite(bytes) && bytes >= 1)
  const badList = types.filter((x) => !TYPE.test(x)).join(", ")
  const tooMany = types.length > MAX_TYPES
  const sizeChanged = size.trim() !== baseSize
  const typesChanged = types.join("\n") !== baseTypes
  const effectiveSize = formatBytes(own.effective_max_bytes, i18n.locale)
  const effectiveTypes = own.effective_types.join(", ")
  const set = (p: typeof draft) => {
    patch.reset()
    setDraft((d) => ({ ...d, ...p }))
  }
  const save = () => {
    const body: ChannelAttachmentsInput = {}
    if (sizeChanged) body.max_bytes = bytes
    if (typesChanged) body.types = types.length > 0 ? types : null
    patch.mutate({ attachments: body }, { onSuccess: () => setDraft({}) })
  }
  return (
    <SettingsPart
      title={<Trans>Attachments</Trans>}
      text={
        <Trans>
          Narrow what people can attach in this channel. The server’s own limits stay the ceiling: a channel can lower
          them, never raise them.
        </Trans>
      }
    >
      <SaveForm
        changed={sizeChanged || typesChanged}
        ready={!sizeBad && !badList && !tooMany}
        saving={patch.isPending}
        error={patch.error instanceof ApiError && patch.error.status === 400 ? patch.error.detail : patch.error}
        onSave={save}
      >
        <TextField
          id="attachments-max"
          inputMode="decimal"
          label={<Trans>Largest file (MB)</Trans>}
          hint={<Trans>In effect: {effectiveSize}. Leave empty to follow the server.</Trans>}
          error={sizeBad && <Trans>Enter a size in MB, such as 10.</Trans>}
          placeholder={mibText(own.effective_max_bytes, i18n.locale)}
          value={size}
          onChange={(v) => set({ size: v })}
        />
        <AreaField
          id="attachments-types"
          label={<Trans>Allowed file types</Trans>}
          hint={
            <>
              <Trans>One per line, such as application/pdf or image/*. Leave empty to follow the server.</Trans>{" "}
              <Trans>In effect:</Trans> {effectiveTypes || <Trans>No file is accepted.</Trans>}
            </>
          }
          error={
            badList ? (
              <Trans>Not a content type: {badList}. Use forms such as application/pdf or image/*.</Trans>
            ) : (
              tooMany && <Trans>List at most 100 types.</Trans>
            )
          }
          rows={3}
          spellCheck={false}
          placeholder={"application/pdf\nimage/*"}
          value={typed}
          onChange={(v) => set({ types: v })}
        />
      </SaveForm>
    </SettingsPart>
  )
}
