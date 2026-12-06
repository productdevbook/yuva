import { MailHtml } from "@/components/common/MailHtml"
import { cn } from "@/lib/utils"

export function SignatureHtml({ html, className }: { html: string; className?: string }) {
  return (
    <div className={cn("text-small", className)} data-testid="signature-html">
      <MailHtml html={html} images />
    </div>
  )
}
