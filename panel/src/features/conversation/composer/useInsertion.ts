import type { SetFields } from "@/features/conversation/composer/fields"

export function useInsertion(textarea: React.RefObject<HTMLTextAreaElement | null>, body: string, set: SetFields) {
  const focus = (at?: number) =>
    requestAnimationFrame(() => {
      const el = textarea.current
      if (!el) return
      el.focus()
      if (at !== undefined) el.setSelectionRange(at, at)
    })
  const put = (text: string, start: number, end: number) => {
    set({ body: body.slice(0, start) + text + body.slice(end) })
    focus(start + text.length)
  }
  return {
    focus,
    put,
    putHere: (text: string, separate = false) => {
      const start = textarea.current?.selectionStart ?? body.length
      const end = separate ? start : (textarea.current?.selectionEnd ?? start)
      const gap = separate && text && start > 0 && !/\s$/.test(body.slice(0, start)) ? "\n" : ""
      put(gap + text, start, end)
    },
    quote: (text: string) => {
      const next = `${text}\n\n${body.trim() ? body : ""}`
      set({ body: next })
      focus(next.length)
    },
  }
}
