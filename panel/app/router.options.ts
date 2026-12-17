import { defineRouterOptions } from "hamur/app"

export default defineRouterOptions({
  scrollBehavior: (_to, _from, saved) => (saved ? { type: "position", ...saved } : { type: "none" }),
})
