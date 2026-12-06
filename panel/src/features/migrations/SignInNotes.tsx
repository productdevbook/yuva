import { Trans, useLingui } from "@lingui/react/macro"

import { CopyText } from "@/components/CopyText"

export function AdminConsent({ url, address }: { url: string; address: string }) {
  const { t } = useLingui()
  const message = t`Hello, I am moving the mailbox ${address} to Yuva, our support inbox. Our Microsoft 365 organization lets only an admin allow apps. Please open this link as an admin and accept, so Yuva may read the mailbox over IMAP: ${url}`
  return (
    <div className="flex w-full flex-col gap-2">
      <span className="font-medium">
        <Trans>Link for your Microsoft 365 admin</Trans>
      </span>
      <CopyText value={url} />
      <span className="font-medium">
        <Trans>Message for your admin</Trans>
      </span>
      <CopyText value={message} />
    </div>
  )
}

export function ReadsOnly({
  microsoft,
  zendesk,
  provider,
  scopes,
}: {
  microsoft: boolean
  zendesk: boolean
  provider: string
  scopes: string
}) {
  return (
    <p className="text-sm text-muted-foreground">
      {microsoft ? (
        <Trans>
          Microsoft's consent page asks you to allow “Read and write access to mailboxes via IMAP”, because Microsoft
          has no read-only IMAP permission. Yuva still only reads: its connection refuses every command that could
          delete, move or mark mail, and Yuva deletes its token when the migration ends.
        </Trans>
      ) : (
        <>
          <Trans>
            Yuva only reads. Besides signing in, its connection sends {provider} nothing but read requests, so no
            ticket, customer or setting changes.
          </Trans>{" "}
          {zendesk ? (
            <Trans>Yuva asks for the scope {scopes} and refuses a sign-in that grants more.</Trans>
          ) : (
            <Trans>
              Help Scout has no read-only permission, so the app could change data; Yuva's connection refuses every
              request that is not a read.
            </Trans>
          )}{" "}
          <Trans>Yuva deletes its token when the migration ends.</Trans>
        </>
      )}
    </p>
  )
}
