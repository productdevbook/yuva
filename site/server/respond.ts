import { createError } from "hamur/server"

export const respond = (body: BodyInit, type: string) => new Response(body, { headers: { "Content-Type": type } })
export const missing = () => createError({ status: 404 })
