import { useEffect, useRef, useState } from "react"

import { useLatest } from "@/hooks/use-latest"
import { ApiError } from "@/lib/api"

export type Written = {
  locale: string
  title: string
  body: string
  slug: string
  version: number
  state: "draft" | "published" | "changed"
  keywords?: string
  outdated?: boolean
  url?: string
}

export type Fields = { title: string; body: string; slug: string; keywords: string }

const AUTOSAVE_MS = 1500

const fieldsOf = (x?: Written): Fields => ({
  title: x?.title ?? "",
  body: x?.body ?? "",
  slug: x?.slug ?? "",
  keywords: x?.keywords ?? "",
})

const same = (a: Fields, b: Fields) =>
  a.title === b.title && a.body === b.body && a.slug === b.slug && a.keywords === b.keywords

export function useWriting<T extends Written>({
  text,
  readOnly = false,
  write,
}: {
  text: T | undefined
  readOnly?: boolean
  write: (fields: Fields, base: number) => Promise<T>
}) {
  const [fields, setFields] = useState(() => fieldsOf(text))
  const [saved, setSaved] = useState(() => fieldsOf(text))
  const [base, setBase] = useState(text?.version ?? 0)
  const [conflict, setConflict] = useState<T | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [saving, setSaving] = useState(false)
  const inflight = useRef<Promise<T | null> | null>(null)
  const gone = useRef(false)
  const live = useLatest({ fields, saved, base, conflict, text })
  const titleOk = fields.title.trim().length >= 3
  const dirty = !same(fields, saved)

  const adopt = (x: T) => {
    setFields(fieldsOf(x))
    setSaved(fieldsOf(x))
    setBase(x.version)
    setConflict(null)
    setError(null)
  }
  const fail = (err: unknown) => {
    const theirs =
      err instanceof ApiError && err.code === "version_conflict"
        ? (err.body as { translation?: T } | undefined)?.translation
        : undefined
    if (theirs) setConflict(theirs)
    else setError(err)
  }
  const send = async (again: boolean): Promise<T | null> => {
    while (inflight.current) await inflight.current
    const now = live.current
    if (now.conflict || readOnly || gone.current) return null
    if (!again && same(now.fields, now.saved)) return now.text ?? null
    if (now.fields.title.trim().length < 3) return null
    const sent = { ...now.fields, title: now.fields.title.trim(), keywords: now.fields.keywords.trim() }
    setSaving(true)
    const run = write(sent, now.base).then(
      (res) => {
        setBase(res.version)
        setSaved({ ...sent, slug: res.slug })
        setFields((f) => ({
          ...f,
          title: f.title === now.fields.title ? sent.title : f.title,
          slug: f.slug || res.slug,
        }))
        setError(null)
        return res
      },
      (err: unknown) => {
        fail(err)
        return null
      }
    )
    inflight.current = run
    try {
      return await run
    } finally {
      inflight.current = null
      setSaving(false)
    }
  }
  const save = () => send(false)
  const latest = useLatest({ save, adopt, dirty, titleOk })

  useEffect(() => {
    if (!dirty || !titleOk || conflict || readOnly) return
    const id = setTimeout(() => void latest.current.save(), AUTOSAVE_MS)
    return () => clearTimeout(id)
  }, [fields, dirty, titleOk, conflict, readOnly, latest])

  const [seen, setSeen] = useState(text?.version ?? 0)
  if (text && !saving && text.version > Math.max(seen, base)) {
    setSeen(text.version)
    if (dirty) setConflict(text)
    else adopt(text)
  }

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (latest.current.dirty) e.preventDefault()
    }
    const flush = () => {
      if (latest.current.dirty && latest.current.titleOk) void latest.current.save()
    }
    window.addEventListener("beforeunload", warn)
    return () => {
      window.removeEventListener("beforeunload", warn)
      flush()
    }
  }, [latest])

  return {
    text,
    fields,
    set: (next: Partial<Fields>) => setFields((f) => ({ ...f, ...next })),
    readOnly,
    dirty,
    titleOk,
    saving,
    error,
    conflict,
    fail,
    adopt,
    save,
    markCurrent: () => send(true),
    keepMine: () => {
      if (conflict) setBase(conflict.version)
      setConflict(null)
    },
    drop: () => {
      gone.current = true
    },
    unsaved: () => !same(live.current.fields, live.current.saved) && !!live.current.fields.title.trim(),
  }
}

export type Writing<T extends Written = Written> = ReturnType<typeof useWriting<T>>
