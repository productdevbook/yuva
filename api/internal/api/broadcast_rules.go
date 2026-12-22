package api

import (
	"context"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

const (
	maxAudienceRules = 10
	maxRuleDays      = 3650

	ruleClicked = string(oas.RuleClicked)
)

var errClickRule = problem(http.StatusBadRequest, "click_rule_invalid", "a click rule needs a broadcast of this inbox that was sent with click tracking")

type bcRule struct {
	Type        string     `json:"type"`
	Op          string     `json:"op"`
	Value       *string    `json:"value,omitempty"`
	BroadcastID *uuid.UUID `json:"broadcast_id,omitempty"`
}

func rulesJSON(a bcAudience) []byte {
	if len(a.Rules) == 0 {
		return []byte("[]")
	}
	return mustJSON(a.Rules)
}

func ruleBody(r bcRule) oas.BroadcastAudienceRule {
	return oas.BroadcastAudienceRule{Type: oas.BroadcastAudienceRuleType(r.Type), Op: oas.BroadcastAudienceRuleOp(r.Op), Value: r.Value, BroadcastId: r.BroadcastID}
}

func checkDayValue(field, op string, value *string) (*string, error) {
	v := strings.TrimSpace(deref(value))
	switch op {
	case string(oas.ConditionBefore), string(oas.ConditionAfter):
		if d, err := time.Parse(time.DateOnly, v); err != nil || d.Year() == 0 {
			return nil, errValidation(field + ": " + op + " needs a date as YYYY-MM-DD")
		}
		return &v, nil
	default:
		n, err := strconv.Atoi(v)
		if err != nil || n < 1 || n > maxRuleDays {
			return nil, errValidation(field + ": " + op + " needs a number of days from 1 to 3650")
		}
		return new(strconv.Itoa(n)), nil
	}
}

func checkAudienceRules(ctx context.Context, q *store.Queries, ws, inboxID uuid.UUID, in []oas.BroadcastAudienceRule) ([]bcRule, error) {
	if len(in) > maxAudienceRules {
		return nil, errValidation("audience.rules holds at most 10 rules")
	}
	out := make([]bcRule, 0, len(in))
	for _, r := range in {
		if !r.Type.Valid() {
			return nil, errValidation("audience.rules: type must be first_seen, last_active or clicked")
		}
		clickOp := r.Op == oas.RuleOpClicked || r.Op == oas.RuleOpNotClicked
		if !r.Op.Valid() || clickOp != (r.Type == oas.RuleClicked) {
			return nil, errValidation("audience.rules: " + string(r.Type) + " does not take " + string(r.Op))
		}
		br := bcRule{Type: string(r.Type), Op: string(r.Op)}
		if clickOp {
			if r.BroadcastId == nil {
				return nil, errClickRule
			}
			br.BroadcastID = new(*r.BroadcastId)
		} else {
			v, err := checkDayValue("audience.rules", br.Op, r.Value)
			if err != nil {
				return nil, err
			}
			br.Value = v
		}
		out = append(out, br)
	}
	found, err := ruleBroadcasts(ctx, q, ws, out)
	if err != nil {
		return nil, err
	}
	for _, r := range out {
		if r.Type != ruleClicked {
			continue
		}
		if b, ok := found[*r.BroadcastID]; !ok || b.InboxID != inboxID || b.StartedAt == nil || !b.Clicks {
			return nil, errClickRule
		}
	}
	return out, nil
}

func ruleBroadcasts(ctx context.Context, q *store.Queries, ws uuid.UUID, rules []bcRule) (map[uuid.UUID]store.ListRuleBroadcastsRow, error) {
	var ids []uuid.UUID
	for _, r := range rules {
		if r.BroadcastID != nil {
			ids = append(ids, *r.BroadcastID)
		}
	}
	if len(ids) == 0 {
		return nil, nil
	}
	rows, err := q.ListRuleBroadcasts(ctx, store.ListRuleBroadcastsParams{WorkspaceID: ws, Ids: ids})
	if err != nil {
		return nil, err
	}
	out := make(map[uuid.UUID]store.ListRuleBroadcastsRow, len(rows))
	for _, r := range rows {
		out[r.ID] = r
	}
	return out, nil
}

// audienceRuleProblem says which clicked rule can no longer be answered because its broadcast is
// gone or CleanBroadcasts removed its deliveries. Taking an audience asks after reading a page: a
// broadcast that is still there then had its deliveries when the page was read.
func (s *Server) audienceRuleProblem(ctx context.Context, q *store.Queries, b store.Broadcast) (string, error) {
	rules := parseAudience(b.Audience).Rules
	found, err := ruleBroadcasts(ctx, q, b.WorkspaceID, rules)
	if err != nil {
		return "", err
	}
	kept := s.now().Add(-deliveriesKept)
	for i, r := range rules {
		if r.Type != ruleClicked {
			continue
		}
		src, ok := found[*r.BroadcastID]
		if !ok {
			return fmt.Sprintf("rule %d (%s) names a broadcast that was deleted", i+1, r.Op), nil
		}
		if src.FinishedAt != nil && src.FinishedAt.Before(kept) {
			return fmt.Sprintf("rule %d (%s) names %s, which finished more than 400 days ago: who clicked is no longer known", i+1, r.Op, strconv.Quote(src.Name)), nil
		}
	}
	return "", nil
}

func ruleReviewItem(b store.Broadcast, detail string) oas.BroadcastReviewItem {
	it := oas.BroadcastReviewItem{Key: oas.BroadcastReviewKeyAudienceRules, Status: oas.ReviewOk}
	if detail == "" {
		return it
	}
	fix := ": change or remove the rule"
	if b.Kind == bcOnce && b.State != bcDraft {
		fix = ": cancel this broadcast, duplicate it and change the rule there"
	}
	it.Status, it.Detail = oas.ReviewBlocking, new(detail+fix)
	return it
}

func (s *Server) reviewAudienceRules(ctx context.Context, q *store.Queries, l *reviewList, b store.Broadcast) error {
	if len(parseAudience(b.Audience).Rules) == 0 {
		return nil
	}
	detail, err := s.audienceRuleProblem(ctx, q, b)
	if err == nil {
		l.items = append(l.items, ruleReviewItem(b, detail))
	}
	return err
}

func ruleText(r bcRule, found map[uuid.UUID]store.ListRuleBroadcastsRow) string {
	if r.Type != ruleClicked {
		return strings.TrimSpace(r.Type + " " + r.Op + " " + deref(r.Value))
	}
	name := "a deleted broadcast"
	if b, ok := found[*r.BroadcastID]; ok {
		name = strconv.Quote(b.Name)
	}
	return r.Op + " " + name
}
