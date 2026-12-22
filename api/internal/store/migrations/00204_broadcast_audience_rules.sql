-- +goose Up
-- The day an audience is measured from, so an audience taken page by page past midnight keeps one day.
ALTER TABLE broadcasts
    ADD COLUMN audience_at timestamptz,
    DROP CONSTRAINT broadcasts_pause_reason_check,
    ADD CONSTRAINT broadcasts_pause_reason_check
        CHECK (pause_reason IN ('member', 'bounce_rate', 'complaint_rate', 'sender_error', 'workspace_suspended', 'operator', 'ses_tenant',
                                'audience_rules'));

-- The day a contact attribute names: a date as it is, an RFC 3339 time in the given zone, else NULL.
-- +goose StatementBegin
CREATE FUNCTION broadcast_attribute_day(value text, timezone text) RETURNS date
    LANGUAGE sql STABLE PARALLEL SAFE AS $$
    SELECT CASE
        WHEN value ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND pg_input_is_valid(value, 'date') THEN value::date
        WHEN value ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}[Tt][0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]+)?([Zz]|[+-][0-9]{2}:[0-9]{2})$'
             AND pg_input_is_valid(value, 'timestamptz') THEN (value::timestamptz AT TIME ZONE timezone)::date
    END
$$;
-- +goose StatementEnd

-- Days count back from measured; today is later when a triggered e-mail is processed after its due day.
-- +goose StatementBegin
CREATE FUNCTION broadcast_day_matches(day date, op text, value text, measured date, today date) RETURNS boolean
    LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
    SELECT CASE op
        WHEN 'before' THEN day < value::date
        WHEN 'after' THEN day > value::date
        WHEN 'in_last_days' THEN day >= measured - value::integer AND day <= today
        WHEN 'not_in_last_days' THEN NOT (day >= measured - value::integer AND day <= today)
        ELSE false END
$$;
-- +goose StatementEnd

-- broadcast_audience_matches with the date operators, which it alone answers with false.
-- +goose StatementBegin
CREATE FUNCTION broadcast_audience_matches_at(attributes jsonb, locale text, conditions jsonb, locales text[],
                                              timezone text, measured timestamptz, today timestamptz) RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE AS $$
    SELECT broadcast_audience_matches(attributes, locale, coalesce((
        SELECT jsonb_agg(c.item) FROM jsonb_array_elements(conditions) AS c (item)
        WHERE c.item ->> 'op' NOT IN ('before', 'after', 'in_last_days', 'not_in_last_days')), '[]'), locales)
    AND NOT EXISTS (
        SELECT 1 FROM jsonb_to_recordset(conditions) AS k (attribute text, op text, value text)
        WHERE k.op IN ('before', 'after', 'in_last_days', 'not_in_last_days')
          AND NOT coalesce(broadcast_day_matches(broadcast_attribute_day(attributes ->> k.attribute, timezone), k.op, k.value,
                                                 (measured AT TIME ZONE timezone)::date, (today AT TIME ZONE timezone)::date), false))
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION broadcast_rules_match(workspace uuid, contact uuid, first_seen timestamptz, last_active timestamptz, rules jsonb,
                                      timezone text, measured timestamptz, today timestamptz) RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE AS $$
    SELECT NOT EXISTS (
        SELECT 1 FROM jsonb_to_recordset(rules) AS r (type text, op text, value text, broadcast_id uuid)
        WHERE NOT coalesce(CASE
            WHEN r.type IN ('first_seen', 'last_active') THEN broadcast_day_matches(
                ((CASE r.type WHEN 'last_active' THEN coalesce(last_active, first_seen) ELSE first_seen END) AT TIME ZONE timezone)::date,
                r.op, r.value, (measured AT TIME ZONE timezone)::date, (today AT TIME ZONE timezone)::date)
            WHEN r.type = 'clicked' THEN EXISTS (
                SELECT 1 FROM broadcast_deliveries d
                WHERE d.workspace_id = workspace AND d.broadcast_id = r.broadcast_id AND d.contact_id = contact
                  AND CASE r.op WHEN 'clicked' THEN d.clicked_at IS NOT NULL
                                WHEN 'not_clicked' THEN d.sent_at IS NOT NULL AND d.clicked_at IS NULL
                                ELSE false END)
            ELSE false END, false))
$$;
-- +goose StatementEnd

-- +goose Down
DROP FUNCTION broadcast_rules_match(uuid, uuid, timestamptz, timestamptz, jsonb, text, timestamptz, timestamptz);
DROP FUNCTION broadcast_audience_matches_at(jsonb, text, jsonb, text[], text, timestamptz, timestamptz);
DROP FUNCTION broadcast_day_matches(date, text, text, date, date);
DROP FUNCTION broadcast_attribute_day(text, text);
UPDATE broadcasts SET pause_reason = 'operator' WHERE pause_reason = 'audience_rules';
ALTER TABLE broadcasts
    DROP CONSTRAINT broadcasts_pause_reason_check,
    ADD CONSTRAINT broadcasts_pause_reason_check
        CHECK (pause_reason IN ('member', 'bounce_rate', 'complaint_rate', 'sender_error', 'workspace_suspended', 'operator', 'ses_tenant')),
    DROP COLUMN audience_at;
