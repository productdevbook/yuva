import { Trans, useLingui } from "@lingui/react/macro"
import { XIcon } from "lucide-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { IconButton } from "@/components/IconButton"
import { PickSelect } from "@/components/PickSelect"
import { Button } from "@/components/ui/button"
import { FieldError } from "@/components/ui/field"
import { Skeleton } from "@/components/ui/skeleton"
import {
  blankRule,
  MAX_RULE_TAGS,
  RULE_OPS,
  ruleValid,
  useRuleNames,
  valueFor,
  valueKind,
} from "@/features/broadcasts/audience"
import { useClickSources } from "@/features/broadcasts/broadcastQueries"
import { DayInput } from "@/features/broadcasts/DayInput"
import { IncompleteNote } from "@/features/broadcasts/Incomplete"
import { TagChip } from "@/features/contact/TagChips"
import { ManyField } from "@/features/settings/inputs"
import type { BroadcastAudienceRule, BroadcastAudienceRuleOp, BroadcastAudienceRuleType } from "@/lib/api"
import { useContactTags } from "@/lib/workspace"

type RuleProps = { r: BroadcastAudienceRule; disabled?: boolean; onChange: (r: BroadcastAudienceRule) => void }

function BroadcastPick({ r, inboxId, disabled, onChange }: RuleProps & { inboxId: string }) {
  const { t } = useLingui()
  const sources = useClickSources(inboxId, true)
  if (sources.isPending) return <Skeleton className="h-8 w-full" />
  if (!sources.data) return <ErrorAlert error={sources.error} onRetry={() => void sources.refetch()} />
  const offered = sources.data.filter((b) => b.tracked || b.id === r.broadcast_id)
  const gone = !!r.broadcast_id && !offered.some((b) => b.id === r.broadcast_id)
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      {(offered.length > 0 || !gone) && (
        <PickSelect
          label={t`Broadcast`}
          placeholder={t`Pick a broadcast`}
          value={gone ? "" : (r.broadcast_id ?? "")}
          disabled={disabled || offered.length === 0}
          options={offered.map((b) => [b.id, b.name])}
          onChange={(broadcast_id) => onChange({ ...r, broadcast_id })}
        />
      )}
      {gone ? (
        <FieldError>
          <Trans>
            This broadcast was deleted, or its clicks are no longer known. Pick another one or remove the rule.
          </Trans>
        </FieldError>
      ) : (
        offered.length === 0 && (
          <p className="text-sm text-muted-foreground">
            <Trans>No broadcast of this inbox was sent with click tracking yet, so nobody’s clicks are known.</Trans>
          </p>
        )
      )}
    </div>
  )
}

function TagPick({ r, id, disabled, onChange }: RuleProps & { id: string }) {
  const { t } = useLingui()
  const tags = useContactTags()
  if (tags.isPending) return <Skeleton className="h-8 w-full" />
  if (!tags.data) return <ErrorAlert error={tags.error} onRetry={() => void tags.refetch()} />
  const picked = r.tag_ids ?? []
  const known = picked.filter((x) => tags.data.some((tag) => tag.id === x))
  const gone = known.length < picked.length
  return (
    <div className="flex flex-col items-start gap-2" data-gone-tag={(gone && !disabled) || undefined}>
      <ManyField
        id={id}
        label={<span className="sr-only">{t`People tags`}</span>}
        hint={tags.data.length === 0 && t`No tags yet`}
        error={gone && t`A people tag was deleted`}
        value={known}
        options={tags.data.map((tag) => [tag.id, <TagChip key={tag.id} tag={tag} />])}
        disabled={disabled}
        onChange={(tag_ids) => tag_ids.length <= MAX_RULE_TAGS && onChange({ ...r, tag_ids })}
      />
      {gone && !disabled && (
        <Button type="button" variant="outline" size="sm" onClick={() => onChange({ ...r, tag_ids: known })}>
          <Trans>Remove deleted tags</Trans>
        </Button>
      )}
    </div>
  )
}

export function RuleRow({
  r,
  id,
  index,
  inboxId,
  disabled,
  onChange,
  onRemove,
}: RuleProps & { id?: string; index: number; inboxId: string; onRemove: () => void }) {
  const { t } = useLingui()
  const names = useRuleNames()
  const rule = index + 1
  const kind = valueKind(r.op)
  const incomplete = !disabled && !ruleValid(r)
  return (
    <div
      id={id}
      role="group"
      aria-label={t`Rule ${rule}`}
      className="flex items-start gap-2"
      data-incomplete={incomplete || undefined}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="grid gap-2 sm:grid-cols-3">
          <PickSelect
            label={t`Type`}
            value={r.type}
            disabled={disabled}
            options={(Object.keys(RULE_OPS) as BroadcastAudienceRuleType[]).map((x) => [x, names.type[x]])}
            onChange={(type) => type !== r.type && onChange(blankRule(type as BroadcastAudienceRuleType))}
          />
          <PickSelect
            label={t`Condition`}
            value={r.op}
            disabled={disabled}
            options={RULE_OPS[r.type].map((x) => [x, names.op[x]])}
            onChange={(next) => {
              const op = next as BroadcastAudienceRuleOp
              onChange({ ...r, op, ...(kind === "text" ? {} : { value: valueFor(op, r.op, r.value ?? "") }) })
            }}
          />
          {kind !== "text" && (
            <DayInput
              kind={kind}
              value={r.value ?? ""}
              disabled={disabled}
              label={t`Value`}
              onChange={(value) => onChange({ ...r, value })}
            />
          )}
          {r.type === "clicked" && <BroadcastPick r={r} inboxId={inboxId} disabled={disabled} onChange={onChange} />}
        </div>
        {r.type === "tag" && <TagPick r={r} id={`rule-${rule}-tag`} disabled={disabled} onChange={onChange} />}
        {incomplete && <IncompleteNote />}
      </div>
      {!disabled && (
        <IconButton label={t`Remove`} size="icon" onClick={onRemove}>
          <XIcon />
        </IconButton>
      )}
    </div>
  )
}
