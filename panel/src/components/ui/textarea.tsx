import * as React from "react"
import { cn } from "cn"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "y-inp field-sizing-content placeholder:text-(--m2) disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-(--ba) max-sm:text-base",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
