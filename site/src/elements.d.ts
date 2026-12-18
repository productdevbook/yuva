import type { HTMLAttributes } from "react"

declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      "yuva-status": HTMLAttributes<HTMLElement> & { page: string; server: string; components: string; theme: string }
    }
  }
}
