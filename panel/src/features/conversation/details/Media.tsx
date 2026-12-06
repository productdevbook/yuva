import { Trans } from "@lingui/react/macro"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Section } from "@/features/conversation/details/Section"
import { Files } from "@/features/conversation/messages/Files"
import type { Message } from "@/lib/api"

const LINK = /https?:\/\/[^\s<>"'`]+[^\s<>"'`.,;:!?)\]]/g

export function Media({ messages }: { messages: Message[] }) {
  const [open, setOpen] = useState(false)
  const items = messages.filter((m) => !m.draft && m.kind !== "event")
  const files = items.flatMap((m) => m.attachments)
  const links = [...new Set(items.flatMap((m) => m.body.match(LINK) ?? []))]
  const total = files.length + links.length
  if (total === 0) return null
  return (
    <Section title={<Trans>Media, links and docs</Trans>}>
      {!open && (
        <Button variant="outline" size="xs" className="self-start" onClick={() => setOpen(true)}>
          <Trans>Show</Trans> ({total})
        </Button>
      )}
      {open && (
        <>
          <Files items={files} />
          {links.map((url) => (
            <a
              key={url}
              href={url}
              target="_blank"
              rel="noreferrer noopener"
              className="truncate underline-offset-4 hover:underline"
            >
              {url.replace(/^https?:\/\//, "")}
            </a>
          ))}
        </>
      )}
    </Section>
  )
}
