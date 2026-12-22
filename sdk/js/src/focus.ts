export const focusable = "a[href], button, input, select, summary, textarea"

export const usable = (node: Element): boolean => !node.matches(":disabled") && !node.closest("[hidden]")

export const controlsIn = (root: ParentNode): HTMLElement[] =>
  [...root.querySelectorAll<HTMLElement>(focusable)].filter(usable)
