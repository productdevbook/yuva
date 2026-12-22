import { ApiError, currentWorkspace } from "@/lib/api"

function parsed(text: string) {
  try {
    return JSON.parse(text) as unknown
  } catch {
    return undefined
  }
}

export function uploadFile<T>(
  path: string,
  file: File,
  {
    signal,
    onProgress,
    fields = {},
  }: { signal: AbortSignal; onProgress: (sent: number) => void; fields?: Record<string, string> }
) {
  return new Promise<T>((resolve, reject) => {
    // fetch reports no upload progress.
    const xhr = new XMLHttpRequest()
    const form = new FormData()
    for (const [name, value] of Object.entries(fields)) form.append(name, value)
    form.append("file", file, file.name)
    xhr.open("POST", path)
    const ws = currentWorkspace()
    if (ws) xhr.setRequestHeader("Yuva-Workspace", ws)
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total)
    }
    xhr.onload = () => {
      const body = parsed(xhr.responseText)
      if (xhr.status >= 200 && xhr.status < 300) resolve(body as T)
      else reject(new ApiError(xhr.status, body as ConstructorParameters<typeof ApiError>[1]))
    }
    xhr.onerror = () => reject(new TypeError("upload failed"))
    xhr.onabort = () => reject(signal.reason)
    signal.addEventListener("abort", () => xhr.abort(), { once: true })
    xhr.send(form)
  })
}
