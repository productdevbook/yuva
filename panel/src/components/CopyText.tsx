import { useLingui } from "@lingui/react/macro"

import { CodeBlock, CodeBlockActions, CodeBlockContent, CodeBlockCopyButton } from "@/components/ui/code-block"

export function CopyText({ value }: { value: string }) {
  const { t } = useLingui()
  return (
    <CodeBlock size="sm">
      <CodeBlockActions>
        <CodeBlockCopyButton value={value} aria-label={t`Copy`} />
      </CodeBlockActions>
      <CodeBlockContent>{value}</CodeBlockContent>
    </CodeBlock>
  )
}
