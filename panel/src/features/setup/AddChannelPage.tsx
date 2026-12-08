import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { Navigate, useLocation, useNavigate } from "react-router"

import { ErrorAlert } from "@/components/ErrorAlert"
import { RowSkeletons } from "@/components/RowSkeletons"
import { Button } from "@/components/ui/button"
import { FieldGroup } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { IconCards } from "@/features/auth/IconCards"
import { ColorField } from "@/features/settings/ColorField"
import { idempotencyKey } from "@/features/settings/idempotency"
import { PickField, TextField } from "@/features/settings/inputs"
import { chatErrorField } from "@/features/settings/products/chatForm"
import { ModeField, PurposeField } from "@/features/settings/products/ChatTab"
import { createInbox } from "@/features/settings/products/createInbox"
import { emailErrorField } from "@/features/settings/products/emailForm"
import { SecretDialog } from "@/features/settings/SecretDialog"
import { channelBody, channelDraft } from "@/features/setup/channelDraft"
import { ChannelFields } from "@/features/setup/ChannelFields"
import { KindIcon, KINDS, useKindText, type Kind } from "@/features/setup/kinds"
import { OwnerField } from "@/features/setup/OwnerField"
import { ProductRow } from "@/features/setup/ProductRow"
import { NextSteps, SetupFrame, StepBox } from "@/features/setup/SetupFrame"
import { SetupPreview } from "@/features/setup/SetupPreview"
import { api, unwrap, type Channel, type InboxPurpose } from "@/lib/api"
import { keys } from "@/lib/keys"
import { managesInbox } from "@/lib/mailbox"
import { productColor } from "@/lib/products"
import { useSession } from "@/lib/session"
import { newId } from "@/lib/utils"
import { useInboxes } from "@/lib/workspace"

const NEW = "new"

function AddChannel({ inboxId, kind: asked, mail }: { inboxId: string; kind?: Kind; mail?: boolean }) {
  const { t } = useLingui()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const state = useLocation().state as { back?: string } | null
  const { workspaceId: ws, canManage, membership } = useSession()
  const inboxes = (useInboxes().data ?? []).filter((i) => managesInbox(i, canManage))
  const text = useKindText()
  const [target, setTarget] = useState(inboxId)
  const [step, setStep] = useState<"product" | "channel">(inboxId === NEW ? "product" : "channel")
  const [product, setProduct] = useState({
    name: "",
    color: "#3b82f6",
    mode: "live" as "live" | "async",
    purpose: (mail || !canManage ? "mail" : "support") as InboxPurpose,
    owner: canManage ? undefined : (membership.member_id as string | undefined),
  })
  const [picked, setPicked] = useState<Kind>(asked ?? "chat")
  const [d, setD] = useState(channelDraft)
  const [key] = useState(newId)
  const [made, setMade] = useState<{ id: string; secret: string } | null>(null)
  const [done, setDone] = useState<Channel | null>(null)
  const fresh = target === NEW && !made
  const inbox = inboxes.find((i) => i.id === (made?.id ?? target))
  const purpose = target === NEW ? product.purpose : (inbox?.purpose ?? "support")
  const onlyMail = purpose === "mail"
  const kind = onlyMail ? "email" : picked
  const name = target === NEW ? product.name.trim() : (inbox?.name ?? "")
  const color = target === NEW || !inbox ? product.color : productColor(inbox)
  const mode = target === NEW ? product.mode : (inbox?.mode ?? "live")
  const body = channelBody(kind, d, { product: name, kind: text[kind][0] })
  const exit = state?.back ?? (inboxId === NEW ? "/settings/products" : `/settings/inboxes/${inboxId}`)
  const changeProduct = (p: Partial<typeof product>) => setProduct((x) => ({ ...x, ...p }))
  const open = (ch: Channel) => {
    if (ch.chat || ch.app) {
      void navigate(`/setup/${ch.inbox_id}/${ch.id}${kind === "docs" ? "?docs=1" : ""}`, { replace: true })
      return
    }
    void navigate(`/settings/inboxes/${ch.inbox_id}/channels/${ch.id}`, { replace: true })
  }
  const save = useMutation({
    mutationFn: async () => {
      let home = made
      if (target === NEW && !home) {
        const created = await createInbox(key, {
          name,
          mode: product.mode,
          purpose: product.purpose,
          branding: { color: product.color },
          ...(product.purpose === "mail" && product.owner ? { owner_member_id: product.owner } : {}),
        })
        home = { id: created.inbox.id, secret: created.identity_secret }
        setMade(home)
        void qc.invalidateQueries({ queryKey: keys.inboxes(ws) })
      }
      const id = home?.id ?? target
      const channel = await unwrap(
        api.POST("/v1/inboxes/{inboxId}/channels", {
          params: {
            path: { inboxId: id },
            header: { "Idempotency-Key": idempotencyKey(key, "channel", [id, body]) },
          },
          body: body!,
        })
      )
      return { channel, shown: !!home && kind !== "email" }
    },
    onSuccess: ({ channel, shown }) => {
      void qc.invalidateQueries({ queryKey: keys.channels(ws, channel.inbox_id) })
      void qc.invalidateQueries({ queryKey: keys.home(ws) })
      qc.setQueryData(keys.channel(ws, channel.id), channel)
      if (shown) setDone(channel)
      else open(channel)
    },
  })
  const fieldError = emailErrorField(save.error) ?? chatErrorField(save.error)
  const productReady = !!name && !(fresh && onlyMail && product.owner === "")
  const ready = !!body && productReady
  const preview = (
    <SetupPreview
      name={name}
      color={color}
      kind={kind}
      live={mode === "live"}
      purpose={purpose}
      body={body}
      fresh={fresh}
    />
  )

  if (step === "product")
    return (
      <SetupFrame
        step="product"
        exit={exit}
        title={inboxId === NEW ? <Trans>Add a product</Trans> : <Trans>Which product is it for?</Trans>}
        text={<Trans>Customers see the product's name and colour in the chat, in your apps and on e-mails.</Trans>}
        preview={preview}
      >
        <StepBox
          foot={
            <Button disabled={!productReady} onClick={() => setStep("channel")}>
              <Trans>Continue</Trans>
            </Button>
          }
        >
          <FieldGroup>
            {inboxes.length > 0 && !made && (
              <PickField
                id="setup-product"
                label={<Trans>Which product is it for?</Trans>}
                value={target}
                options={[...inboxes.map((i) => [i.id, i.name] as const), [NEW, t`A new product`]]}
                onChange={setTarget}
              />
            )}
            {fresh && (
              <>
                <TextField
                  id="setup-name"
                  label={<Trans>Product name</Trans>}
                  hint={<Trans>Customers see this name in the chat, in your apps and on e-mails.</Trans>}
                  autoFocus
                  required
                  maxLength={200}
                  placeholder={t`For example Fieldnote`}
                  value={product.name}
                  onChange={(next) => changeProduct({ name: next })}
                />
                <ColorField
                  id="setup-color"
                  label={<Trans>Colour</Trans>}
                  value={product.color}
                  onChange={(next) => changeProduct({ color: next })}
                />
                {canManage && (
                  <PurposeField
                    value={product.purpose}
                    onChange={(next) => changeProduct({ purpose: next, owner: undefined })}
                  />
                )}
                {onlyMail ? (
                  <OwnerField value={product.owner} onChange={(owner) => changeProduct({ owner })} />
                ) : (
                  <ModeField value={product.mode} onChange={(next) => changeProduct({ mode: next })} />
                )}
              </>
            )}
          </FieldGroup>
        </StepBox>
        <NextSteps from="product" />
      </SetupFrame>
    )

  return (
    <SetupFrame
      step="channel"
      exit={exit}
      title={name ? <Trans>Where should customers write to {name}?</Trans> : <Trans>Add a channel</Trans>}
      text={<Trans>Pick one channel for now; add the others later from the product's channels.</Trans>}
      preview={preview}
    >
      <div className="overflow-hidden rounded-xl border bg-card">
        <ProductRow
          name={name}
          color={color}
          purpose={purpose}
          mode={mode}
          action={
            !made && (
              <Button variant="ghost" size="sm" onClick={() => setStep("product")}>
                <Trans>Edit</Trans>
              </Button>
            )
          }
        />
      </div>
      {!onlyMail && (
        <StepBox title={<Trans>Channel</Trans>}>
          <IconCards<Kind>
            id="setup-kind"
            label={t`Channel`}
            columns="sm:grid-cols-2"
            value={kind}
            options={KINDS.map((k) => ({ value: k, icon: <KindIcon kind={k} />, title: text[k][0], hint: text[k][1] }))}
            onChange={(next) => {
              save.reset()
              setPicked(next)
            }}
          />
        </StepBox>
      )}
      <StepBox
        title={text[kind][0]}
        text={text[kind][1]}
        foot={
          <>
            <span className="me-auto">
              <Trans>Nothing is created until you press Create channel.</Trans>
            </span>
            {!made && (
              <Button variant="outline" onClick={() => setStep("product")}>
                <Trans>Back</Trans>
              </Button>
            )}
            <Button type="submit" form="setup-channel" disabled={!ready || save.isPending}>
              {save.isPending && <Spinner data-icon="inline-start" />}
              <Trans>Create channel</Trans>
            </Button>
          </>
        }
      >
        <form
          id="setup-channel"
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault()
            if (ready && !save.isPending) save.mutate()
          }}
        >
          <FieldGroup>
            <ChannelFields
              kind={kind}
              d={d}
              error={save.error}
              set={(p) => {
                save.reset()
                setD((x) => ({ ...x, ...p }))
              }}
            />
          </FieldGroup>
          <ErrorAlert error={fieldError ? null : save.error} />
        </form>
      </StepBox>
      <NextSteps from="channel" />
      {done && made && (
        <SecretDialog
          title={<Trans>For signed-in users: the identity secret, shown only now</Trans>}
          description={
            <Trans>
              Your backend signs identity tokens with it so customers write as themselves. Keep it on your server; you
              can rotate it in the inbox settings.
            </Trans>
          }
          secret={made.secret}
          onClose={() => open(done)}
        />
      )}
    </SetupFrame>
  )
}

export function AddChannelPage({ inboxId, kind, mail }: { inboxId?: string; kind?: Kind; mail?: boolean }) {
  const { canManage } = useSession()
  const inboxes = useInboxes()
  if (inboxes.isPending) return <RowSkeletons count={4} />
  const own = (inboxes.data ?? []).filter((i) => managesInbox(i, canManage))
  const target = inboxId ?? own.find((i) => (mail ? i.purpose === "mail" : i.purpose !== "mail"))?.id ?? NEW
  if (target !== NEW && !own.some((i) => i.id === target)) return <Navigate to="/settings/products" replace />
  return <AddChannel key={target} inboxId={target} kind={kind} mail={mail} />
}
