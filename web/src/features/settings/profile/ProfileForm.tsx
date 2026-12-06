import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

import { toast } from "@/components/common"
import { useErrorText } from "@/components/common/text"
import { useSaveBarEntry } from "@/components/common/SaveBar"
import { Input } from "@/components/ui/input"
import { SettingsGroup, SettingsRow } from "@/components/common/SettingsGroup"
import { ChoiceSelect, Rows, Section } from "@/components/common/FormParts"
import { activate, locales } from "@/i18n"
import { api, unwrap, type Locale } from "@/lib/api"
import { keys } from "@/lib/keys"
import { meKey, useSession } from "@/lib/session"
import { useMembers } from "@/lib/workspace"

export function ProfileForm() {
  const { t } = useLingui()
  const qc = useQueryClient()
  const errorText = useErrorText()
  const { me, membership, workspaceId: ws } = useSession()
  const [name, setName] = useState(me.person.name)
  const mine = useMembers().data?.find((m) => m.id === membership.member_id)
  const [title, setTitle] = useState<string | null>(null)
  const saveTitle = useMutation({
    mutationFn: (value: string) =>
      unwrap(
        api.PATCH("/v1/members/{memberId}", {
          params: { path: { memberId: membership.member_id } },
          body: { title: value },
        })
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.members(ws) })
      setTitle(null)
    },
    onError: (e) => toast(errorText(e)),
  })
  const save = useMutation({
    mutationFn: (body: { name?: string; locale?: Locale }) => unwrap(api.PATCH("/v1/me", { body })),
    onSuccess: (data, body) => {
      qc.setQueryData(meKey, data)
      activate(data.person.locale)
      if (body.locale) toast(t`Saved`)
    },
    onError: (e) => toast(errorText(e)),
  })
  const newName = name.trim() !== me.person.name
  const newTitle = title !== null && title.trim() !== (mine?.title ?? "")
  const pending = save.isPending || saveTitle.isPending
  const submit = useSaveBarEntry({ enabled: (newName || newTitle) && !pending, pending })
  return (
    <Section>
      <SettingsGroup
        flush
        onSubmit={() => {
          if (newName) save.mutate({ name: name.trim() })
          if (newTitle) saveTitle.mutate(title.trim())
        }}
      >
        <Rows>
          <SettingsRow
            title={<Trans>Name</Trans>}
            description={<Trans>Shown to your team and to contacts</Trans>}
            htmlFor="name"
          >
            <Input
              id="name"
              value={name}
              maxLength={200}
              className="w-60 phone:w-40"
              onChange={(e) => setName(e.target.value)}
            />
          </SettingsRow>
          <SettingsRow
            title={<Trans>Job title</Trans>}
            description={<Trans>In {membership.workspace.name} only. Your signature can show it.</Trans>}
            htmlFor="job-title"
          >
            <Input
              id="job-title"
              value={title ?? mine?.title ?? ""}
              maxLength={100}
              disabled={!mine}
              className="w-60 phone:w-40"
              onChange={(e) => setTitle(e.target.value)}
            />
          </SettingsRow>
          <SettingsRow title={<Trans>E-mail</Trans>}>
            <span className="truncate text-body text-faint">{me.person.email}</span>
          </SettingsRow>
          <SettingsRow
            title={<Trans>Panel language</Trans>}
            description={<Trans>Also for sign-in and notification e-mails</Trans>}
            htmlFor="locale"
          >
            <ChoiceSelect<Locale>
              id="locale"
              label={t`Panel language`}
              value={me.person.locale}
              onChange={(v) => save.mutate({ locale: v })}
              options={Object.entries(locales) as [Locale, string][]}
            />
          </SettingsRow>
        </Rows>
        <button type="submit" hidden ref={submit} tabIndex={-1} aria-hidden />
      </SettingsGroup>
    </Section>
  )
}
