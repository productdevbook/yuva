export function address(path: string, query: URLSearchParams | string = "", hash = "") {
  const text = query.toString().replace(/^\?/, "")
  return `${path}${text ? `?${text}` : ""}${hash}`
}
