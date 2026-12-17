import { ApiError, type AppPlatform, type AppUpdates, type AppUpdatesInput } from "@/lib/api"

export const MESSAGE_MAX = 300
export const MAX_MESSAGE_LANGUAGES = 40

export type UpdateField =
  | "ios.app_store_url"
  | "ios.minimum_version"
  | "android.latest_version"
  | "android.minimum_version"

export type UpdateValues = Record<UpdateField, string>

const FIELDS: Record<AppPlatform, UpdateField[]> = {
  ios: ["ios.app_store_url", "ios.minimum_version"],
  android: ["android.latest_version", "android.minimum_version"],
}

export function updateFields(platforms: AppPlatform[]): UpdateField[] {
  return platforms.flatMap((p) => FIELDS[p])
}

export function updateValues(u: AppUpdates): UpdateValues {
  return {
    "ios.app_store_url": u.ios.app_store_url ?? "",
    "ios.minimum_version": u.ios.minimum_version ?? "",
    "android.latest_version": u.android.latest_version ?? "",
    "android.minimum_version": u.android.minimum_version ?? "",
  }
}

export function validUpdateValue(field: UpdateField, raw: string) {
  const v = raw.trim()
  if (!v) return true
  if (field === "ios.app_store_url")
    return v.length <= 500 && /^https:\/\/apps\.apple\.com\/(?:[^?#\s]*\/)?id\d{1,20}\/*(?:[?#]\S*)?$/i.test(v)
  return v.length <= 50 && /^\d+(?:\.\d+){0,3}$/.test(v)
}

export function isAbove(a: string, b: string) {
  const x = a.split(".").map(Number)
  const y = b.split(".").map(Number)
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const diff = (x[i] ?? 0) - (y[i] ?? 0)
    if (diff !== 0) return diff > 0
  }
  return false
}

export function cleanMessage(message: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(message)
      .map(([lang, text]) => [lang.toLowerCase(), text.trim()] as const)
      .filter(([, text]) => text)
      .toSorted(([a], [b]) => (a < b ? -1 : 1))
  )
}

export function sameMessage(a: Record<string, string>, b: Record<string, string>) {
  return JSON.stringify(cleanMessage(a)) === JSON.stringify(cleanMessage(b))
}

export function fallbackLanguage(message: Record<string, string>, main: string): string | undefined {
  return [main, "en", ...Object.keys(message)].find((lang) => message[lang])
}

export function updatesInput(
  changed: UpdateField[],
  values: UpdateValues,
  rest: Pick<AppUpdatesInput, "prompt" | "message">
): AppUpdatesInput {
  const input: AppUpdatesInput = { ...rest }
  for (const field of changed) {
    const [platform, key] = field.split(".") as [AppPlatform, string]
    input[platform] = { ...input[platform], [key]: values[field].trim() }
  }
  return input
}

export type UpdatesRefusal = { field: UpdateField; code: string }

export function updatesRefusal(err: unknown, shown: UpdateField[]): UpdatesRefusal | null {
  if (!(err instanceof ApiError) || !err.code) return null
  const named =
    err.code === "rate_limited"
      ? "ios.app_store_url"
      : /\bapp\.updates\.((?:ios|android)\.[a-z_]+)/.exec(err.detail ?? "")?.[1]
  const field = shown.find((f) => f === named)
  return field ? { field, code: err.code } : null
}
