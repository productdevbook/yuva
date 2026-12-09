-- +goose Up
-- The goals reports are measured against: the workspace's (inbox_id NULL) and one inbox's, which
-- replaces the workspace's target of the same metric in that inbox's reports. value is seconds for
-- times and per mille for shares.
CREATE TABLE report_targets (
    workspace_id uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    id           uuid PRIMARY KEY,
    inbox_id     uuid,
    metric       text NOT NULL CHECK (metric IN ('first_reply_median', 'first_reply_p90', 'resolution_median',
                     'resolution_p90', 'sla_met_share', 'good_rating_share')),
    value        bigint NOT NULL CHECK (value > 0),
    created_at   timestamptz NOT NULL,
    updated_at   timestamptz NOT NULL,
    FOREIGN KEY (workspace_id, inbox_id) REFERENCES inboxes (workspace_id, id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX report_targets_metric_key ON report_targets (workspace_id, coalesce(inbox_id, '00000000-0000-0000-0000-000000000000'::uuid), metric);

-- The SLA policy of sla_* rows, not a foreign key like the other ids: reads fold deleted policies
-- into "no policy".
ALTER TABLE report_rollups ADD COLUMN policy_id uuid;

-- Existing sla_* rows are split by the policy of the outcomes they count, for all of history: the
-- nightly rebuild reaches back only 31 days, and conversations past retention are gone while their
-- rollups stay. A row's count goes to each policy as far as the outcomes still found account for
-- it; the rest stays without a policy.
-- +goose StatementBegin
DO $$
BEGIN
    LOCK TABLE report_rollups IN SHARE ROW EXCLUSIVE MODE;

    CREATE TEMP TABLE report_policy_facts ON COMMIT DROP AS
    SELECT o.workspace_id, to_timestamp(floor(extract(epoch FROM o.at) / 900) * 900) AS bucket, o.inbox_id,
        c.channel_kind, o.team_id, o.assignee_id AS member_id, l.label_id,
        conversation_outbound(o.workspace_id, c.id, c.broadcast_id) AS outbound,
        'sla_' || o.target || '_' || o.outcome AS metric, o.policy_id, count(*)::int AS n
    FROM sla_outcomes o
    JOIN conversations c ON c.workspace_id = o.workspace_id AND c.id = o.conversation_id
    JOIN report_rollup_state s ON s.workspace_id = o.workspace_id AND o.at < s.built_until
    CROSS JOIN LATERAL (
        SELECT NULL::uuid AS label_id
        UNION ALL
        SELECT cl.label_id FROM conversation_labels cl WHERE cl.workspace_id = o.workspace_id AND cl.conversation_id = o.conversation_id
    ) l
    WHERE o.policy_id IS NOT NULL AND c.trashed_at IS NULL
    GROUP BY 1, 2, 3, 4, 5, 6, 7, 8, 9, 10;

    -- Each group of facts goes to the matching row of the same origin, or of the other origin when
    -- rows were rolled up before origins were kept.
    CREATE TEMP TABLE report_policy_split ON COMMIT DROP AS
    WITH m AS (
        SELECT DISTINCT ON (f.workspace_id, f.bucket, f.inbox_id, f.channel_kind, f.team_id, f.member_id, f.label_id, f.metric, f.outbound, f.policy_id)
            rr.ctid AS rid, rr.n AS row_n, f.policy_id, f.n
        FROM report_policy_facts f
        JOIN report_rollups rr ON rr.workspace_id = f.workspace_id AND rr.bucket = f.bucket AND rr.inbox_id = f.inbox_id
            AND rr.channel_kind IS NOT DISTINCT FROM f.channel_kind AND rr.team_id IS NOT DISTINCT FROM f.team_id
            AND rr.member_id IS NOT DISTINCT FROM f.member_id AND rr.label_id IS NOT DISTINCT FROM f.label_id
            AND rr.metric = f.metric AND rr.policy_id IS NULL
        ORDER BY f.workspace_id, f.bucket, f.inbox_id, f.channel_kind, f.team_id, f.member_id, f.label_id, f.metric, f.outbound, f.policy_id,
            rr.outbound = f.outbound DESC
    ), g AS (
        SELECT rid, row_n, policy_id, sum(n)::int AS n FROM m GROUP BY rid, row_n, policy_id
    ), t AS (
        SELECT rid, row_n, policy_id,
            least(n, row_n - coalesce(sum(n) OVER (PARTITION BY rid ORDER BY policy_id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0))::int AS take
        FROM g
    )
    SELECT rid, row_n, policy_id, take FROM t WHERE take > 0;

    INSERT INTO report_rollups (workspace_id, bucket, inbox_id, channel_kind, team_id, member_id, label_id, policy_id, outbound, metric, bin, n)
    SELECT rr.workspace_id, rr.bucket, rr.inbox_id, rr.channel_kind, rr.team_id, rr.member_id, rr.label_id, sp.policy_id, rr.outbound, rr.metric, rr.bin, sp.take
    FROM report_policy_split sp
    JOIN report_rollups rr ON rr.ctid = sp.rid;

    DELETE FROM report_rollups rr
    USING (SELECT rid, row_n, sum(take) AS taken FROM report_policy_split GROUP BY rid, row_n) sp
    WHERE rr.ctid = sp.rid AND sp.taken >= sp.row_n;

    UPDATE report_rollups rr SET n = rr.n - sp.taken
    FROM (SELECT rid, row_n, sum(take)::int AS taken FROM report_policy_split GROUP BY rid, row_n) sp
    WHERE rr.ctid = sp.rid AND sp.taken < sp.row_n;
END
$$;
-- +goose StatementEnd

-- +goose Down
-- Rows split by policy are left split: without policies they add up as before.
ALTER TABLE report_rollups DROP COLUMN policy_id;
DROP TABLE report_targets;
