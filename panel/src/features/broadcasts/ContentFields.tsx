import { Trans, useLingui } from "@lingui/react/macro"

import { Choices } from "@/components/Choices"
import { LinkButton } from "@/components/LinkButton"
import { PickSelect } from "@/components/PickSelect"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group"
import { useScoped } from "@/features/broadcasts/useScoped"
import type { Editing } from "@/features/broadcasts/useDraftEditing"
import type { Doc } from "@/features/designs/doc"
import { designLink, useDesigns } from "@/features/designs/designQueries"
import { versions } from "@/features/designs/versions"
import { useLanguageName } from "@/lib/format"
import { useSession } from "@/lib/session"

const NONE = "none"
const MAX = 300
const MERGE = '{{ contact.first_name | "there" }}'

function DesignField({ edit }: { edit: Editing }) {
  const { t } = useLingui()
  const { b, d, set, locked } = edit
  const at = useScoped()
  const designs = useDesigns("", "", false)
  const options = (designs.data?.pages.flatMap((p) => p.items) ?? [])
    .filter((x) => !x.inbox_id || x.inbox_id === b.inbox_id)
    .map((x): [string, string] => [x.id, x.name])
  const unknown = d.design_id && designs.data && !options.some(([id]) => id === d.design_id)
  return (
    <Field>
      <FieldLabel htmlFor="broadcast-design">
        <Trans>Design</Trans>
      </FieldLabel>
      <div className="flex gap-2">
        <div className="min-w-0 flex-1">
          <PickSelect
            id="broadcast-design"
            value={d.design_id || NONE}
            disabled={locked("content")}
            options={[
              [NONE, t`No design yet`],
              ...options,
              ...(unknown ? [[d.design_id, t`A design of another inbox or archived`] as [string, string]] : []),
            ]}
            onChange={(id) => {
              const design_id = id === NONE ? "" : id
              set({ design_id }, { design_id: design_id || null }, 0)
            }}
          />
        </div>
        {d.design_id ? (
          <LinkButton variant="outline" to={at(designLink(d.design_id))}>
            <Trans>Edit design</Trans>
          </LinkButton>
        ) : (
          !locked("content") && (
            <LinkButton variant="outline" to={at("/broadcasts/designs/new")}>
              <Trans>New design</Trans>
            </LinkButton>
          )
        )}
      </div>
      <FieldDescription>
        <Trans>
          The design is frozen when you schedule the broadcast. Changing the design later does not change mail that is
          already scheduled or sent.
        </Trans>
      </FieldDescription>
    </Field>
  )
}

function LineField({
  id,
  label,
  value,
  placeholder,
  disabled,
  soft = MAX,
  hint,
  onChange,
}: {
  id: string
  label: React.ReactNode
  value: string
  placeholder: string
  disabled: boolean
  soft?: number
  hint: React.ReactNode
  onChange: (value: string) => void
}) {
  const n = [...value].length
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <InputGroup>
        <InputGroupInput
          id={id}
          dir="auto"
          value={value}
          maxLength={MAX}
          disabled={disabled}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
        />
        {n > 0 && (
          <InputGroupAddon align="inline-end">
            <InputGroupText className={n > soft ? "text-warn tabular-nums" : "tabular-nums"}>
              {n}/{soft}
            </InputGroupText>
          </InputGroupAddon>
        )}
      </InputGroup>
      <FieldDescription>{hint}</FieldDescription>
    </Field>
  )
}

export function ContentFields({
  edit,
  doc,
  version,
  onVersion,
}: {
  edit: Editing
  doc: Doc | undefined
  version: string | null
  onVersion: (tag: string | null) => void
}) {
  const { t } = useLingui()
  const { canManage } = useSession()
  const language = useLanguageName()
  const { d, locked, setText } = edit
  const tags = doc ? versions(doc) : []
  const own = version ? d.translations[version] : undefined
  const baseLanguage = tags.length > 0 ? language(tags[0]) : ""
  const inherited =
    (version ? doc?.translations?.[version]?.preheader : undefined) || (version && d.preheader) || doc?.preheader
  return (
    <>
      {canManage && <DesignField edit={edit} />}
      {tags.length > 1 && (
        <Choices
          label={t`Language`}
          value={version ?? tags[0]}
          options={tags.map((tag) => [tag, language(tag)] as const)}
          onChange={(tag) => onVersion(tag === tags[0] ? null : tag)}
        />
      )}
      <LineField
        id="broadcast-subject"
        label={<Trans>Subject</Trans>}
        value={version ? (own?.subject ?? "") : d.subject}
        placeholder={version ? d.subject : t`What is new in October`}
        disabled={locked("content")}
        soft={80}
        hint={
          version ? (
            <Trans>Empty uses the {baseLanguage} subject. Merge fields work here too.</Trans>
          ) : (
            <Trans>Merge fields work here too, for example {MERGE}.</Trans>
          )
        }
        onChange={(v) => setText(version, "subject", v)}
      />
      <LineField
        id="broadcast-preheader"
        label={<Trans>Preview text</Trans>}
        value={version ? (own?.preheader ?? "") : d.preheader}
        placeholder={inherited || t`A line that makes people open it`}
        disabled={locked("content")}
        hint={<Trans>Shown after the subject in most inboxes. Empty uses the design’s own.</Trans>}
        onChange={(v) => setText(version, "preheader", v)}
      />
    </>
  )
}
