import { ApiError, type MemberDevice, type Version } from "@/lib/api"

export function phonesGetPush(version: Pick<Version, "member_apps"> | undefined) {
  return !version || !!version.member_apps?.push
}

export function withoutPhone(phones: MemberDevice[] | undefined, id: string) {
  return phones?.filter((p) => p.id !== id)
}

export function isMissingPhone(error: unknown) {
  return error instanceof ApiError && error.code === "not_found"
}

export function newestError(actions: { error: Error | null; submittedAt: number }[]) {
  return actions.filter((a) => a.error).sort((a, b) => b.submittedAt - a.submittedAt)[0]?.error
}
