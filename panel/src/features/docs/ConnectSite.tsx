import { Trans, useLingui } from "@lingui/react/macro"
import { ExternalLinkIcon, MessageSquareIcon } from "lucide-react"
import { useState } from "react"

import { Choices } from "@/components/Choices"
import { CopyText } from "@/components/CopyText"
import { ErrorAlert } from "@/components/ErrorAlert"
import { LinkButton } from "@/components/LinkButton"
import { PanelDialog } from "@/components/PanelDialog"
import { PickSelect } from "@/components/PickSelect"
import { RowSkeletons } from "@/components/RowSkeletons"
import { Button } from "@/components/ui/button"
import { DialogFooter } from "@/components/ui/dialog"
import { FieldGroup } from "@/components/ui/field"
import { useInboxChannels } from "@/features/broadcasts/listQueries"
import { docsSnippet, type Stack } from "@/features/docs/snippets"
import { LinkField } from "@/features/linking/LinkForm"
import { Notice } from "@/features/public/Notice"
import { useProductInbox } from "@/lib/products"
import { isSupport, useInboxes } from "@/lib/workspace"

const GUIDE = "https://github.com/productdevbook/yuva/blob/main/docs/documentation-pages.md"

export function ConnectSite({ onClose }: { onClose: () => void }) {
  const { t } = useLingui()
  const inboxes = (useInboxes().data ?? []).filter(isSupport)
  const scope = useProductInbox()
  const [picked, setPicked] = useState(scope)
  const inboxId = picked || inboxes[0]?.id || ""
  const channels = useInboxChannels(inboxId)
  const chats = (channels.data ?? []).filter((c) => c.chat)
  const [channelId, setChannelId] = useState("")
  const channel = chats.find((c) => c.id === channelId) ?? chats[0]
  const [stack, setStack] = useState<Stack>("html")
  return (
    <PanelDialog
      title={<Trans>Connect your documentation</Trans>}
      description={
        <Trans>
          Put these two elements under every page. Readers rate the page and ask questions there, and you answer here.
        </Trans>
      }
      className="max-h-[90svh] overflow-y-auto sm:max-w-xl"
      onClose={onClose}
    >
      <FieldGroup>
        {inboxes.length > 1 && (
          <LinkField id="docs-product" label={<Trans>Product</Trans>}>
            <PickSelect
              id="docs-product"
              value={inboxId}
              options={inboxes.map((i) => [i.id, i.name])}
              onChange={(id) => {
                setPicked(id)
                setChannelId("")
              }}
            />
          </LinkField>
        )}
        {chats.length > 1 && (
          <LinkField id="docs-channel" label={<Trans>Chat channel</Trans>}>
            <PickSelect
              id="docs-channel"
              value={channel?.id ?? ""}
              options={chats.map((c) => [c.id, c.name])}
              onChange={setChannelId}
            />
          </LinkField>
        )}
      </FieldGroup>
      {channels.isLoading ? (
        <RowSkeletons count={2} />
      ) : channels.error ? (
        <ErrorAlert error={channels.error} />
      ) : channel?.chat ? (
        <>
          <Choices
            label={t`Site generator`}
            value={stack}
            options={[
              ["html", "HTML"],
              ["nuxt", "Nuxt"],
              ["react", "React"],
              ["shadcn", "shadcn"],
            ]}
            onChange={setStack}
          />
          <CopyText value={docsSnippet(stack, window.location.origin, channel.chat.public_key)} />
        </>
      ) : (
        <Notice
          icon={<MessageSquareIcon />}
          actions={
            <LinkButton variant="outline" size="sm" to={`/setup/${inboxId}/add/chat`}>
              <Trans>Add a web chat channel</Trans>
            </LinkButton>
          }
        >
          <Trans>The elements use the product’s web chat, and it has none yet.</Trans>
        </Notice>
      )}
      <DialogFooter>
        <Button
          variant="outline"
          nativeButton={false}
          render={<a href={GUIDE} target="_blank" rel="noreferrer" aria-label={t`Read the guide`} />}
        >
          <Trans>Read the guide</Trans>
          <ExternalLinkIcon data-icon="inline-end" />
        </Button>
        <Button onClick={onClose}>
          <Trans>Done</Trans>
        </Button>
      </DialogFooter>
    </PanelDialog>
  )
}
