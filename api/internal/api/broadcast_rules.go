package api

import (
	"context"
	"fmt"
	"net/http"
	"slices"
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
	maxRuleTags      = 10

	ruleClicked = string(oas.RuleClicked)
	ruleTag     = string(oas.RuleTag)
)

var errClickRule = problem(http.StatusBadRequest, "click_rule_invalid", "a click rule needs a broadcast of this inbox that was sent with click tracking")

type bcRule struct {
	Type        string      `json:"type"`
	Op          string      `json:"op"`
	Value       *string     `json:"value,omitempty"`
	BroadcastID *uuid.UUID  `json:"broadcast_id,omitempty"`
	TagIDs      []uuid.UUID `json:"tag_ids,omitempty"`
}

func rulesJSON(a bcAudience) []byte {
	if len(a.Rules) == 0 {
		return []byte("[]")
	}
	return mustJSON(a.Rules)
}

func ruleBody(r bcRule) oas.BroadcastAudienceRule {
	out := oas.BroadcastAudienceRule{Type: oas.BroadcastAudienceRuleType(r.Type), Op: oas.BroadcastAudienceRuleOp(r.Op), Value: r.Value, BroadcastId: r.BroadcastID}
	if r.TagIDs != nil {
		out.TagIds = new(slices.Clone(r.TagIDs))
	}
	return out
}

func ruleTypeOf(op oas.BroadcastAudienceRuleOp) string {
	switch op {
	case oas.RuleOpClicked, oas.RuleOpNotClicked:
		return ruleClicked
	case oas.RuleOpHas, oas.RuleOpHasNot:
		return ruleTag
	default:
		return ""
	}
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
			return nil, errValidation("audience.rules: type must be first_seen, last_active, clicked or tag")
		}
		br := bcRule{Type: string(r.Type), Op: string(r.Op)}
		special := ""
		if r.Type == oas.RuleClicked || r.Type == oas.RuleTag {
			special = br.Type
		}
		if !r.Op.Valid() || ruleTypeOf(r.Op) != special {
			return nil, errValidation("audience.rules: " + string(r.Type) + " does not take " + string(r.Op))
		}
		switch special {
		case ruleClicked:
			if r.BroadcastId == nil {
				return nil, errClickRule
			}
			br.BroadcastID = new(*r.BroadcastId)
		case ruleTag:
			if r.TagIds == nil || len(*r.TagIds) == 0 || len(*r.TagIds) > maxRuleTags {
				return nil, errValidation("audience.rules: tag_ids must name 1 to 10 tags")
			}
			br.TagIDs = uniqueIDs(*r.TagIds)
		default:
			v, err := checkDayValue("audience.rules", br.Op, r.Value)
			if err != nil {
				return nil, err
			}
			br.Value = v
		}
		out = append(out, br)
	}
	found, err := ruleSourcesOf(ctx, q, ws, out)
	if err != nil {
		return nil, err
	}
	for _, r := range out {
		switch r.Type {
		case ruleClicked:
			if b, ok := found.broadcasts[*r.BroadcastID]; !ok || b.InboxID != inboxID || b.StartedAt == nil || !b.Clicks {
				return nil, errClickRule
			}
		case ruleTag:
			if found.lacksTag(r) {
				return nil, errValidation("audience.rules names a tag that does not exist")
			}
		}
	}
	return out, nil
}

// ruleSources are the broadcasts and tags the rules name that still exist.
type ruleSources struct {
	broadcasts map[uuid.UUID]store.ListRuleBroadcastsRow
	tags       map[uuid.UUID]string
}

func (f ruleSources) lacksTag(r bcRule) bool {
	return slices.ContainsFunc(r.TagIDs, func(id uuid.UUID) bool {
		_, ok := f.tags[id]
		return !ok
	})
}

func ruleSourcesOf(ctx context.Context, q *store.Queries, ws uuid.UUID, rules []bcRule) (ruleSources, error) {
	out := ruleSources{broadcasts: map[uuid.UUID]store.ListRuleBroadcastsRow{}, tags: map[uuid.UUID]string{}}
	var broadcasts, tags []uuid.UUID
	for _, r := range rules {
		if r.BroadcastID != nil {
			broadcasts = append(broadcasts, *r.BroadcastID)
		}
		tags = append(tags, r.TagIDs...)
	}
	if len(broadcasts) > 0 {
		rows, err := q.ListRuleBroadcasts(ctx, store.ListRuleBroadcastsParams{WorkspaceID: ws, Ids: broadcasts})
		if err != nil {
			return out, err
		}
		for _, r := range rows {
			out.broadcasts[r.ID] = r
		}
	}
	if len(tags) > 0 {
		rows, err := q.ListContactTagNames(ctx, store.ListContactTagNamesParams{WorkspaceID: ws, Ids: tags})
		if err != nil {
			return out, err
		}
		for _, r := range rows {
			out.tags[r.ID] = r.Name
		}
	}
	return out, nil
}

// audienceRuleProblem says which rule can no longer be answered because a tag it names is gone, or
// its broadcast is or CleanBroadcasts removed its deliveries. Taking an audience asks after reading a
// page: what is still there then had its deliveries or its people when the page was read.
func (s *Server) audienceRuleProblem(ctx context.Context, q *store.Queries, b store.Broadcast) (string, error) {
	a := parseAudience(b.Audience)
	if a.rulesLost {
		return "an older server copied this audience without its rules", nil
	}
	rules := a.Rules
	found, err := ruleSourcesOf(ctx, q, b.WorkspaceID, rules)
	if err != nil {
		return "", err
	}
	kept := s.now().Add(-deliveriesKept)
	for i, r := range rules {
		if r.Type == ruleTag && found.lacksTag(r) {
			return fmt.Sprintf("rule %d (%s) names a tag that was deleted", i+1, r.Op), nil
		}
		if r.Type != ruleClicked {
			continue
		}
		src, ok := found.broadcasts[*r.BroadcastID]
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
	if parseAudience(b.Audience).rulesLost {
		fix = ": save the audience again with the rules it should have"
	}
	if b.Kind == bcOnce && b.State != bcDraft {
		fix = ": cancel this broadcast, duplicate it and change the rule there"
	}
	it.Status, it.Detail = oas.ReviewBlocking, new(detail+fix)
	return it
}

func (s *Server) reviewAudienceRules(ctx context.Context, q *store.Queries, l *reviewList, b store.Broadcast) error {
	if a := parseAudience(b.Audience); len(a.Rules) == 0 && !a.rulesLost {
		return nil
	}
	detail, err := s.audienceRuleProblem(ctx, q, b)
	if err == nil {
		l.items = append(l.items, ruleReviewItem(b, detail))
	}
	return err
}

func ruleText(r bcRule, found ruleSources) string {
	switch r.Type {
	case ruleClicked:
		name := "a deleted broadcast"
		if b, ok := found.broadcasts[*r.BroadcastID]; ok {
			name = strconv.Quote(b.Name)
		}
		return r.Op + " " + name
	case ruleTag:
		names := make([]string, len(r.TagIDs))
		for i, id := range r.TagIDs {
			names[i] = "a deleted tag"
			if name, ok := found.tags[id]; ok {
				names[i] = strconv.Quote(name)
			}
		}
		return "tag " + r.Op + " " + strings.Join(names, ", ")
	default:
		return strings.TrimSpace(r.Type + " " + r.Op + " " + deref(r.Value))
	}
}
