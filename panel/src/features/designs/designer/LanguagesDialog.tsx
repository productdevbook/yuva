import { Trans, useLingui } from "@lingui/react/macro"
import { Trash2Icon } from "lucide-react"
import { useState } from "react"

import { IconButton } from "@/components/IconButton"
import { LanguagePicker } from "@/components/LanguagePicker"
import { PanelDialog } from "@/components/PanelDialog"
import { PickSelect } from "@/components/PickSelect"
import { Button } from "@/components/ui/button"
import { DialogFooter } from "@/components/ui/dialog"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { useDesigner } from "@/features/designs/designer/context"
import type { Doc } from "@/features/designs/doc"
import {
  addVersion,
  fallbackOf,
  MAX_VERSIONS,
  removeVersion,
  sameTag,
  setTranslation,
  versions,
} from "@/features/designs/versions"
import { useConfirm } from "@/lib/confirm"
import { canonicalTag, useLanguageName } from "@/lib/format"

const setBase =
  (tag: string) =>
  (d: Doc): Doc => ({
    ...d,
    locale: tag,
    fallback_locale: sameTag(d.fallback_locale, d.locale) ? tag : d.fallback_locale,
  })

export function LanguagesDialog({ suggested, onClose }: { suggested: string; onClose: () => void }) {
  const { t } = useLingui()
  const { original, locale, setLocale, setDoc } = useDesigner()
  const name = useLanguageName()
  const [confirm, dialog] = useConfirm()
  const [picked, setPicked] = useState(() => original.locale ?? canonicalTag(suggested) ?? "en")
  const tags = versions(original)
  const base = tags[0] ?? picked
  return (
    <PanelDialog
      title={<Trans>Languages</Trans>}
      description={
        <Trans>
          The new version starts with the texts of the base language. Layout, images and links stay shared; you
          translate only the texts.
        </Trans>
      }
      onClose={onClose}
    >
      <FieldGroup className="max-h-[60svh] overflow-y-auto p-1">
        <Field>
          <FieldLabel htmlFor="design-base">
            <Trans>Base language</Trans>
          </FieldLabel>
          <LanguagePicker
            id="design-base"
            label={t`Base language`}
            value={base}
            exclude={tags.slice(1)}
            onChange={(tag) => (tags.length > 0 ? setDoc(setBase(tag)) : setPicked(tag))}
          />
          <FieldDescription>
            <Trans>The language the blocks are written in. Layout, images and links come from it.</Trans>
          </FieldDescription>
        </Field>
        {tags.length > 1 && (
          <Field>
            <FieldLabel htmlFor="design-fallback">
              <Trans>Fallback language</Trans>
            </FieldLabel>
            <PickSelect
              id="design-fallback"
              value={fallbackOf(original) ?? base}
              options={tags.map((tag) => [tag, name(tag)])}
              onChange={(v) => setDoc((d) => ({ ...d, fallback_locale: v === d.locale ? undefined : v }))}
            />
            <FieldDescription>
              <Trans>For contacts without a language, or whose language has no version.</Trans>
            </FieldDescription>
          </Field>
        )}
        {tags.slice(1).map((tag) => {
          const language = name(tag)
          const direction = original.translations?.[tag]?.direction
          return (
            <Field key={tag}>
              <FieldLabel htmlFor={`direction-${tag}`}>{language}</FieldLabel>
              <div className="flex items-center gap-1">
                <PickSelect
                  id={`direction-${tag}`}
                  label={t`Writing direction`}
                  value={direction === "ltr" || direction === "rtl" ? direction : "same"}
                  options={[
                    ["same", t`As the base`],
                    ["ltr", t`Left to right`],
                    ["rtl", t`Right to left`],
                  ]}
                  onChange={(v) =>
                    setDoc((d) =>
                      setTranslation(d, tag, (x) => ({
                        ...x,
                        direction: v === "ltr" || v === "rtl" ? v : undefined,
                      }))
                    )
                  }
                />
                <IconButton
                  label={t`Remove ${language}`}
                  onClick={() =>
                    confirm({
                      title: t`Remove ${language} and its texts?`,
                      description: t`Contacts who would get it get the fallback language instead.`,
                      confirm: t`Remove ${language}`,
                      run: () => {
                        setDoc((d) => removeVersion(d, tag))
                        if (locale === tag) setLocale(null)
                      },
                    })
                  }
                >
                  <Trash2Icon />
                </IconButton>
              </div>
            </Field>
          )
        })}
        {tags.length <= MAX_VERSIONS && (
          <Field>
            <FieldLabel htmlFor="design-add-language">
              <Trans>Add a language</Trans>
            </FieldLabel>
            <LanguagePicker
              id="design-add-language"
              label={t`Add a language`}
              value=""
              exclude={[base, ...tags]}
              onChange={(tag) => {
                setDoc((d) => addVersion(d, tag, base))
                setLocale(tag)
                onClose()
              }}
            />
          </Field>
        )}
      </FieldGroup>
      <DialogFooter>
        <Button onClick={onClose}>
          <Trans>Done</Trans>
        </Button>
      </DialogFooter>
      {dialog}
    </PanelDialog>
  )
}
