import type { IdentityTokenSource } from "./types"

export type IdentityToken = string | IdentityTokenSource | null | undefined

type Tokened = HTMLElement & {
  setIdentityToken(source: IdentityTokenSource | null): void
  signOut?(): Promise<void>
}

export function followIdentity(tag: string, latest: () => IdentityToken): (element: HTMLElement) => Promise<void> {
  const given = new WeakSet<HTMLElement>()
  return async (element) => {
    await customElements.whenDefined(tag)
    const target = element as Tokened
    const token = latest()
    if (typeof token === "function") {
      if (given.has(target)) return
      given.add(target)
      target.setIdentityToken(async () => {
        const source = latest()
        return typeof source === "function" ? source() : null
      })
    } else if (given.delete(target)) {
      // signOut() of <yuva-discussions> ends the reader's own sign-in, which the site's token does not own.
      if (!token && tag === "yuva-chat") await target.signOut?.()
      else target.setIdentityToken(null)
    }
  }
}
