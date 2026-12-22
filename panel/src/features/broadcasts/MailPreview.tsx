import "@/features/designs/i18n"

import { Trans, useLingui } from "@lingui/react/macro"
import { MailIcon } from "lucide-react"
import { useState } from "react"

import { Choices } from "@/components/Choices"
import { EmptyPage } from "@/components/EmptyPage"
import { PersonAvatar } from "@/components/PersonAvatar"
import { Preview } from "@/features/designs/designer/Preview"
import type { Doc } from "@/features/designs/doc"
import { useRender } from "@/features/designs/designQueries"

const asSeen = (s: string) =>
  s
    .replace(/\{\{\s*[^|}]*?\s*(?:\|\s*"([^"]*)"\s*)?\}\}/g, (_, fallback?: string) => fallback ?? "")
    .replace(/\s{2,}/g, " ")

export function MailPreview({
  doc,
  picked,
  inboxId,
  locale,
  sender,
  subject,
  preheader,
}: {
  doc: Doc | undefined
  picked: boolean
  inboxId: string
  locale?: string
  sender: string
  subject: string
  preheader: string
}) {
  const { t } = useLingui()
  const [look, setLook] = useState<"desktop" | "phone" | "dark">("desktop")
  const render = useRender(doc ? { document: doc, inbox_id: inboxId, locale } : null)
  return (
    <section aria-label={t`Preview`} className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <PersonAvatar name={sender || "?"} />
        <p className="flex min-w-0 flex-1 flex-col text-sm">
          <span className="truncate">{sender || t`Your name`}</span>
          <span className="truncate font-medium" dir="auto">
            {asSeen(subject) || t`The subject`}
          </span>
          <span className="truncate text-muted-foreground" dir="auto">
            {asSeen(preheader) || t`The first line of the mail shows here when there is no preview text.`}
          </span>
        </p>
        <Choices
          size="sm"
          label={t`Preview`}
          value={look}
          options={[
            ["desktop", t`Desktop`],
            ["phone", t`Phone`],
            ["dark", t`Dark`],
          ]}
          onChange={setLook}
        />
      </div>
      <div className="max-h-[70svh] overflow-y-auto rounded-xl border bg-muted">
        {doc ? (
          <Preview
            html={render.data?.html}
            width={doc.theme.width}
            phone={look === "phone"}
            dark={look === "dark"}
            error={render.error}
            stale={render.isPlaceholderData}
          />
        ) : (
          <EmptyPage
            icon={<MailIcon />}
            title={picked ? <Trans>Nothing to preview</Trans> : <Trans>No design yet</Trans>}
          />
        )}
      </div>
    </section>
  )
}
