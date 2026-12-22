package api

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"maps"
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
	signoffRequested        = string(oas.SignoffStateRequested)
	signoffChangesRequested = string(oas.SignoffStateChangesRequested)
	maxSignoffText          = 1000
	maxSignoffShown         = 300
)

var (
	limitSignoffRequests   = limit{20, time.Hour}
	errSignoffRequired     = problem(http.StatusConflict, "signoff_required", "this workspace sends one-off broadcasts only after a sign-off: ask an owner or admin to approve it")
	errSignoffKeepsWhat    = problem(http.StatusConflict, "signoff_required", "this workspace sends one-off broadcasts only as approved: unschedule it, change it and ask for a sign-off again")
	errSignoffTriggered    = problem(http.StatusBadRequest, "signoff_not_for_triggered", "a triggered e-mail starts with confirm_service, not a sign-off")
	errSignoffNotRequested = problem(http.StatusConflict, "signoff_not_requested", "nobody is waiting for a sign-off of this broadcast")
	errSignoffOwnRequest   = problem(http.StatusConflict, "signoff_own_request", "someone other than who asked answers a sign-off")
	errSignoffSendAtPassed = problem(http.StatusConflict, "send_at_passed", "the time asked for has passed; give send_at or send_at_local")
	errSignoffNeedsTwo     = problem(http.StatusConflict, "signoff_needs_two_managers", "a sign-off needs a second owner or admin; invite one first")
	errSignoffWithdraw     = problem(http.StatusForbidden, "forbidden", "only who asked, an owner or an admin withdraws a sign-off request")
)

func errChangedSinceReview(revision string) *apiError {
	e := problem(http.StatusConflict, "changed_since_review", "the draft changed since you saw it; look at it again")
	e.Extra = map[string]any{"revision": revision}
	return e
}

// signoffRevision is what a reviewer judges, in a fixed order; the name and the goal are not part of it.
type signoffRevision struct {
	Subject       string                   `json:"subject"`
	Preheader     string                   `json:"preheader"`
	Translations  map[string]bcTranslation `json:"translations"`
	ChannelID     *uuid.UUID               `json:"channel_id"`
	DesignID      *uuid.UUID               `json:"design_id"`
	DesignVersion *int32                   `json:"design_version"`
	Audience      bcAudience               `json:"audience"`
	PerHour       *int32                   `json:"per_hour"`
	PerDay        *int32                   `json:"per_day"`
	PerMonth      *int32                   `json:"per_month"`
	Timezone      string                   `json:"timezone"`
	WindowStart   *int16                   `json:"window_start"`
	WindowEnd     *int16                   `json:"window_end"`
	ClickTracking bool                     `json:"click_tracking"`
	Utm           bool                     `json:"utm"`
	UtmCampaign   string                   `json:"utm_campaign"`
	SendAt        *time.Time               `json:"send_at"`
}

func revisionOf(b store.Broadcast, designVersion *int32, sendAt *time.Time) string {
	r := signoffRevision{
		Subject: b.Subject, Preheader: b.Preheader, Translations: parseTranslations(b.Translations), ChannelID: b.ChannelID,
		DesignID: b.DesignID, Audience: parseAudience(b.Audience), PerHour: b.PacePerHour, PerDay: b.PacePerDay, PerMonth: b.PacePerMonth,
		Timezone: b.Timezone, WindowStart: b.SendWindowStart, WindowEnd: b.SendWindowEnd, ClickTracking: b.ClickTracking, Utm: b.Utm,
		UtmCampaign: b.UtmCampaign,
	}
	if b.DesignID != nil {
		r.DesignVersion = designVersion
	}
	if sendAt != nil {
		r.SendAt = new(sendAt.UTC().Truncate(time.Second))
	}
	raw, _ := json.Marshal(r)
	sum := sha256.Sum256(raw)
	return hex.EncodeToString(sum[:8])
}

// signoffSnapshot is the draft as a reviewer reads it, field by field, for "changes since your review".
type signoffSnapshot map[oas.BroadcastSignoffField]string

var signoffFields = []oas.BroadcastSignoffField{
	oas.BroadcastSignoffFieldSubject, oas.BroadcastSignoffFieldPreheader, oas.BroadcastSignoffFieldTranslations, oas.BroadcastSignoffFieldDesign,
	oas.BroadcastSignoffFieldSendAt, oas.BroadcastSignoffFieldAudience, oas.BroadcastSignoffFieldChannel, oas.BroadcastSignoffFieldPace,
	oas.BroadcastSignoffFieldSendWindow, oas.BroadcastSignoffFieldClickTracking, oas.BroadcastSignoffFieldUtm,
}

func onOff(v bool) string {
	if v {
		return "on"
	}
	return "off"
}

func shown(s string) string {
	if r := []rune(s); len(r) > maxSignoffShown {
		return string(r[:maxSignoffShown-1]) + "…"
	}
	return s
}

func (s *Server) signoffSnapshot(ctx context.Context, q *store.Queries, b store.Broadcast, d *store.EmailDesign, sendAt *time.Time) (signoffSnapshot, error) {
	out := signoffSnapshot{
		oas.BroadcastSignoffFieldSubject: b.Subject, oas.BroadcastSignoffFieldPreheader: b.Preheader,
		oas.BroadcastSignoffFieldClickTracking: onOff(b.ClickTracking), oas.BroadcastSignoffFieldUtm: onOff(b.Utm),
		oas.BroadcastSignoffFieldSendWindow: b.Timezone,
	}
	trans := parseTranslations(b.Translations)
	var parts []string
	for _, tag := range slices.Sorted(maps.Keys(trans)) {
		parts = append(parts, tag+": "+strings.TrimSpace(trans[tag].Subject+" | "+trans[tag].Preheader))
	}
	out[oas.BroadcastSignoffFieldTranslations] = strings.Join(parts, "; ")
	if b.Utm {
		out[oas.BroadcastSignoffFieldUtm] = "on, campaign " + b.UtmCampaign
	}
	if d != nil {
		out[oas.BroadcastSignoffFieldDesign] = d.Name + " · version " + strconv.Itoa(int(d.Version))
	}
	if sendAt != nil {
		out[oas.BroadcastSignoffFieldSendAt] = sendAt.UTC().Format(time.RFC3339)
	}
	a := parseAudience(b.Audience)
	if len(a.ListIDs) > 0 {
		lists, err := q.ListMailingListsByIDs(ctx, store.ListMailingListsByIDsParams{WorkspaceID: b.WorkspaceID, Ids: a.ListIDs})
		if err != nil {
			return nil, err
		}
		names := map[uuid.UUID]string{}
		for _, l := range lists {
			names[l.ID] = l.Name
		}
		parts = parts[:0]
		for _, id := range a.ListIDs {
			parts = append(parts, names[id])
		}
		aud := strings.Join(parts, ", ")
		for _, c := range a.Conditions {
			v := deref(c.Value)
			if len(c.Values) > 0 {
				v = strings.Join(c.Values, ", ")
			}
			aud += "; " + strings.TrimSpace(c.Attribute+" "+c.Op+" "+v)
		}
		found, err := ruleBroadcasts(ctx, q, b.WorkspaceID, a.Rules)
		if err != nil {
			return nil, err
		}
		for _, r := range a.Rules {
			aud += "; " + ruleText(r, found)
		}
		if len(a.Locales) > 0 {
			aud += "; languages " + strings.Join(a.Locales, ", ")
		}
		out[oas.BroadcastSignoffFieldAudience] = aud
	}
	if b.ChannelID != nil {
		ch, err := q.GetEmailChannel(ctx, store.GetEmailChannelParams{WorkspaceID: b.WorkspaceID, ChannelID: *b.ChannelID})
		if err != nil && !store.IsNotFound(err) {
			return nil, err
		}
		if err == nil {
			out[oas.BroadcastSignoffFieldChannel] = strings.TrimSpace(ch.DisplayName + " <" + ch.Address + ">")
		}
	}
	parts = parts[:0]
	for _, p := range []struct {
		n    *int32
		unit string
	}{{b.PacePerHour, "an hour"}, {b.PacePerDay, "a day"}, {b.PacePerMonth, "in 30 days"}} {
		if p.n != nil {
			parts = append(parts, fmt.Sprintf("%d %s", *p.n, p.unit))
		}
	}
	out[oas.BroadcastSignoffFieldPace] = strings.Join(parts, ", ")
	if w, ok := windowOf(b); ok {
		body := w.body()
		out[oas.BroadcastSignoffFieldSendWindow] = body.Start + "–" + body.End + " " + b.Timezone
	}
	for k, v := range out {
		out[k] = shown(v)
	}
	return out, nil
}

func signoffChanges(before, after signoffSnapshot) []oas.BroadcastSignoffChange {
	items := []oas.BroadcastSignoffChange{}
	for _, f := range signoffFields {
		if before[f] != after[f] {
			items = append(items, oas.BroadcastSignoffChange{Field: f, Before: before[f], After: after[f]})
		}
	}
	return items
}

// signoffDesign is the draft's design as it is now, locked with lock; nil without one.
func signoffDesign(ctx context.Context, q *store.Queries, b store.Broadcast, lock bool) (*store.EmailDesign, error) {
	if b.DesignID == nil {
		return nil, nil
	}
	get := q.GetEmailDesign
	if lock {
		get = func(ctx context.Context, arg store.GetEmailDesignParams) (store.EmailDesign, error) {
			return q.LockEmailDesign(ctx, store.LockEmailDesignParams(arg))
		}
	}
	d, err := get(ctx, store.GetEmailDesignParams{WorkspaceID: b.WorkspaceID, ID: *b.DesignID})
	if store.IsNotFound(err) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &d, nil
}

func designVersionOf(d *store.EmailDesign) *int32 {
	if d == nil {
		return nil
	}
	return new(d.Version)
}

func requesterActor(by, byKey *uuid.UUID, name string) *oas.BroadcastActivityActor {
	if byKey != nil {
		return &oas.BroadcastActivityActor{Kind: oas.BroadcastActivityActorKindApiKey, ApiKeyId: byKey, Name: name}
	}
	return &oas.BroadcastActivityActor{Kind: oas.BroadcastActivityActorKindMember, MemberId: by, Name: name}
}

// memberSession is a member acting through the panel or an app session: never a key, an OAuth
// token, an assistant or the system.
func memberSession(p principal) bool {
	return !p.isKey() && !p.isGrant() && p.rule == nil && !p.auto && p.memberID != uuid.Nil()
}

func (p principal) asked(so store.GetBroadcastSignoffRow) bool {
	if p.isKey() {
		return sameID(so.RequestedByKey, new(p.keyID))
	}
	return p.memberID != uuid.Nil() && sameID(signoffAsker(so), new(p.memberID))
}

func signoffAsker(so store.GetBroadcastSignoffRow) *uuid.UUID {
	if so.RequestedByKey != nil {
		return so.KeyCreator
	}
	return so.RequestedBy
}

func requesterMember(ctx context.Context, q *store.Queries, p principal) (*uuid.UUID, error) {
	if !p.isKey() {
		return p.memberRef(), nil
	}
	k, err := q.GetAPIKey(ctx, store.GetAPIKeyParams{WorkspaceID: p.workspaceID, ID: p.keyID})
	if err != nil {
		return nil, err
	}
	return k.CreatedBy, nil
}

// signoffReviewers are the owners and admins who see the broadcast's inbox, without exclude.
func signoffReviewers(ctx context.Context, q *store.Queries, b store.Broadcast, exclude *uuid.UUID) ([]oas.BroadcastSignoffMember, error) {
	rows, err := q.ListSignoffReviewers(ctx, store.ListSignoffReviewersParams{WorkspaceID: b.WorkspaceID, InboxID: b.InboxID})
	if err != nil {
		return nil, err
	}
	out := []oas.BroadcastSignoffMember{}
	for _, r := range rows {
		if exclude == nil || r.ID != *exclude {
			out = append(out, oas.BroadcastSignoffMember{Id: r.ID, Name: r.Name})
		}
	}
	return out, nil
}

func (s *Server) signoffBody(ctx context.Context, q *store.Queries, p principal, b store.Broadcast) (oas.BroadcastSignoff, error) {
	w, err := q.GetWorkspace(ctx, b.WorkspaceID)
	if err != nil {
		return oas.BroadcastSignoff{}, err
	}
	out := oas.BroadcastSignoff{State: oas.SignoffStateNone, Required: w.BroadcastsRequireSignoff && b.Kind == bcOnce}
	d, err := signoffDesign(ctx, q, b, false)
	if err != nil {
		return out, err
	}
	so, err := q.GetBroadcastSignoff(ctx, store.GetBroadcastSignoffParams{WorkspaceID: b.WorkspaceID, BroadcastID: b.ID})
	open := err == nil
	if err != nil && !store.IsNotFound(err) {
		return out, err
	}
	if !open {
		out.Revision = revisionOf(b, designVersionOf(d), nil)
		asker, err := requesterMember(ctx, q, p)
		if err != nil {
			return out, err
		}
		out.Eligible, err = signoffReviewers(ctx, q, b, asker)
		return out, err
	}
	out.State = oas.BroadcastSignoffState(so.State)
	out.Revision = revisionOf(b, designVersionOf(d), so.SendAt)
	out.Stale = out.Revision != so.RequestedRevision
	out.RequestedBy, out.RequestedAt, out.SendAt = requesterActor(so.RequestedBy, so.RequestedByKey, so.RequesterName), &so.RequestedAt, so.SendAt
	if so.Note != "" {
		out.Note = new(so.Note)
	}
	if so.ReviewerID != nil {
		out.Reviewer = &oas.BroadcastSignoffMember{Id: *so.ReviewerID, Name: so.ReviewerName}
	}
	if so.State == signoffChangesRequested && so.DecidedComment != "" {
		out.Comment = new(so.DecidedComment)
	}
	base, at, by := so.Snapshot, so.RequestedAt, *out.RequestedBy
	if so.DecidedSnapshot != nil && so.DecidedAt != nil {
		base, at, by = so.DecidedSnapshot, *so.DecidedAt, oas.BroadcastActivityActor{Kind: oas.BroadcastActivityActorKindMember, MemberId: so.DecidedBy, Name: so.DeciderName}
	}
	var before signoffSnapshot
	if err := json.Unmarshal(base, &before); err != nil {
		return out, err
	}
	now, err := s.signoffSnapshot(ctx, q, b, d, so.SendAt)
	if err != nil {
		return out, err
	}
	out.ChangesSince = &oas.BroadcastSignoffChanges{At: at, By: by, Items: signoffChanges(before, now)}
	if out.Eligible, err = signoffReviewers(ctx, q, b, signoffAsker(so)); err != nil {
		return out, err
	}
	out.CanAnswer = so.State == signoffRequested && memberSession(p) && requireManager(p) == nil && !p.asked(so) &&
		s.broadcastMode() != broadcastsOff && slices.ContainsFunc(out.Eligible, func(m oas.BroadcastSignoffMember) bool { return m.Id == p.memberID })
	return out, nil
}

// withSignoffs adds the open sign-off of each draft to the bodies of bs.
func (s *Server) withSignoffs(ctx context.Context, q *store.Queries, ws uuid.UUID, bs []store.Broadcast, out []oas.Broadcast) error {
	var ids []uuid.UUID
	for _, b := range bs {
		if b.State == bcDraft && b.Kind == bcOnce {
			ids = append(ids, b.ID)
		}
	}
	if len(ids) == 0 {
		return nil
	}
	rows, err := q.ListBroadcastSignoffs(ctx, store.ListBroadcastSignoffsParams{WorkspaceID: ws, BroadcastIds: ids})
	if err != nil {
		return err
	}
	byID := map[uuid.UUID]store.ListBroadcastSignoffsRow{}
	for _, r := range rows {
		byID[r.BroadcastID] = r
	}
	for i, b := range bs {
		r, ok := byID[b.ID]
		if !ok {
			continue
		}
		out[i].Signoff = &oas.BroadcastSignoffSummary{
			State: oas.BroadcastSignoffState(r.State), RequestedBy: requesterActor(r.RequestedBy, r.RequestedByKey, r.RequesterName),
			RequestedAt: r.RequestedAt, ReviewerId: r.ReviewerID, Stale: revisionOf(b, r.DesignVersion, r.SendAt) != r.RequestedRevision,
		}
	}
	return nil
}

func (s *Server) broadcastBodyWithSignoff(ctx context.Context, q *store.Queries, b store.Broadcast) (oas.Broadcast, error) {
	out := []oas.Broadcast{s.broadcastBody(b)}
	err := s.withSignoffs(ctx, q, b.WorkspaceID, []store.Broadcast{b}, out)
	return out[0], err
}

func (s *Server) emitSignoff(ctx context.Context, q *store.Queries, events *eventBatch, b store.Broadcast) error {
	body, err := s.broadcastBodyWithSignoff(ctx, q, b)
	if err != nil {
		return err
	}
	inbox := b.InboxID
	events.add(eventBroadcastUpdated, &inbox, nil, oas.BroadcastEventData{Broadcast: body})
	return nil
}

// signoffSendAt resolves the time an author or a reviewer gives; nil when neither field is set.
func (s *Server) signoffSendAt(b store.Broadcast, at *time.Time, local *string) (*time.Time, error) {
	if local != nil {
		if at != nil {
			return nil, errValidation("give send_at or send_at_local, not both")
		}
		t, err := parseLocalDateTime(*local, zoneOf(b))
		if err != nil {
			return nil, err
		}
		at = &t
	}
	if at == nil {
		return nil, nil
	}
	if at.After(s.now().Add(maxScheduleAhead)) {
		return nil, errValidation("send_at must be at most 90 days ahead")
	}
	return new(at.UTC().Truncate(time.Second)), nil
}

func (s *Server) GetBroadcastSignoff(ctx context.Context, req oas.GetBroadcastSignoffRequestObject) (oas.GetBroadcastSignoffResponseObject, error) {
	p := principalFrom(ctx)
	b, err := visibleBroadcast(ctx, s.st.Queries, p, req.BroadcastId, false)
	if err != nil {
		return nil, err
	}
	out, err := s.signoffBody(ctx, s.st.Queries, p, b)
	if err != nil {
		return nil, err
	}
	return oas.GetBroadcastSignoff200JSONResponse(out), nil
}

func (s *Server) RequestBroadcastSignoff(ctx context.Context, req oas.RequestBroadcastSignoffRequestObject) (oas.RequestBroadcastSignoffResponseObject, error) {
	p := principalFrom(ctx)
	b, err := visibleBroadcast(ctx, s.st.Queries, p, req.BroadcastId, false)
	if err != nil {
		return nil, err
	}
	if err := s.requireBroadcastWriter(p); err != nil {
		return nil, err
	}
	if b.Kind == bcTriggered {
		return nil, errSignoffTriggered
	}
	if b.State != bcDraft {
		return nil, errBroadcastNotDraft
	}
	in, err := s.st.GetInbox(ctx, store.GetInboxParams{WorkspaceID: p.workspaceID, ID: b.InboxID})
	if err != nil {
		return nil, err
	}
	if in.Personal {
		return nil, errPersonalMailbox("nobody else sees a personal mailbox, so nobody can sign off its broadcasts")
	}
	body := req.Body
	if body == nil {
		body = &oas.BroadcastSignoffRequest{}
	}
	note, err := trimmed(deref(body.Note), 0, maxSignoffText, "note")
	if err != nil {
		return nil, err
	}
	sendAt, err := s.signoffSendAt(b, body.SendAt, body.SendAtLocal)
	if err != nil {
		return nil, err
	}
	if sendAt != nil && !sendAt.After(s.now()) {
		return nil, errValidation("send_at must be in the future; leave it out to send when approved")
	}
	asker, err := requesterMember(ctx, s.st.Queries, p)
	if err != nil {
		return nil, err
	}
	eligible, err := signoffReviewers(ctx, s.st.Queries, b, asker)
	if err != nil {
		return nil, err
	}
	if len(eligible) == 0 {
		return nil, errSignoffNeedsTwo
	}
	to := make([]uuid.UUID, len(eligible))
	for i, m := range eligible {
		to[i] = m.Id
	}
	if body.ReviewerId != nil {
		if !slices.Contains(to, *body.ReviewerId) {
			return nil, errValidation("reviewer_id must be an owner or admin who sees the inbox, not you")
		}
		to = []uuid.UUID{*body.ReviewerId}
	}
	if err := s.rateLimit(ctx, rateCheck{"broadcast-signoff:" + b.ID.String(), limitSignoffRequests}); err != nil {
		return nil, err
	}
	review, err := s.reviewBroadcast(ctx, s.st.Queries, b)
	if err != nil {
		return nil, err
	}
	if blocking := blockingBut(review.Items, oas.BroadcastReviewKeySignoff); len(blocking) > 0 {
		return nil, reviewFailed(blocking)
	}
	err = s.inTx(ctx, p.workspaceID, func(q *store.Queries, events *eventBatch) error {
		cur, err := visibleBroadcast(ctx, q, p, b.ID, true)
		if err != nil {
			return err
		}
		if cur.State != bcDraft {
			return errBroadcastNotDraft
		}
		if !cur.UpdatedAt.Equal(b.UpdatedAt) {
			return problem(http.StatusConflict, "broadcast_changed", "the draft changed while it was reviewed; ask again")
		}
		d, err := signoffDesign(ctx, q, cur, false)
		if err != nil {
			return err
		}
		rev := revisionOf(cur, designVersionOf(d), sendAt)
		snap, err := s.signoffSnapshot(ctx, q, cur, d, sendAt)
		if err != nil {
			return err
		}
		arg := store.PutBroadcastSignoffParams{
			WorkspaceID: p.workspaceID, BroadcastID: cur.ID, RequestedBy: p.memberRef(), ReviewerID: body.ReviewerId, Note: note,
			SendAt: sendAt, Revision: rev, Snapshot: mustJSON(snap), Now: s.now(),
		}
		if p.isKey() {
			arg.RequestedByKey = new(p.keyID)
		}
		if err := q.PutBroadcastSignoff(ctx, arg); err != nil {
			return err
		}
		detail := oas.BroadcastActivityDetail{SendAt: sendAt, Recipients: &review.Recipients}
		if body.ReviewerId != nil {
			detail.MemberIds = &[]uuid.UUID{*body.ReviewerId}
		}
		act, err := s.noteActivity(ctx, q, p, cur, oas.BroadcastActivityKindSignoffRequested, note, detail)
		if err != nil {
			return err
		}
		if err := s.audit(ctx, q, p, oas.AuditBroadcastSignoffRequested, oas.AuditTargetBroadcast, cur.ID, signoffAudit(cur, rev, body.ReviewerId, nil)); err != nil {
			return err
		}
		if err := s.deleteUnreadBroadcastFeed(ctx, q, store.DeleteUnreadBroadcastFeedParams{WorkspaceID: p.workspaceID, BroadcastID: cur.ID, Event: string(oas.FeedBroadcastApprovalRequested)}); err != nil {
			return err
		}
		if err := s.recordBroadcastFeed(ctx, q, p.workspaceID, oas.FeedBroadcastApprovalRequested, to, cur.ID, act.ActorName, note, s.now()); err != nil {
			return err
		}
		return s.emitSignoff(ctx, q, events, cur)
	})
	if err != nil {
		return nil, err
	}
	b, err = visibleBroadcast(ctx, s.st.Queries, p, b.ID, false)
	if err != nil {
		return nil, err
	}
	out, err := s.signoffBody(ctx, s.st.Queries, p, b)
	if err != nil {
		return nil, err
	}
	return oas.RequestBroadcastSignoff200JSONResponse(out), nil
}

func (s *Server) clearSignoffAnswers(ctx context.Context, q *store.Queries, ws, broadcast uuid.UUID) error {
	for _, ev := range []oas.FeedEvent{oas.FeedBroadcastChangesRequested, oas.FeedBroadcastApproved} {
		if err := s.deleteUnreadBroadcastFeed(ctx, q, store.DeleteUnreadBroadcastFeedParams{WorkspaceID: ws, BroadcastID: broadcast, Event: string(ev)}); err != nil {
			return err
		}
	}
	return nil
}

func signoffAudit(b store.Broadcast, revision string, reviewer *uuid.UUID, recipients *int64) auditDetails {
	d := auditDetails{"name": b.Name, "revision": revision}
	if reviewer != nil {
		d["reviewer_id"] = *reviewer
	}
	if recipients != nil {
		d["recipients"] = *recipients
	}
	return d
}

func blockingBut(items []oas.BroadcastReviewItem, skip oas.BroadcastReviewKey) []oas.BroadcastReviewItem {
	var out []oas.BroadcastReviewItem
	for _, it := range items {
		if it.Status == oas.ReviewBlocking && it.Key != skip {
			out = append(out, it)
		}
	}
	return out
}

func (s *Server) WithdrawBroadcastSignoff(ctx context.Context, req oas.WithdrawBroadcastSignoffRequestObject) (oas.WithdrawBroadcastSignoffResponseObject, error) {
	p := principalFrom(ctx)
	err := s.inTx(ctx, p.workspaceID, func(q *store.Queries, events *eventBatch) error {
		b, err := visibleBroadcast(ctx, q, p, req.BroadcastId, true)
		if err != nil {
			return err
		}
		so, err := q.GetBroadcastSignoff(ctx, store.GetBroadcastSignoffParams{WorkspaceID: p.workspaceID, BroadcastID: b.ID})
		if store.IsNotFound(err) {
			return errSignoffNotRequested
		}
		if err != nil {
			return err
		}
		if !p.asked(so) && requireManager(p) != nil {
			return errSignoffWithdraw
		}
		if _, err := q.DeleteBroadcastSignoff(ctx, store.DeleteBroadcastSignoffParams{WorkspaceID: p.workspaceID, BroadcastID: b.ID}); err != nil {
			return err
		}
		if err := s.deleteUnreadBroadcastFeed(ctx, q, store.DeleteUnreadBroadcastFeedParams{WorkspaceID: p.workspaceID, BroadcastID: b.ID, Event: string(oas.FeedBroadcastApprovalRequested)}); err != nil {
			return err
		}
		if _, err := s.noteActivity(ctx, q, p, b, oas.BroadcastActivityKindSignoffWithdrawn, "", oas.BroadcastActivityDetail{}); err != nil {
			return err
		}
		if err := s.audit(ctx, q, p, oas.AuditBroadcastSignoffWithdrawn, oas.AuditTargetBroadcast, b.ID, signoffAudit(b, so.RequestedRevision, so.ReviewerID, nil)); err != nil {
			return err
		}
		return s.emitSignoff(ctx, q, events, b)
	})
	if err != nil {
		return nil, err
	}
	return oas.WithdrawBroadcastSignoff204Response{}, nil
}

// openSignoff is the sign-off of the locked draft b that p may answer with revision.
func (s *Server) openSignoff(ctx context.Context, q *store.Queries, p principal, b store.Broadcast, revision string) (store.GetBroadcastSignoffRow, error) {
	so, err := q.GetBroadcastSignoff(ctx, store.GetBroadcastSignoffParams{WorkspaceID: b.WorkspaceID, BroadcastID: b.ID})
	if store.IsNotFound(err) || (err == nil && so.State != signoffRequested) {
		return so, errSignoffNotRequested
	}
	if err != nil {
		return so, err
	}
	if p.asked(so) {
		return so, errSignoffOwnRequest
	}
	d, err := signoffDesign(ctx, q, b, true)
	if err != nil {
		return so, err
	}
	if rev := revisionOf(b, designVersionOf(d), so.SendAt); rev != revision {
		return so, errChangedSinceReview(rev)
	}
	return so, nil
}

func (s *Server) AnswerBroadcastSignoff(ctx context.Context, req oas.AnswerBroadcastSignoffRequestObject) (oas.AnswerBroadcastSignoffResponseObject, error) {
	p := principalFrom(ctx)
	body := req.Body
	b, err := visibleBroadcast(ctx, s.st.Queries, p, req.BroadcastId, false)
	if err != nil {
		return nil, err
	}
	if !memberSession(p) {
		return nil, errMemberSessionRequired
	}
	if err := requireManager(p); err != nil {
		return nil, err
	}
	if s.broadcastMode() == broadcastsOff {
		return nil, errBroadcastsDisabled
	}
	if body.Revision == "" {
		return nil, errValidation("revision must be the one the sign-off showed")
	}
	switch body.Decision {
	case oas.SignoffRequestChanges:
		out, err := s.requestSignoffChanges(ctx, p, b, body)
		if err != nil {
			return nil, err
		}
		return oas.AnswerBroadcastSignoff200JSONResponse(out), nil
	case oas.SignoffApprove:
	default:
		return nil, errValidation("decision must be approve or request_changes")
	}
	if body.ConfirmRecipients == nil {
		return nil, errValidation("confirm_recipients must be the audience count you saw")
	}
	comment, err := trimmed(deref(body.Comment), 0, maxSignoffText, "comment")
	if err != nil {
		return nil, err
	}
	at, err := s.signoffSendAt(b, body.SendAt, body.SendAtLocal)
	if err != nil {
		return nil, err
	}
	so, err := s.st.GetBroadcastSignoff(ctx, store.GetBroadcastSignoffParams{WorkspaceID: p.workspaceID, BroadcastID: b.ID})
	if store.IsNotFound(err) {
		return nil, errSignoffNotRequested
	}
	if err != nil {
		return nil, err
	}
	now := s.now()
	if at == nil && so.SendAt != nil {
		if !so.SendAt.After(now) {
			return nil, errSignoffSendAtPassed
		}
		at = so.SendAt
	}
	sendAt := now
	if at != nil {
		if !at.After(now) {
			return nil, errSignoffSendAtPassed
		}
		sendAt = *at
	}
	w, err := s.st.GetWorkspace(ctx, p.workspaceID)
	if err != nil {
		return nil, err
	}
	if err := s.sendGate(p, w); err != nil {
		return nil, err
	}
	out, err := s.scheduleBroadcastDraft(ctx, p, b, sendAt, body.ConfirmRecipients, func(q *store.Queries, cur store.Broadcast, recipients int64) error {
		so, err := s.openSignoff(ctx, q, p, cur, body.Revision)
		if err != nil {
			return err
		}
		act, err := s.noteActivity(ctx, q, p, cur, oas.BroadcastActivityKindSignoffApproved, comment, oas.BroadcastActivityDetail{SendAt: &sendAt, Recipients: &recipients})
		if err != nil {
			return err
		}
		if err := s.audit(ctx, q, p, oas.AuditBroadcastSignoffApproved, oas.AuditTargetBroadcast, cur.ID, signoffAudit(cur, body.Revision, so.ReviewerID, &recipients)); err != nil {
			return err
		}
		if so.RequestedBy == nil {
			return nil
		}
		if err := s.clearSignoffAnswers(ctx, q, p.workspaceID, cur.ID); err != nil {
			return err
		}
		return s.recordBroadcastFeed(ctx, q, p.workspaceID, oas.FeedBroadcastApproved, []uuid.UUID{*so.RequestedBy}, cur.ID, act.ActorName, comment, s.now())
	})
	if err != nil {
		return nil, err
	}
	return oas.AnswerBroadcastSignoff200JSONResponse(s.broadcastBody(out)), nil
}

func (s *Server) requestSignoffChanges(ctx context.Context, p principal, b store.Broadcast, body *oas.BroadcastSignoffAnswer) (oas.Broadcast, error) {
	comment, err := trimmed(deref(body.Comment), 1, maxSignoffText, "comment")
	if err != nil {
		return oas.Broadcast{}, err
	}
	if body.ConfirmRecipients != nil || body.SendAt != nil || body.SendAtLocal != nil {
		return oas.Broadcast{}, errValidation("confirm_recipients, send_at and send_at_local are for approve")
	}
	var out oas.Broadcast
	err = s.inTx(ctx, p.workspaceID, func(q *store.Queries, events *eventBatch) error {
		cur, err := visibleBroadcast(ctx, q, p, b.ID, true)
		if err != nil {
			return err
		}
		so, err := s.openSignoff(ctx, q, p, cur, body.Revision)
		if err != nil {
			return err
		}
		d, err := signoffDesign(ctx, q, cur, false)
		if err != nil {
			return err
		}
		snap, err := s.signoffSnapshot(ctx, q, cur, d, so.SendAt)
		if err != nil {
			return err
		}
		if err := q.RequestBroadcastSignoffChanges(ctx, store.RequestBroadcastSignoffChangesParams{
			WorkspaceID: p.workspaceID, BroadcastID: cur.ID, DecidedBy: p.memberRef(), Comment: comment, Snapshot: mustJSON(snap), Now: new(s.now()),
		}); err != nil {
			return err
		}
		if err := s.markBroadcastFeedRead(ctx, q, store.MarkBroadcastFeedReadParams{Now: new(s.now()), WorkspaceID: p.workspaceID, BroadcastID: cur.ID, Event: string(oas.FeedBroadcastApprovalRequested)}); err != nil {
			return err
		}
		act, err := s.noteActivity(ctx, q, p, cur, oas.BroadcastActivityKindSignoffChangesRequested, comment, oas.BroadcastActivityDetail{})
		if err != nil {
			return err
		}
		if err := s.audit(ctx, q, p, oas.AuditBroadcastSignoffChangesRequested, oas.AuditTargetBroadcast, cur.ID, signoffAudit(cur, body.Revision, so.ReviewerID, nil)); err != nil {
			return err
		}
		if so.RequestedBy != nil {
			if err := s.clearSignoffAnswers(ctx, q, p.workspaceID, cur.ID); err != nil {
				return err
			}
			if err := s.recordBroadcastFeed(ctx, q, p.workspaceID, oas.FeedBroadcastChangesRequested, []uuid.UUID{*so.RequestedBy}, cur.ID, act.ActorName, comment, s.now()); err != nil {
				return err
			}
		}
		if out, err = s.broadcastBodyWithSignoff(ctx, q, cur); err != nil {
			return err
		}
		inbox := cur.InboxID
		events.add(eventBroadcastUpdated, &inbox, nil, oas.BroadcastEventData{Broadcast: out})
		return nil
	})
	return out, err
}
