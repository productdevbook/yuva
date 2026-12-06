import { Trans, useLingui } from "@lingui/react/macro"

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { toast } from "@/lib/toast"

export function CopyValue({ value }: { value: string }) {
  const { t } = useLingui()
  const copy = () =>
    void navigator.clipboard.writeText(value).then(
      () => toast(t`Copied`),
      () => toast(t`Could not copy`)
    )
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-label={t`Copy ${value}`}
            className="block max-w-full cursor-copy truncate rounded-sm text-start outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
            onClick={copy}
          />
        }
      >
        {value}
      </TooltipTrigger>
      <TooltipContent>
        <span className="break-all">
          {value}
          <span className="block text-background/70">
            <Trans>Click to copy</Trans>
          </span>
        </span>
      </TooltipContent>
    </Tooltip>
  )
}
