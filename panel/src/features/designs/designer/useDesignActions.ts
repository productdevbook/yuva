import { useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { stateOf, type useAutosave } from "@/features/designs/designer/autosave"
import type { useHistory } from "@/features/designs/designer/history"
import { fileName } from "@/features/designs/doc"
import {
  conflictOf,
  designLink,
  restoreVersion,
  useArchiveDesign,
  useCreateDesign,
  useDuplicateDesign,
  useInvalidateVersions,
} from "@/features/designs/designQueries"
import type { EmailDesign } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { useErrorText } from "@/lib/errors"
import type { PageAction } from "@/lib/pageActions"
import { toast } from "@/lib/toast"

function saveFile(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }))
  const a = document.createElement("a")
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function useDesignActions({
  initial,
  history,
  save,
}: {
  initial: EmailDesign
  history: ReturnType<typeof useHistory>
  save: ReturnType<typeof useAutosave>
}) {
  const { t } = useLingui()
  const { navigate } = useRouter()
  const errorText = useErrorText()
  const create = useCreateDesign()
  const duplicate = useDuplicateDesign()
  const archive = useArchiveDesign()
  const refreshVersions = useInvalidateVersions(initial.id)
  const [confirm, dialog] = useConfirm()
  const [restoring, setRestoring] = useState(false)
  const [restoreError, setRestoreError] = useState<unknown>(null)
  const { state } = history
  const fail = (e: unknown) => toast(errorText(e))

  const saveVersion = () => {
    void save.flush(true).then(() => refreshVersions())
    toast(t`Saved, with a version kept`)
  }
  const download = () => saveFile(fileName(state.name), `${JSON.stringify(state.document, null, 2)}\n`)
  const restore = async (version: number) => {
    setRestoring(true)
    setRestoreError(null)
    try {
      const d = await restoreVersion(initial.id, version, save.version())
      save.resolve.restored(d)
      history.commit(stateOf(d))
      refreshVersions()
      toast(t`Version restored`, history.undo)
    } catch (err) {
      const theirs = conflictOf(err)
      if (theirs) save.conflictWith(theirs)
      else setRestoreError(err)
    } finally {
      setRestoring(false)
    }
  }
  const loadTheirs = () => {
    if (!save.conflict) return
    save.resolve.theirs(save.conflict)
    history.commit(stateOf(save.conflict))
  }
  const keepCopy = (open: (id: string) => void) => {
    const theirs = save.conflict
    const name = state.name
    if (!theirs) return
    create.mutate(
      { name: t`${name} (copy)`, inbox_id: state.inbox_id, document: state.document },
      {
        onSuccess: (copy) => {
          save.resolve.theirs(theirs)
          history.reset(stateOf(theirs))
          open(copy.id)
        },
        onError: fail,
      }
    )
  }
  const makeCopy = () =>
    duplicate.mutate(initial.id, {
      onSuccess: (d) => {
        toast(t`Copy made`)
        void navigate(designLink(d.id))
      },
      onError: fail,
    })
  const askArchive = () =>
    confirm({
      title: t`Archive this design?`,
      description: t`It leaves the list of designs. Its versions are kept. Drafts that use it still send, and you can restore it from the archive.`,
      confirm: t`Archive`,
      run: () =>
        archive.mutate(initial.id, {
          onSuccess: () => {
            toast(t`Design archived`)
            void navigate("/broadcasts/designs")
          },
          onError: fail,
        }),
    })
  const menu: PageAction[][] = [
    [
      ...(state.document.schema === 1
        ? [{ id: "design-save", label: t`Save now and keep a version`, run: saveVersion }]
        : []),
      { id: "design-download", label: t`Download JSON`, run: download },
      { id: "design-copy", label: t`Make a copy`, run: makeCopy },
    ],
    [{ id: "design-archive", label: t`Archive`, run: askArchive, destructive: true }],
  ]
  return {
    menu,
    dialog,
    download,
    saveVersion,
    restore: (version: number) => void restore(version),
    restoring,
    restoreError,
    loadTheirs,
    keepCopy,
    copying: create.isPending,
  }
}
