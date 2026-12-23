import { Trans, useLingui } from "@lingui/react/macro"
import { LockIcon, SendIcon } from "lucide-react"
import { Suspense, useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { Page } from "@/components/Page"
import { SheetPage } from "@/components/SheetPage"
import { useAddress } from "@/hooks/use-address"
import { PanelDialog } from "@/components/PanelDialog"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Activity } from "@/features/broadcasts/Activity"
import { AudienceFields } from "@/features/broadcasts/AudienceFields"
import { AudienceSummary } from "@/features/broadcasts/AudienceSummary"
import { useBroadcastTrail } from "@/features/broadcasts/BackToList"
import { BeforeYouSend, Part, TestBox } from "@/features/broadcasts/DraftParts"
import { Box } from "@/features/broadcasts/Box"
import { useAudienceCount, useReview } from "@/features/broadcasts/broadcastQueries"
import { BroadcastFacts } from "@/features/broadcasts/BroadcastFacts"
import { BroadcastLine } from "@/features/broadcasts/BroadcastLine"
import { BroadcastNav, useNeighbours } from "@/features/broadcasts/BroadcastNav"
import { BroadcastState } from "@/features/broadcasts/BroadcastState"
import { ContentCard } from "@/features/broadcasts/ContentCard"
import { ReadyCard } from "@/features/broadcasts/ReadyCard"
import { ContentFields } from "@/features/broadcasts/ContentFields"
import { GoneTagNotice, IncompleteNotice } from "@/features/broadcasts/Incomplete"
import { useInboxChannels } from "@/features/broadcasts/listQueries"
import { OptionFields } from "@/features/broadcasts/OptionFields"
import type { Spot } from "@/features/broadcasts/review"
import { addressOf } from "@/features/broadcasts/sender"
import { SaveLine } from "@/features/broadcasts/SaveLine"
import { SenderPart } from "@/features/broadcasts/SenderField"
import { useSignoff, useWithdrawSignoff } from "@/features/broadcasts/signoff/queries"
import { SignoffBox } from "@/features/broadcasts/signoff/SignoffBox"
import { StatusNotice } from "@/features/broadcasts/StatusNotice"
import { TestForm } from "@/features/broadcasts/TestForm"
import { BasisChoice, DelayField, TriggerEvent } from "@/features/broadcasts/TriggerFields"
import { useDeletion } from "@/features/broadcasts/useDeletion"
import { useDraftEditing } from "@/features/broadcasts/useDraftEditing"
import { useDuplication } from "@/features/broadcasts/useDuplication"
import { useScoped } from "@/features/broadcasts/useScoped"
import { ActionMenu } from "@/features/conversation/header/ActionMenu"
import { designLink, useDesign } from "@/features/designs/designQueries"
import { versions } from "@/features/designs/versions"
import type { Broadcast } from "@/lib/api"
import { lazy } from "@/lib/lazy"
import { usePageActions, type PageAction } from "@/lib/pageActions"
import { useInboxes } from "@/lib/workspace"

const MailPreview = lazy(() => import("@/features/broadcasts/MailPreview").then((m) => ({ default: m.MailPreview })))
const AnswerDialog = lazy(() =>
  import("@/features/broadcasts/signoff/AnswerDialog").then((m) => ({ default: m.AnswerDialog }))
)
const ReviewDialog = lazy(() => import("@/features/broadcasts/ReviewDialog").then((m) => ({ default: m.ReviewDialog })))

function focusIn(el: Element | null) {
  el?.scrollIntoView({ block: "center" })
  el?.querySelector<HTMLElement>("input, button, [role=combobox]")?.focus({ preventScroll: true })
}

function show(spot: Spot) {
  focusIn(document.getElementById(`broadcast-${spot}`) ?? document.getElementById("broadcast-audience"))
}

function showIncomplete() {
  focusIn(document.querySelector("[data-incomplete]"))
}

function showGoneTag() {
  focusIn(document.querySelector("[data-gone-tag]"))
}

export function DraftPage({ b, readOnly, onDone }: { b: Broadcast; readOnly: boolean; onDone?: () => void }) {
  const { t } = useLingui()
  const { navigate } = useRouter()
  const at = useScoped()
  const edit = useDraftEditing(b, readOnly)
  const { d, set, locked, auto, incomplete, goneTags } = edit
  const blocked = incomplete || goneTags.length > 0
  const triggered = b.kind === "triggered"
  const draft = b.state === "draft"
  const count = useAudienceCount(b, true)
  const review = useReview(b, draft)
  const inboxName = useInboxes().data?.find((i) => i.id === b.inbox_id)?.name ?? ""
  const channel = useInboxChannels(b.inbox_id).data?.find((c) => c.id === d.channel_id)
  const doc = useDesign(d.design_id).data?.document
  const [tab, setTab] = useState<string | null>(null)
  const version = tab && doc && versions(doc).indexOf(tab) > 0 ? tab : null
  const own = version ? d.translations[version] : undefined
  const [open, setOpen] = useState<"test" | "review" | "answer" | null>(null)
  const [activity, setActivity] = useState(false)
  const signoff = useSignoff(b, draft && !triggered).data
  const withdraw = useWithdrawSignoff(b.id)
  const pending = !!signoff && signoff.state !== "none"
  const answering = !!signoff?.can_answer && signoff.state === "requested"
  const [askDelete, deletion] = useDeletion(b)
  const duplicate = useDuplication(b, auto.flush)
  const trail = useBroadcastTrail(b)
  const once = !triggered && !onDone
  const people = d.audience.list_ids.length > 0 ? count.data?.recipients : undefined
  const neighbours = useNeighbours(b)
  const address = useAddress()
  const edit_ = once && !readOnly && address.params.get("edit") === "1"
  const setEdit = (on: boolean) => address.open({ edit: on ? "1" : "" })
  const reveal = (focus: () => void) => {
    setEdit(true)
    setTimeout(focus, 150)
  }
  const editing: PageAction[] =
    once && !readOnly ? [{ id: "broadcast-edit", label: t`Edit`, keys: "e", run: () => setEdit(true) }] : []
  const start = (what: "test" | "review" | "answer") => {
    if (incomplete && what !== "test") return once ? reveal(showIncomplete) : showIncomplete()
    if (goneTags.length > 0 && what === "review") return once ? reveal(showGoneTag) : showGoneTag()
    void auto.flush()
    setOpen(what)
  }
  const fix = (spot: Spot) => (spot === "test" ? start("test") : once ? reveal(() => show(spot)) : show(spot))
  const design: PageAction[] =
    d.design_id && !readOnly
      ? [
          {
            id: "broadcast-design",
            label: t`Edit design`,
            keys: "o",
            run: () => void navigate(at(designLink(d.design_id))),
          },
        ]
      : []
  const mine: PageAction[] =
    readOnly || !draft ? [] : [{ id: "broadcast-test", label: t`Send a test`, keys: "t", run: () => start("test") }]
  const remove: PageAction[] =
    readOnly || !draft ? [] : [{ id: "broadcast-delete", label: t`Delete draft`, run: askDelete, destructive: true }]
  const activityAction: PageAction[] = once
    ? [{ id: "broadcast-activity", label: t`Activity`, run: () => setActivity(true) }]
    : []
  const reviewName = triggered ? t`Review and start` : once ? t`Send` : t`Review and send`
  const signoffActions: PageAction[] = [
    ...(answering
      ? [{ id: "broadcast-signoff-answer", label: t`Review the sign-off`, keys: "v", run: () => start("answer") }]
      : []),
    ...(pending && !readOnly
      ? [{ id: "broadcast-signoff-withdraw", label: t`Withdraw the sign-off`, keys: "w", run: () => withdraw.mutate() }]
      : []),
  ]
  usePageActions({
    title: triggered ? t`Triggered e-mail` : t`Broadcast`,
    actions: [
      ...(mine.length > 0
        ? [{ id: "broadcast-review", label: reviewName, keys: "s", run: () => start("review") }]
        : []),
      ...mine,
      ...editing,
      ...(once ? neighbours.actions : []),
      ...signoffActions,
      ...design,
      ...duplicate,
      ...activityAction,
      ...remove,
    ],
  })
  const fields = (
    <>
      {triggered && (
        <Part title={<Trans>Trigger</Trans>}>
          <FieldGroup id="broadcast-trigger">
            <TriggerEvent
              trigger={d.trigger}
              inboxId={b.inbox_id}
              disabled={locked("event")}
              onChange={edit.setTrigger}
            />
            <DelayField value={d.delay} disabled={locked("delay")} onChange={edit.setDelay} />
          </FieldGroup>
        </Part>
      )}
      <Part
        title={triggered ? <Trans>Who gets it</Trans> : <Trans>Recipients</Trans>}
        text={
          !triggered && (
            <Trans>
              It goes to the subscribers of the lists you pick. Someone on more than one list gets one e-mail.
            </Trans>
          )
        }
      >
        <FieldGroup id="broadcast-audience">
          {triggered && (
            <BasisChoice value={d.basis} disabled={locked("basis")} inboxName={inboxName} onChange={edit.setBasis} />
          )}
          <AudienceFields
            inboxId={b.inbox_id}
            value={d.audience}
            disabled={locked("audience")}
            listsLocked={locked("lists")}
            hideLists={triggered && d.basis === "service"}
            onChange={edit.setAudience}
          />
          {triggered ? (
            <p className="text-sm text-muted-foreground">
              <Trans>
                Each person is checked once, when their mail is due: someone who left, bounced or no longer matches gets
                nothing.
              </Trans>
            </p>
          ) : (
            <AudienceSummary
              count={d.audience.list_ids.length > 0 ? count.data : undefined}
              loading={count.isPending && d.audience.list_ids.length > 0}
              stale={auto.saving || count.isFetching}
              error={count.error}
              listNames={edit.listNames}
            />
          )}
        </FieldGroup>
      </Part>
      <SenderPart edit={edit} />
      <Part title={<Trans>Content</Trans>}>
        <FieldGroup id="broadcast-content">
          <Field>
            <FieldLabel htmlFor="broadcast-name">
              <Trans>Name</Trans>
            </FieldLabel>
            <Input
              id="broadcast-name"
              dir="auto"
              value={d.name}
              maxLength={200}
              disabled={locked("name")}
              onChange={(e) => {
                const name = e.target.value
                set({ name }, name.trim() ? { name: name.trim() } : {})
              }}
            />
            <FieldDescription>
              <Trans>Only your team sees this name.</Trans>
            </FieldDescription>
          </Field>
          <ContentFields edit={edit} doc={doc} version={version} onVersion={setTab} />
        </FieldGroup>
      </Part>
      <Part title={<Trans>Options</Trans>}>
        <FieldGroup id="broadcast-options">
          <OptionFields edit={edit} review={review.data} />
        </FieldGroup>
      </Part>
    </>
  )
  const dialogs = (
    <>
      {open === "test" && (
        <PanelDialog title={<Trans>Send a test</Trans>} onClose={() => setOpen(null)}>
          <TestForm b={b} onClose={() => setOpen(null)} />
        </PanelDialog>
      )}
      {open === "review" && (
        <Suspense fallback={null}>
          <ReviewDialog
            b={b}
            review={review}
            saving={auto.saving}
            saveError={auto.error}
            from={addressOf(channel)}
            onFix={fix}
            onClose={() => setOpen(null)}
          />
        </Suspense>
      )}
      {open === "answer" && signoff && (
        <Suspense fallback={null}>
          <AnswerDialog b={b} signoff={signoff} review={review} onClose={() => setOpen(null)} />
        </Suspense>
      )}
      {deletion}
    </>
  )
  if (once)
    return (
      <Page
        page="Broadcast"
        title={d.name || t`Broadcast`}
        crumbs={{ trail, name: d.name || t`Broadcast`, badges: <BroadcastState b={b} /> }}
        sub={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <BroadcastLine b={b} people={people} />
            {!readOnly && <SaveLine edit={edit} />}
          </span>
        }
        aside={<BroadcastFacts b={b} people={people} />}
        actions={
          <>
            <BroadcastNav prev={neighbours.prev} next={neighbours.next} />
            {!readOnly && draft && (
              <Button title={`${t`Send`} (s)`} disabled={blocked} onClick={() => start("review")}>
                <SendIcon data-icon="inline-start" />
                <Trans>Send</Trans>
              </Button>
            )}
            <ActionMenu
              outline
              keys={!activity}
              groups={[[...editing, ...mine, ...design, ...duplicate, ...activityAction], remove]}
            />
          </>
        }
      >
        {incomplete && <IncompleteNotice onFix={() => reveal(showIncomplete)} />}
        {goneTags.length > 0 && (
          <GoneTagNotice
            inboxId={b.inbox_id}
            rules={d.audience.rules}
            gone={goneTags}
            onFix={() => reveal(showGoneTag)}
          />
        )}
        <StatusNotice />
        {signoff && pending && (
          <SignoffBox b={b} signoff={signoff} canWithdraw={!readOnly} onAnswer={() => start("answer")} />
        )}
        {edit_ ? (
          <>
            {fields}
            <div className="flex justify-end">
              <Button variant="outline" onClick={() => setEdit(false)}>
                <Trans>Done editing</Trans>
              </Button>
            </div>
          </>
        ) : (
          <>
            {draft && (
              <ReadyCard
                b={b}
                review={review.data}
                channelId={d.channel_id}
                listIds={d.audience.list_ids}
                subject={d.subject}
                designId={d.design_id}
                people={people}
                editable={!readOnly}
                onFix={fix}
              />
            )}
            <ContentCard
              inboxId={b.inbox_id}
              channelId={d.channel_id}
              designId={d.design_id}
              subject={own?.subject || d.subject}
              preheader={own?.preheader || (version && doc?.translations?.[version]?.preheader) || d.preheader || ""}
              locale={version ?? undefined}
              canEditDesign={!readOnly}
              onEdit={readOnly ? undefined : () => setEdit(true)}
            />
          </>
        )}
        {activity && (
          <SheetPage title={<Trans>Activity</Trans>} onClose={() => setActivity(false)}>
            <Activity b={b} />
          </SheetPage>
        )}
        {dialogs}
      </Page>
    )
  return (
    <Page
      title={d.name || (triggered ? t`Triggered e-mail` : t`Broadcast`)}
      crumbs={{
        trail,
        name: d.name || (triggered ? t`Triggered e-mail` : t`Broadcast`),
        badges: <BroadcastState b={b} />,
      }}
      sub={!readOnly && <SaveLine edit={edit} />}
      actions={
        <>
          {mine.length > 0 && (
            <Button
              variant="outline"
              className="max-sm:hidden"
              title={`${t`Send a test`} (t)`}
              onClick={() => start("test")}
            >
              <SendIcon data-icon="inline-start" />
              <Trans>Send a test</Trans>
            </Button>
          )}
          {!readOnly && draft && (
            <Button title={`${reviewName} (s)`} disabled={blocked} onClick={() => start("review")}>
              {reviewName}
            </Button>
          )}
          {onDone && (
            <Button
              disabled={blocked}
              onClick={() => {
                void auto.flush()
                onDone()
              }}
            >
              <Trans>Done</Trans>
            </Button>
          )}
          {(mine.length > 0 || design.length > 0 || duplicate.length > 0) && (
            <ActionMenu keys groups={[[...mine, ...design, ...duplicate], remove]} />
          )}
        </>
      }
    >
      {incomplete && <IncompleteNotice onFix={showIncomplete} />}
      {goneTags.length > 0 && (
        <GoneTagNotice inboxId={b.inbox_id} rules={d.audience.rules} gone={goneTags} onFix={showGoneTag} />
      )}
      <StatusNotice />
      {!draft && (
        <Alert>
          <LockIcon />
          <AlertDescription>
            {b.state === "paused" ? (
              <Trans>
                While it is paused you can change the content, the conditions, the delay and the sending options.
                Resuming checks it again.
              </Trans>
            ) : (
              <Trans>
                You can change the delay, the pace, the sending hours and turn click counting off. Pause it to change
                the content.
              </Trans>
            )}{" "}
            <Trans>What starts it, why people get it, its lists, its sender and its name stay as they are.</Trans>
          </AlertDescription>
        </Alert>
      )}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] xl:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
        <div className="flex min-w-0 flex-col gap-4">
          {draft && !readOnly && review.data && <BeforeYouSend b={b} review={review.data} onFix={fix} />}
          {fields}
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          {signoff && pending && (
            <SignoffBox b={b} signoff={signoff} canWithdraw={!readOnly} onAnswer={() => start("answer")} />
          )}
          <Box title={<Trans>Preview</Trans>}>
            <div className="p-4">
              <Suspense fallback={<Skeleton className="h-96 w-full" />}>
                <MailPreview
                  picked={!!d.design_id}
                  doc={doc}
                  inboxId={b.inbox_id}
                  locale={version ?? undefined}
                  sender={channel?.email?.display_name || channel?.name || ""}
                  subject={own?.subject || d.subject}
                  preheader={
                    own?.preheader ||
                    (version && doc?.translations?.[version]?.preheader) ||
                    d.preheader ||
                    doc?.preheader ||
                    ""
                  }
                />
              </Suspense>
            </div>
          </Box>
          {mine.length > 0 && <TestBox b={b} onOpen={() => start("test")} />}
          <Activity b={b} />
        </div>
      </div>
      {dialogs}
    </Page>
  )
}
