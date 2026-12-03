import { createCn } from "cn/config"

export const cn = createCn({
  extend: {
    classGroups: {
      "font-size": [
        {
          text: [
            "nano",
            "mini",
            "tiny",
            "caption",
            "small",
            "body",
            "reading",
            "section",
            "heading",
            "title",
            "detail",
            "page",
          ],
        },
      ],
    },
  },
})

// crypto.randomUUID exists only in secure contexts; a server reached over plain http still needs ids.
export function newId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID()
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("")
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

let zoneList: string[] | undefined

export function timeZones(): string[] {
  zoneList ??= [...new Set(["UTC", "Etc/UTC", ...Intl.supportedValuesOf("timeZone")])]
  return zoneList
}
