import { useLingui } from "@lingui/react/macro"

import { CodeBlock, CodeBlockActions, CodeBlockContent, CodeBlockCopyButton } from "@/components/ui/code-block"

export function CopyText({ value }: { value: string }) {
  const { t } = useLingui()
  return (
    <CodeBlock size="sm" className="flex-row items-start">
      <CodeBlockContent wrap className="flex-1 data-wrap:wrap-anywhere">
        {value}
      </CodeBlockContent>
      <div className="shrink-0 p-2.5 ps-0">
        <CodeBlockActions>
          <CodeBlockCopyButton value={value} aria-label={t`Copy`} />
        </CodeBlockActions>
      </div>
    </CodeBlock>
  )
}
