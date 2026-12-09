import { Trans, useLingui } from "@lingui/react/macro"
import { ChevronDownIcon } from "lucide-react"
import { Suspense, useState } from "react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { FieldError } from "@/components/ui/field"
import { useContact } from "@/features/contact/queries"
import { blocksSend, useDesignCheck, type DesignPick } from "@/features/conversation/design"
import { useDesignLocales } from "@/features/designs/queries"
import { useErrorText } from "@/lib/errors"
import { useLanguageName } from "@/lib/format"
import { lazy } from "@/lib/lazy"

const DesignPreview = lazy(() =>
  import("@/features/conversation/composer/DesignPreview").then((m) => ({ default: m.DesignPreview }))
)

const main = (tag: string) => tag.split("-")[0].toLowerCase()

export function DesignChip({
  pick,
  onChange,
  conversationId,
  contactId,
  body,
}: {
  pick: DesignPick
  onChange: (d: DesignPick | undefined) => void
  conversationId?: string
  contactId?: string
  body: string
}) {
  const { t } = useLingui()
  const errorText = useErrorText()
  const language = useLanguageName()
  const [previewing, setPreviewing] = useState(false)
  const check = useDesignCheck(conversationId, pick)
  const locales = useDesignLocales(pick.id)
  const contact = useContact(contactId).data
  const tag = pick.locale ?? check.data?.locale
  const tagName = tag ? language(tag) : ""
  const fallback = !pick.locale && !!tag && !!contact && (!contact.locale || main(contact.locale) !== main(tag))
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button type="button" variant="secondary" size="xs" className="max-w-full" />}>
          <span className="truncate">
            {pick.name}
            {locales.length > 0 && tagName && ` · ${fallback ? t`Fallback: ${tagName}` : tagName}`}
          </span>
          <ChevronDownIcon data-icon="inline-end" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-64">
          {conversationId && (
            <DropdownMenuItem onClick={() => setPreviewing(true)}>
              <Trans>Preview</Trans>
            </DropdownMenuItem>
          )}
          <DropdownMenuItem variant="destructive" onClick={() => onChange(undefined)}>
            <Trans>Remove</Trans>
          </DropdownMenuItem>
          {locales.length > 0 && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuLabel>
                  <Trans>Language of the design</Trans>
                </DropdownMenuLabel>
                <DropdownMenuRadioGroup
                  value={pick.locale ?? ""}
                  onValueChange={(v) => onChange({ ...pick, locale: v || undefined })}
                >
                  <DropdownMenuRadioItem closeOnClick value="">
                    <Trans>The contact’s language</Trans>
                  </DropdownMenuRadioItem>
                  {locales.map((l) => (
                    <DropdownMenuRadioItem closeOnClick key={l} value={l}>
                      {language(l)}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuGroup>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {check.isError && blocksSend(check.error) && <FieldError>{errorText(check.error)}</FieldError>}
      {check.data?.footer === "outreach" && (
        <span className="text-xs text-muted-foreground">
          <Trans>This first mail carries an unsubscribe link.</Trans>
        </span>
      )}
      <Suspense fallback={null}>
        {previewing && conversationId && (
          <DesignPreview conversationId={conversationId} pick={pick} body={body} onClose={() => setPreviewing(false)} />
        )}
      </Suspense>
    </>
  )
}
