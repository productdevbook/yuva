-- +goose Up
-- The AI agent's draft a member's own draft, or the reply it became, was written from. No foreign key: that draft is
-- deleted once it is used or discarded, and the id then tells that it is gone and finds its stored copies.
ALTER TABLE messages ADD COLUMN ai_draft_id uuid;

-- +goose Down
ALTER TABLE messages DROP COLUMN ai_draft_id;
