import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { LinkButton } from "@/components/LinkButton"
import { PanelDialog } from "@/components/PanelDialog"
import { ProductMark } from "@/components/ProductMark"
import { RadioCards } from "@/components/RadioCards"
import { Button } from "@/components/ui/button"
import { FieldGroup, FieldLegend, FieldSet } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { idempotencyKey } from "@/features/settings/idempotency"
import { chatErrorField } from "@/features/settings/products/chatForm"
import { channelTabLink } from "@/features/settings/products/channelState"
import { emailErrorField } from "@/features/settings/products/emailForm"
import { channelBody, channelDraft } from "@/features/setup/channelDraft"
import { ChannelFields } from "@/features/setup/ChannelFields"
import { InstallCode } from "@/features/setup/InstallCode"
import { KINDS, useKindText, type Kind } from "@/features/setup/kinds"
import { api, unwrap, type Channel, type Inbox } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { cn, newId } from "@/lib/utils"

export function AddChannelDialog({ products, onClose }: { products: Inbox[]; onClose: () => void }) {
  const { t } = useLingui()
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  const text = useKindText()
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [kind, setKind] = useState<Kind>("email")
  const [target, setTarget] = useState(products[0]?.id ?? "")
  const [d, setD] = useState(channelDraft)
  const [key] = useState(newId)
  const [done, setDone] = useState<Channel | null>(null)
  const offered = products.filter((i) => kind === "email" || i.purpose !== "mail")
  const inbox = offered.find((i) => i.id === target) ?? offered[0]
  const body = channelBody(kind, d, { product: inbox?.name ?? "", kind: text[kind][0] })
  const save = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST("/v1/inboxes/{inboxId}/channels", {
          params: {
            path: { inboxId: inbox!.id },
            header: { "Idempotency-Key": idempotencyKey(key, "channel", [inbox!.id, body]) },
          },
          body: body!,
        })
      ),
    onSuccess: (channel) => {
      void qc.invalidateQueries({ queryKey: keys.channels(ws, channel.inbox_id) })
      void qc.invalidateQueries({ queryKey: keys.home(ws) })
      qc.setQueryData(keys.channel(ws, channel.id), channel)
      setDone(channel)
      setStep(3)
    },
  })
  const fieldError = emailErrorField(save.error) ?? chatErrorField(save.error)
  const steps = 3
  return (
    <PanelDialog
      title={
        <Trans>
          Add channel · {step} / {steps}
        </Trans>
      }
      className="sm:max-w-[560px]"
      onClose={() => !save.isPending && onClose()}
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault()
          if (step === 1) setStep(2)
          else if (step === 2 && body && inbox && !save.isPending) save.mutate()
          else if (step === 3) onClose()
        }}
      >
        <div className="-m-1 flex max-h-[65svh] flex-col gap-4 overflow-y-auto p-1">
          {step === 1 && (
            <>
              <p className="text-ink-quiet">
                <Trans>Where will your customers write to you from?</Trans>
              </p>
              <RadioCards<Kind>
                id="add-channel-kind"
                label={t`Channel`}
                value={kind}
                options={KINDS.map((k) => ({ value: k, title: text[k][0], hint: text[k][1] }))}
                onChange={(k) => {
                  save.reset()
                  setKind(k)
                }}
              />
            </>
          )}
          {step === 2 && (
            <FieldGroup>
              <FieldSet>
                <FieldLegend variant="label">
                  <Trans>Which product?</Trans>
                </FieldLegend>
                <div role="radiogroup" aria-label={t`Which product?`} className="flex flex-wrap gap-2">
                  {offered.map((i) => (
                    <Button
                      key={i.id}
                      type="button"
                      role="radio"
                      aria-checked={i.id === inbox?.id}
                      variant="outline"
                      size="sm"
                      className={cn(i.id === inbox?.id && "border-primary bg-primary/5")}
                      onClick={() => {
                        save.reset()
                        setTarget(i.id)
                      }}
                    >
                      <ProductMark inbox={i} size="xs" />
                      <bdi>{i.name}</bdi>
                    </Button>
                  ))}
                </div>
              </FieldSet>
              <ChannelFields
                kind={kind}
                d={d}
                error={save.error}
                set={(p) => {
                  save.reset()
                  setD((x) => ({ ...x, ...p }))
                }}
              />
              <ErrorAlert error={fieldError ? null : save.error} />
            </FieldGroup>
          )}
          {step === 3 && done && (
            <>
              <p>
                {kind === "email" ? (
                  <Trans>Channel added. So the e-mail you send does not land in spam, add the DNS records.</Trans>
                ) : kind === "api" ? (
                  <Trans>Channel added.</Trans>
                ) : (
                  <Trans>Channel added. Add this code:</Trans>
                )}
              </p>
              {(kind === "chat" || kind === "app" || kind === "docs") && (
                <InstallCode channel={done} docs={kind === "docs"} />
              )}
            </>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t pt-4">
          {step === 2 && (
            <Button type="button" variant="outline" onClick={() => setStep(1)}>
              <Trans>Back</Trans>
            </Button>
          )}
          <span className="ms-auto flex flex-wrap gap-2">
            {step === 3 && done && (kind === "email" || kind === "api") && (
              <LinkButton variant="outline" to={channelTabLink(done, kind === "email" ? "deliverability" : "settings")}>
                {kind === "email" ? <Trans>Show DNS records</Trans> : <Trans>Open the channel</Trans>}
              </LinkButton>
            )}
            <Button
              type="submit"
              disabled={(step === 2 && (!body || !inbox)) || save.isPending || offered.length === 0}
            >
              {save.isPending && <Spinner data-icon="inline-start" />}
              {step === 1 ? <Trans>Continue</Trans> : step === 2 ? <Trans>Add channel</Trans> : <Trans>Done</Trans>}
            </Button>
          </span>
        </div>
      </form>
    </PanelDialog>
  )
}
