import { useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import type { MailState } from "@/features/compose/useMail"
import { cancel, hold } from "@/features/conversation/outbox"
import { api, unwrap } from "@/lib/api"
import { useErrorText } from "@/lib/errors"
import { formatWhen } from "@/lib/format"
import { toast } from "@/lib/toast"

export function useSendMail({ sendable, saveable, written, sender, stored }: MailState, onClose: () => void) {
  const { t, i18n } = useLingui()
  const errorText = useErrorText()
  const { navigate } = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [asking, setAsking] = useState(false)

  const working = async (run: () => Promise<unknown>) => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await run()
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }
  const post = (messageId: string, at?: Date) =>
    unwrap(
      api.POST("/v1/messages/{messageId}/send", {
        params: { path: { messageId } },
        body: { from_address: sender.address, send_at: at?.toISOString() },
      })
    )

  return {
    busy,
    error: error ?? stored.error,
    asking,
    keepWriting: () => setAsking(false),
    send: (at?: Date) =>
      working(async () => {
        if (!sendable) return
        const saved = await stored.save()
        if (!saved) return
        if (at) {
          const sent = await post(saved.id, at)
          const when = formatWhen(at, i18n.locale)
          onClose()
          toast(t`Scheduled for ${when}`, () =>
            unwrap(api.DELETE("/v1/messages/{messageId}/schedule", { params: { path: { messageId: sent.id } } })).then(
              () => toast(t`Schedule cancelled`),
              (e: unknown) => toast(errorText(e))
            )
          )
          return
        }
        const key = `mail:${saved.id}`
        onClose()
        hold(key, () => {
          post(saved.id).catch((e: unknown) => {
            const reason = errorText(e)
            toast(t`Your mail was not sent and is in Drafts. ${reason}`)
          })
        })
        toast(t`Mail sent`, () => {
          if (cancel(key)) void navigate(`/inbox?view=drafts&new=mail&draft=${saved.id}`)
        })
      }),
    close: () =>
      working(async () => {
        const saved = saveable ? await stored.save() : undefined
        if (!saved && written && !asking) return setAsking(true)
        onClose()
        if (saved) toast(t`Draft saved`)
      }),
    discard: () =>
      working(async () => {
        await stored.discard()
        onClose()
      }),
  }
}
