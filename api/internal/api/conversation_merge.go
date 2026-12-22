package api

import (
	"context"
	"errors"
	"net/http"
	"slices"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/realtime"
	"github.com/productdevbook/yuva/api/internal/store"
)

const maxMergeSources = 10

var (
	errInboxMismatch   = problem(http.StatusConflict, "inbox_mismatch", "every conversation must be in the target's inbox; move it there first")
	errContactMismatch = problem(http.StatusConflict, "contact_mismatch", "every conversation must belong to the target's contact")
	errChannelMismatch = problem(http.StatusConflict, "channel_mismatch", "every conversation must have the target's channel")
	errNotMergeable    = problem(http.StatusConflict, "not_mergeable", "a conversation in the trash, in spam or a member's unsent new mail cannot be merged")
	errMergeInMailbox  = problem(http.StatusForbidden, "forbidden", "only the mailbox's owner merges its conversations")
)

func errMergedInto(id uuid.UUID) *apiError {
	e := problem(http.StatusNotFound, "not_found", "the conversation was merged into another one")
	e.Extra = map[string]any{"merged_into_id": id}
	return e
}

func (s *Server) MergeConversations(ctx context.Context, req oas.MergeConversationsRequestObject) (oas.MergeConversationsResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireScope(p, oas.ConversationsWrite); err != nil {
		return nil, err
	}
	if len(req.Body.SourceIds) == 0 || len(req.Body.SourceIds) > maxMergeSources {
		return nil, errValidation("source_ids must name 1 to 10 conversations")
	}
	var order []uuid.UUID
	for _, id := range req.Body.SourceIds {
		if !slices.Contains(order, id) {
			order = append(order, id)
		}
	}
	if slices.Contains(order, req.ConversationId) {
		return nil, errValidation("source_ids must not name the conversation they are merged into")
	}
	again, err := mergedAlready(ctx, s.st.Queries, p, req.ConversationId, order)
	if err != nil {
		return nil, err
	}
	if again {
		return s.mergeResponse(ctx, req.ConversationId)
	}
	sources := slices.Clone(order)
	slices.SortFunc(sources, func(a, b uuid.UUID) int { return a.Compare(b) })
	merged := false
	_, _, err = s.deleteConversationBatch(ctx, p.workspaceID, false, func(q *store.Queries, events *eventBatch) ([]uuid.UUID, error) {
		if err := s.mergeInto(ctx, q, events, p, req.ConversationId, order); err != nil {
			return nil, err
		}
		merged = true
		return sources, nil
	})
	if err != nil {
		return nil, err
	}
	if !merged {
		return nil, errConversationGone
	}
	return s.mergeResponse(ctx, req.ConversationId)
}

func (s *Server) mergeResponse(ctx context.Context, id uuid.UUID) (oas.MergeConversationsResponseObject, error) {
	res, err := s.GetConversation(ctx, oas.GetConversationRequestObject{ConversationId: id})
	if err != nil {
		return nil, err
	}
	return oas.MergeConversations200JSONResponse(res.(oas.GetConversation200JSONResponse)), nil
}

// mergedAlready reports a retry of a merge that went through: every source already redirects to
// the target, which the caller may still merge into.
func mergedAlready(ctx context.Context, q *store.Queries, p principal, targetID uuid.UUID, sources []uuid.UUID) (bool, error) {
	for _, id := range sources {
		to, ok, err := mergedInto(ctx, q, p.workspaceID, id)
		if err != nil || !ok || to != targetID {
			return false, err
		}
	}
	c, err := visibleConversationOrTrashed(ctx, q, p, targetID, false)
	if err != nil {
		return false, err
	}
	if err := requireWrite(ctx, q, p, c.InboxID); err != nil {
		return false, err
	}
	in, err := q.GetInbox(ctx, store.GetInboxParams{WorkspaceID: p.workspaceID, ID: c.InboxID})
	if err != nil {
		return false, err
	}
	if in.Personal && !ownsMailbox(p, in) {
		return false, errMergeInMailbox
	}
	return true, nil
}

// mergeLocked locks the target and the sources in id order and checks the caller may merge them:
// every refusal of access comes before any conflict.
func mergeLocked(ctx context.Context, q *store.Queries, p principal, targetID uuid.UUID, sources []uuid.UUID) (store.Conversation, []store.Conversation, error) {
	ids := append([]uuid.UUID{targetID}, sources...)
	slices.SortFunc(ids, func(a, b uuid.UUID) int { return a.Compare(b) })
	locked := map[uuid.UUID]store.Conversation{}
	for _, id := range ids {
		c, err := visibleConversationOrTrashed(ctx, q, p, id, true)
		if err != nil {
			return store.Conversation{}, nil, err
		}
		if c.TrashedAt != nil {
			ok, err := seesTrashIn(ctx, q, p, c.InboxID)
			if err != nil {
				return store.Conversation{}, nil, err
			}
			if !ok {
				return store.Conversation{}, nil, errConversationGone
			}
		}
		locked[id] = c
	}
	target := locked[targetID]
	in, err := q.GetInbox(ctx, store.GetInboxParams{WorkspaceID: p.workspaceID, ID: target.InboxID})
	if err != nil {
		return store.Conversation{}, nil, err
	}
	if in.Personal && !ownsMailbox(p, in) {
		return store.Conversation{}, nil, errMergeInMailbox
	}
	from := make([]store.Conversation, len(sources))
	for i, id := range sources {
		from[i] = locked[id]
	}
	for _, c := range append([]store.Conversation{target}, from...) {
		if c.TrashedAt != nil || c.Spam || c.DraftOf != nil {
			return store.Conversation{}, nil, errNotMergeable
		}
	}
	for _, c := range from {
		switch {
		case c.InboxID != target.InboxID:
			return store.Conversation{}, nil, errInboxMismatch
		case c.ContactID != target.ContactID:
			return store.Conversation{}, nil, errContactMismatch
		case !sameString(c.ChannelKind, target.ChannelKind) || !sameID(c.ChannelID, target.ChannelID):
			return store.Conversation{}, nil, errChannelMismatch
		case c.Kind != target.Kind:
			return store.Conversation{}, nil, errNotMergeable
		}
	}
	return target, from, nil
}

// mergeInto moves everything of the sources, in the order given, into the target and leaves
// redirects behind; the caller deletes the sources in the same transaction.
func (s *Server) mergeInto(ctx context.Context, q *store.Queries, events *eventBatch, p principal, targetID uuid.UUID, order []uuid.UUID) error {
	sources := slices.Clone(order)
	slices.SortFunc(sources, func(a, b uuid.UUID) int { return a.Compare(b) })
	target, from, err := mergeLocked(ctx, q, p, targetID, sources)
	if err != nil {
		return err
	}
	ws, tid := p.workspaceID, target.ID
	for _, c := range append([]store.Conversation{target}, from...) {
		if err := s.greetAfterAI(ctx, q, events, c); err != nil {
			return err
		}
	}
	for _, c := range from {
		if err := discardAIDrafts(ctx, q, events, c.ID, target, true); err != nil {
			return err
		}
	}
	if err := q.SettleMergedAiConsent(ctx, store.SettleMergedAiConsentParams{WorkspaceID: ws, TargetID: tid, SourceIds: sources}); err != nil {
		return err
	}
	if err := q.MoveMergedAiRuns(ctx, store.MoveMergedAiRunsParams{WorkspaceID: ws, TargetID: tid, SourceIds: sources}); err != nil {
		return err
	}
	if _, err := q.MoveMergedMessages(ctx, store.MoveMergedMessagesParams{WorkspaceID: ws, TargetID: tid, SourceIds: sources}); err != nil {
		return err
	}
	if err := q.MoveMergedAttachments(ctx, store.MoveMergedAttachmentsParams{WorkspaceID: ws, TargetID: tid, SourceIds: sources}); err != nil {
		return err
	}
	if err := q.MoveMergedMessageEmails(ctx, store.MoveMergedMessageEmailsParams{WorkspaceID: ws, TargetID: tid, SourceIds: sources}); err != nil {
		return err
	}
	if err := q.MoveMergedFeed(ctx, store.MoveMergedFeedParams{WorkspaceID: ws, TargetID: tid, SourceIds: sources}); err != nil {
		return err
	}
	if err := s.dropRepeatedFollowed(ctx, q, ws, tid); err != nil {
		return err
	}
	if err := q.MoveMergedFollowers(ctx, store.MoveMergedFollowersParams{WorkspaceID: ws, TargetID: tid, SourceIds: sources}); err != nil {
		return err
	}
	if err := mergeLabels(ctx, q, ws, tid, order); err != nil {
		return err
	}
	participantsChanged, err := mergeParticipants(ctx, q, ws, tid, sources)
	if err != nil {
		return err
	}
	if err := q.MoveMergedSLAOutcomes(ctx, store.MoveMergedSLAOutcomesParams{WorkspaceID: ws, TargetID: tid, SourceIds: sources}); err != nil {
		return err
	}
	if err := q.DeleteConversationSLA(ctx, store.DeleteConversationSLAParams{WorkspaceID: ws, ConversationID: tid}); err != nil {
		return err
	}
	if err := q.MoveMergedIncidentLinks(ctx, store.MoveMergedIncidentLinksParams{WorkspaceID: ws, TargetID: tid, SourceIds: sources}); err != nil {
		return err
	}
	if target.Kind == string(oas.ConversationKindFeedback) {
		if err := q.MoveMergedIdeaLink(ctx, store.MoveMergedIdeaLinkParams{WorkspaceID: ws, TargetID: tid, SourceIds: sources}); err != nil {
			return err
		}
		if err := q.MoveMergedIssueLinks(ctx, store.MoveMergedIssueLinksParams{WorkspaceID: ws, TargetID: tid, SourceIds: sources, MaxLinks: maxIssuesPerTarget}); err != nil {
			return err
		}
	}
	replies, err := q.MoveMergedReplyTargets(ctx, store.MoveMergedReplyTargetsParams{WorkspaceID: ws, TargetID: tid, SourceIds: sources})
	if err != nil {
		return err
	}
	for _, r := range replies {
		if r.Outcome == outcomePending {
			events.jobOnce(LinkedReplyArgs{WorkspaceID: ws, ReplyID: r.ReplyID, ConversationID: tid}, nil)
		}
	}
	dropped, err := q.DeleteMergedIssueLinks(ctx, store.DeleteMergedIssueLinksParams{WorkspaceID: ws, SourceIds: sources})
	if err != nil {
		return err
	}
	slices.SortFunc(dropped, func(a, b uuid.UUID) int { return a.Compare(b) })
	for _, id := range slices.Compact(dropped) {
		if err := q.DeleteOrphanTrackedIssue(ctx, store.DeleteOrphanTrackedIssueParams{WorkspaceID: ws, ID: id}); err != nil {
			return err
		}
	}
	if err := q.MoveMergedDeliveries(ctx, store.MoveMergedDeliveriesParams{WorkspaceID: ws, TargetID: tid, SourceIds: sources}); err != nil {
		return err
	}
	if err := q.MoveMergedNoticeDeliveries(ctx, store.MoveMergedNoticeDeliveriesParams{WorkspaceID: ws, TargetID: tid, SourceIds: sources}); err != nil {
		return err
	}
	if err := q.MoveMergedMigrationThreads(ctx, store.MoveMergedMigrationThreadsParams{WorkspaceID: ws, TargetID: tid, SourceIds: sources}); err != nil {
		return err
	}
	if err := q.MoveMergedRelated(ctx, store.MoveMergedRelatedParams{WorkspaceID: ws, TargetID: tid, SourceIds: sources}); err != nil {
		return err
	}
	if err := q.MoveMergedDiscussion(ctx, store.MoveMergedDiscussionParams{WorkspaceID: ws, TargetID: tid, SourceIds: sources}); err != nil {
		return err
	}
	if err := q.MoveMergedSlackThreads(ctx, store.MoveMergedSlackThreadsParams{WorkspaceID: ws, TargetID: tid, SourceIds: sources}); err != nil {
		return err
	}
	if err := q.MoveMergedSlackPosts(ctx, store.MoveMergedSlackPostsParams{WorkspaceID: ws, TargetID: tid, SourceIds: sources}); err != nil {
		return err
	}
	if err := q.MoveMergedEvents(ctx, store.MoveMergedEventsParams{WorkspaceID: ws, TargetID: tid, SourceIds: sources}); err != nil {
		return err
	}
	if err := q.MoveMergedWebhookDeliveries(ctx, store.MoveMergedWebhookDeliveriesParams{WorkspaceID: ws, TargetID: tid, SourceIds: sources}); err != nil {
		return err
	}
	now := s.now()
	if err := q.RetargetConversationRedirects(ctx, store.RetargetConversationRedirectsParams{WorkspaceID: ws, ToID: tid, FromIds: sources}); err != nil {
		return err
	}
	lastMessage, lastActivity, page := target.LastMessageAt, target.LastActivityAt, target
	for _, c := range from {
		if err := q.CreateConversationRedirect(ctx, store.CreateConversationRedirectParams{FromID: c.ID, WorkspaceID: ws, ToID: tid, EmailToken: c.EmailToken, FromNumber: c.Number, Now: now}); err != nil {
			return err
		}
		lastMessage = latest(lastMessage, c.LastMessageAt)
		lastActivity = later(lastActivity, &c.LastActivityAt)
		if c.LatestPageAt != nil && (page.LatestPageAt == nil || c.LatestPageAt.After(*page.LatestPageAt)) {
			page = c
		}
	}
	updated, err := q.SetMergedConversationTimes(ctx, store.SetMergedConversationTimesParams{
		WorkspaceID: ws, ID: tid, LastMessageAt: lastMessage, LastActivityAt: lastActivity,
		LatestPageUrl: page.LatestPageUrl, LatestPageTitle: page.LatestPageTitle, LatestPageAt: page.LatestPageAt, Now: now,
	})
	if err != nil {
		return err
	}
	if err := s.writeEvent(ctx, q, events, p, updated, oas.MessageEvent{Type: oas.Merged, SourceCount: new(int32(len(from)))}, now); err != nil {
		return err
	}
	if updated, err = s.mergeState(ctx, q, events, p, updated, from, now); err != nil {
		return err
	}
	if updated.Automatic && slices.ContainsFunc(from, func(c store.Conversation) bool { return !c.Automatic }) {
		if updated, err = q.ClearConversationAutomatic(ctx, store.ClearConversationAutomaticParams{WorkspaceID: ws, ID: tid, Now: now}); err != nil {
			return err
		}
	}
	if updated, err = s.mergeAI(ctx, q, events, p, updated, from); err != nil {
		return err
	}
	for _, c := range from {
		events.add(realtime.ConversationDeleted, new(c.InboxID), new(c.ID), oas.ConversationDeleted{Id: c.ID, InboxId: c.InboxID, ContactId: c.ContactID, MergedIntoId: new(tid)})
	}
	body, err := oneConversation(ctx, q, updated)
	if err != nil {
		return err
	}
	events.conversation(realtime.ConversationUpdated, updated, body)
	if participantsChanged {
		if err := emitParticipants(ctx, q, events, updated); err != nil {
			return err
		}
	}
	return s.audit(ctx, q, p, oas.AuditConversationMerged, oas.AuditTargetConversation, tid, auditDetails{"inbox_id": target.InboxID, "source_count": len(from)})
}

// mergeState gives the target the most active state of the merged conversations, so a source's
// unanswered message does not end up closed, and a source's assignee when it has none.
func (s *Server) mergeState(ctx context.Context, q *store.Queries, events *eventBatch, p principal, c store.Conversation, from []store.Conversation, now time.Time) (store.Conversation, error) {
	rank := map[string]int{
		string(oas.ConversationStatusClosed): 0, string(oas.ConversationStatusSnoozed): 1,
		string(oas.ConversationStatusPending): 2, string(oas.ConversationStatusOpen): 3,
	}
	status, snooze, snoozer := c.Status, c.SnoozeUntil, c.SnoozedByMemberID
	for _, f := range from {
		switch {
		case rank[f.Status] > rank[status]:
			status, snooze, snoozer = f.Status, f.SnoozeUntil, f.SnoozedByMemberID
		case f.Status == status && f.SnoozeUntil != nil && (snooze == nil || f.SnoozeUntil.Before(*snooze)):
			snooze, snoozer = f.SnoozeUntil, f.SnoozedByMemberID
		}
	}
	if status != string(oas.ConversationStatusSnoozed) {
		snooze = nil
	}
	assignee := c.AssigneeID
	if assignee == nil {
		recent := slices.Clone(from)
		slices.SortStableFunc(recent, func(a, b store.Conversation) int { return b.LastActivityAt.Compare(a.LastActivityAt) })
		for _, f := range recent {
			if f.AssigneeID == nil {
				continue
			}
			ok, err := memberHasInbox(ctx, q, c.WorkspaceID, c.InboxID, *f.AssigneeID)
			if err != nil {
				return c, err
			}
			if ok {
				assignee = f.AssigneeID
				break
			}
		}
	}
	if status == c.Status && sameTime(snooze, c.SnoozeUntil) && sameID(assignee, c.AssigneeID) {
		return c, nil
	}
	updated, err := q.UpdateConversation(ctx, store.UpdateConversationParams{
		WorkspaceID: c.WorkspaceID, ID: c.ID, Subject: c.Subject, Status: status, SnoozeUntil: snooze, Priority: c.Priority,
		AssigneeID: assignee, Spam: c.Spam, FeedbackProgress: c.FeedbackProgress, SnoozedBy: snoozer, Now: now,
	})
	if err != nil {
		return c, err
	}
	if (status != c.Status || !sameTime(snooze, c.SnoozeUntil)) && c.SnoozeRuleID != nil {
		if err := q.SetConversationSnoozeRule(ctx, store.SetConversationSnoozeRuleParams{WorkspaceID: c.WorkspaceID, ID: c.ID, RuleID: nil}); err != nil {
			return c, err
		}
		updated.SnoozeRuleID = nil
	}
	if status != c.Status {
		st, prev := oas.ConversationStatus(status), oas.ConversationStatus(c.Status)
		if err := s.systemEvent(ctx, q, events, updated, oas.MessageEvent{Type: oas.StatusChanged, Status: &st, PreviousStatus: &prev}, now.Add(time.Microsecond)); err != nil {
			return c, err
		}
	}
	if !sameID(assignee, c.AssigneeID) {
		if err := s.writeEvent(ctx, q, events, p, updated, oas.MessageEvent{Type: oas.Assigned, AssigneeId: assignee}, now.Add(2*time.Microsecond)); err != nil {
			return c, err
		}
	}
	return updated, nil
}

// mergeLabels gives the target the sources' labels after its own, in the sources' order, up to
// maxLabels.
func mergeLabels(ctx context.Context, q *store.Queries, ws, target uuid.UUID, order []uuid.UUID) error {
	rows, err := q.ListConversationLabels(ctx, store.ListConversationLabelsParams{WorkspaceID: ws, ConversationIds: append([]uuid.UUID{target}, order...)})
	if err != nil {
		return err
	}
	have := map[uuid.UUID]bool{}
	bySource := map[uuid.UUID][]uuid.UUID{}
	for _, r := range rows {
		if r.ConversationID == target {
			have[r.LabelID] = true
		} else {
			bySource[r.ConversationID] = append(bySource[r.ConversationID], r.LabelID)
		}
	}
	for _, id := range order {
		for _, l := range bySource[id] {
			if len(have) >= maxLabels {
				return nil
			}
			if have[l] {
				continue
			}
			have[l] = true
			if err := q.AddConversationLabel(ctx, store.AddConversationLabelParams{WorkspaceID: ws, ConversationID: target, LabelID: l}); err != nil {
				return err
			}
		}
	}
	return nil
}

// mergeParticipants unites the sources' participants with the target's and reports whether the
// target's list changed.
func mergeParticipants(ctx context.Context, q *store.Queries, ws, target uuid.UUID, sources []uuid.UUID) (bool, error) {
	list := func() ([]store.ListConversationParticipantsRow, error) {
		return q.ListConversationParticipants(ctx, store.ListConversationParticipantsParams{WorkspaceID: ws, ConversationID: target})
	}
	before, err := list()
	if err != nil {
		return false, err
	}
	if err := q.UpdateMergedParticipants(ctx, store.UpdateMergedParticipantsParams{WorkspaceID: ws, TargetID: target, SourceIds: sources}); err != nil {
		return false, err
	}
	if room := maxParticipants - len(before); room > 0 {
		if err := q.AddMergedParticipants(ctx, store.AddMergedParticipantsParams{WorkspaceID: ws, TargetID: target, SourceIds: sources, Lim: int32(room)}); err != nil {
			return false, err
		}
	}
	after, err := list()
	if err != nil {
		return false, err
	}
	return !slices.EqualFunc(before, after, func(a, b store.ListConversationParticipantsRow) bool {
		return a.Email == b.Email && a.Role == b.Role && a.Status == b.Status
	}), nil
}

func latest(a, b *time.Time) *time.Time {
	if a == nil || (b != nil && b.After(*a)) {
		return b
	}
	return a
}

// mergedInto is the conversation a missing one was merged into.
func mergedInto(ctx context.Context, q *store.Queries, ws, id uuid.UUID) (uuid.UUID, bool, error) {
	to, err := q.GetConversationRedirect(ctx, store.GetConversationRedirectParams{WorkspaceID: ws, FromID: id})
	if store.IsNotFound(err) {
		return uuid.Nil(), false, nil
	}
	return to, err == nil, err
}

// mergedProblem answers a conversation that is gone: with the one it was merged into when the
// caller reads that one.
func (s *Server) mergedProblem(ctx context.Context, p principal, id uuid.UUID) error {
	to, ok, err := mergedInto(ctx, s.st.Queries, p.workspaceID, id)
	if err != nil {
		return err
	}
	if !ok {
		return errConversationGone
	}
	_, err = readableConversation(ctx, s.st.Queries, p, to)
	var ae *apiError
	switch {
	case errors.As(err, &ae):
		return errConversationGone
	case err != nil:
		return err
	}
	return errMergedInto(to)
}

// clientConversationFollowing is clientConversationOrTrashed for an id that may have been merged
// into another conversation: that one, by one redirect.
func clientConversationFollowing(ctx context.Context, q *store.Queries, cp contactPrincipal, id uuid.UUID, lock bool) (store.Conversation, error) {
	c, err := clientConversationOrTrashed(ctx, q, cp, id, lock)
	if err != errConversationGone {
		return c, err
	}
	to, ok, rerr := mergedInto(ctx, q, cp.workspaceID, id)
	if rerr != nil {
		return c, rerr
	}
	if !ok {
		return c, err
	}
	return clientConversationOrTrashed(ctx, q, cp, to, lock)
}
