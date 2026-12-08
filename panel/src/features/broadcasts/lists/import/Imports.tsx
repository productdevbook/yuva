import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { BackButton } from "@/components/BackButton"
import { DataTable } from "@/components/DataTable"
import { ErrorAlert } from "@/components/ErrorAlert"
import { RowSkeletons } from "@/components/RowSkeletons"
import {
  isOpen,
  isRunning,
  refused,
  useCancelImport,
  useListImport,
  useListImports,
} from "@/features/broadcasts/importQueries"
import { Columns } from "@/features/broadcasts/lists/import/Columns"
import { ImportState } from "@/features/broadcasts/lists/import/ImportState"
import { Result, Running } from "@/features/broadcasts/lists/import/Outcome"
import { Review } from "@/features/broadcasts/lists/import/Review"
import { Upload } from "@/features/broadcasts/lists/import/Upload"
import { useNumber } from "@/features/broadcasts/numbers"
import { Part } from "@/features/broadcasts/DraftParts"
import { Steps } from "@/features/broadcasts/lists/import/Steps"
import { MoreButton } from "@/features/inbox/MoreButton"
import { useAddress } from "@/hooks/use-address"
import type { ListImport, MailingList } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { formatDate } from "@/lib/format"
import { useSession } from "@/lib/session"
import { useInboxes } from "@/lib/workspace"

function Stage({
  list,
  imp,
  onCancel,
  cancelling,
  onAnother,
  reviewing,
  setReviewing,
}: {
  list: MailingList
  imp: ListImport
  onCancel: () => void
  cancelling: boolean
  onAnother: () => void
  reviewing: boolean
  setReviewing: (on: boolean) => void
}) {
  const { canManage } = useSession()
  if (isRunning(imp.state))
    return <Running imp={imp} onCancel={canManage ? onCancel : undefined} cancelling={cancelling} />
  if (imp.state !== "ready")
    return (
      <Result
        listId={list.id}
        imp={imp}
        onAnother={canManage && !list.archived_at && !isOpen(imp.state) ? onAnother : undefined}
      />
    )
  if (!canManage) return <Review listId={list.id} imp={imp} />
  if (reviewing)
    return <Review listId={list.id} imp={imp} actions={{ onBack: () => setReviewing(false), onCancel, cancelling }} />
  return (
    <Columns
      key={imp.updated_at}
      listId={list.id}
      imp={imp}
      onNext={() => setReviewing(true)}
      onCancel={onCancel}
      cancelling={cancelling}
    />
  )
}

function ImportView({ list, id, onDone }: { list: MailingList; id: string; onDone: () => void }) {
  const imp = useListImport(list.id, id)
  const cancel = useCancelImport(list.id, id)
  const [confirm, dialog] = useConfirm()
  const [reviewing, setReviewing] = useState(false)
  const i = imp.data
  const step = !i
    ? 1
    : i.state === "validating"
      ? 1
      : i.state === "importing"
        ? 3
        : i.state !== "ready"
          ? 4
          : reviewing
            ? 2
            : 1
  const askCancel = () =>
    confirm({
      title: <Trans>Cancel this import?</Trans>,
      description:
        i?.state === "importing" ? (
          <Trans>It stops within a moment. Subscribers it already added stay on the list.</Trans>
        ) : (
          <Trans>Nothing from the file is added, and the uploaded file is deleted.</Trans>
        ),
      confirm: <Trans>Cancel import</Trans>,
      run: () => cancel.mutate(),
    })
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <BackButton onClick={onDone}>
          <Trans>All imports</Trans>
        </BackButton>
        {i && (
          <>
            <span className="min-w-0 truncate font-medium" dir="auto">
              {i.filename}
            </span>
            <ImportState state={i.state} />
          </>
        )}
      </div>
      {i && <Steps at={step} />}
      {i ? (
        <Stage
          list={list}
          imp={i}
          onCancel={askCancel}
          cancelling={cancel.isPending}
          onAnother={onDone}
          reviewing={reviewing}
          setReviewing={setReviewing}
        />
      ) : imp.isPending ? (
        <RowSkeletons count={3} />
      ) : (
        <ErrorAlert error={imp.error} onRetry={() => void imp.refetch()} />
      )}
      <ErrorAlert error={cancel.error} />
      {dialog}
    </div>
  )
}

function History({ list, onOpen }: { list: MailingList; onOpen: (id: string) => void }) {
  const { t, i18n } = useLingui()
  const num = useNumber()
  const imports = useListImports(list.id)
  const items = imports.data?.pages.flatMap((p) => p.items) ?? []
  const started = (i: ListImport) => ["done", "cancelled", "importing"].includes(i.state)
  return (
    <Part title={<Trans>All imports</Trans>} text={<Trans>Imports in a workspace run one at a time.</Trans>}>
      <ErrorAlert error={imports.error} />
      <DataTable<ListImport>
        label={t`All imports`}
        rows={items}
        rowKey={(i) => i.id}
        loading={imports.isPending}
        empty={<Trans>No imports yet.</Trans>}
        columns={[
          {
            key: "file",
            head: t`File`,
            text: true,
            cell: (i) => (
              <button
                type="button"
                dir="auto"
                className="font-medium underline-offset-4 outline-none hover:underline focus-visible:underline"
                onClick={() => onOpen(i.id)}
              >
                {i.filename}
              </button>
            ),
          },
          { key: "state", head: t`Status`, text: true, cell: (i) => <ImportState state={i.state} /> },
          { key: "added", head: t`Added`, from: "sm", cell: (i) => started(i) && num(i.counts.added) },
          { key: "out", head: t`Left out`, from: "sm", cell: (i) => started(i) && num(refused(i.counts)) },
          { key: "at", head: t`Date`, from: "sm", cell: (i) => formatDate(i.created_at, i18n.locale) },
        ]}
      />
      <MoreButton query={imports} />
    </Part>
  )
}

export function Imports({ list }: { list: MailingList }) {
  const { canManage } = useSession()
  const { params, set } = useAddress()
  const inboxes = useInboxes().data
  const current = params.get("import")
  const open = (id: string) => set({ import: id })
  if (current && current !== "new")
    return <ImportView key={current} list={list} id={current} onDone={() => set({ import: "" })} />
  return (
    <div className="flex flex-col gap-6">
      <Part
        title={<Trans>Import from a CSV file</Trans>}
        text={
          <Trans>
            Bring subscribers who already agreed elsewhere. Each address is checked first and nothing is added until you
            start: invalid addresses, domains that take no mail, role addresses, duplicates and anyone who left or
            objected are left out.
          </Trans>
        }
      >
        {canManage && !list.archived_at && inboxes && (
          <Upload
            list={list}
            inboxName={inboxes.find((i) => i.id === list.inbox_id)?.name ?? ""}
            onCreated={(i) => open(i.id)}
          />
        )}
      </Part>
      <History list={list} onOpen={open} />
    </div>
  )
}
