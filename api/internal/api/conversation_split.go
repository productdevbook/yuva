package api

import (
	"cmp"
	"context"
	"net/http"
	"slices"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/realtime"
	"github.com/productdevbook/yuva/api/internal/store"
)

var (
	errSplitNotFromContact = problem(http.StatusUnprocessableEntity, "split_not_from_contact", "choose a message the customer wrote")
	errSplitNothingLeft    = problem(http.StatusConflict, "split_nothing_left", "the conversation would be left empty; choose a later message")
	errNotSplittable       = problem(http.StatusConflict, "not_splittable", "feedback, spam, trashed and unsent conversations cannot be split")
	errSplitInMailbox      = problem(http.StatusForbidden, "forbidden", "only the mailbox's owner splits its conversations")
)

func (s *Server) SplitConversation(ctx context.Context, req oas.SplitConversationRequestObject) (oas.SplitConversationResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireScope(p, oas.ConversationsWrite); err != nil {
		return nil, err
	}
	subject := ""
	if req.Body.Subject != nil {
		var err error
		if subject, err = trimmed(*req.Body.Subject, 0, 500, "subject"); err != nil {
			return nil, err
		}
	}
	var out oas.Conversation
	err := s.inTx(ctx, p.workspaceID, func(q *store.Queries, events *eventBatch) error {
		var err error
		out, err = s.splitConversation(ctx, q, events, p, req.ConversationId, req.Body.MessageId, req.Body.IncludeLater != nil && *req.Body.IncludeLater, subject)
		return err
	})
	if err != nil {
		return nil, err
	}
	if err := s.fillSLA(ctx, s.st.Queries, p.workspaceID, &out); err != nil {
		return nil, err
	}
	return oas.SplitConversation201JSONResponse(out), nil
}

// lockSplittable locks the conversation and checks the caller may split it: every refusal of
// access comes before any conflict. keepTeam tells whether its team may take the new one.
func lockSplittable(ctx context.Context, q *store.Queries, p principal, id uuid.UUID) (c store.Conversation, keepTeam bool, err error) {
	if before, err := q.GetConversation(ctx, store.GetConversationParams{WorkspaceID: p.workspaceID, ID: id}); err == nil {
		if before.TeamID != nil {
			if err := shareLockTeam(ctx, q, p.workspaceID, *before.TeamID); err != nil && err != errTeamAccess {
				return c, false, err
			}
		}
		if before.HelpArticleID != nil {
			if err := holdHelpArticles(ctx, q, p.workspaceID, []uuid.UUID{*before.HelpArticleID}); err != nil {
				return c, false, err
			}
		}
	}
	if c, err = visibleConversationOrTrashed(ctx, q, p, id, true); err != nil {
		return c, false, err
	}
	if c.TrashedAt != nil {
		ok, err := seesTrashIn(ctx, q, p, c.InboxID)
		if err != nil {
			return c, false, err
		}
		if !ok {
			return c, false, errConversationGone
		}
	}
	in, err := q.GetInbox(ctx, store.GetInboxParams{WorkspaceID: p.workspaceID, ID: c.InboxID})
	if err != nil {
		return c, false, err
	}
	if in.Personal && !ownsMailbox(p, in) {
		return c, false, errSplitInMailbox
	}
	if c.Kind == string(oas.ConversationKindFeedback) || c.Spam || c.TrashedAt != nil || c.DraftOf != nil {
		return c, false, errNotSplittable
	}
	if c.TeamID != nil {
		if keepTeam, err = q.TeamHasInbox(ctx, store.TeamHasInboxParams{WorkspaceID: p.workspaceID, TeamID: *c.TeamID, InboxID: c.InboxID}); err != nil {
			return c, false, err
		}
	}
	return c, keepTeam, nil
}

// splitSelection is what moves with the chosen message, and when the last public message of it was
// written.
func splitSelection(ctx context.Context, q *store.Queries, c store.Conversation, messageID uuid.UUID, includeLater bool) ([]uuid.UUID, time.Time, error) {
	var last time.Time
	m, err := q.GetMessage(ctx, store.GetMessageParams{WorkspaceID: c.WorkspaceID, ID: messageID})
	if store.IsNotFound(err) || (err == nil && m.ConversationID != c.ID) {
		return nil, last, errValidation("message_id must be a message of this conversation")
	}
	if err != nil {
		return nil, last, err
	}
	if m.Kind != string(oas.MessageKindMessage) || m.AuthorType != string(oas.AuthorTypeContact) || m.Draft || m.RedactedAt != nil {
		return nil, last, errSplitNotFromContact
	}
	rows, err := q.ListSplitMessages(ctx, store.ListSplitMessagesParams{WorkspaceID: c.WorkspaceID, ConversationID: c.ID})
	if err != nil {
		return nil, last, err
	}
	var ids []uuid.UUID
	left, reached := false, false
	for _, r := range rows {
		public := r.Kind == string(oas.MessageKindMessage)
		reached = reached || r.ID == messageID
		if r.ID == messageID || (reached && includeLater) {
			ids = append(ids, r.ID)
			if public {
				last = r.CreatedAt
			}
			continue
		}
		left = left || (public && r.AuthorType != string(oas.AuthorTypeSystem))
	}
	if !left {
		return nil, last, errSplitNothingLeft
	}
	return ids, last, nil
}

func (s *Server) splitConversation(ctx context.Context, q *store.Queries, events *eventBatch, p principal, id, messageID uuid.UUID, includeLater bool, subject string) (oas.Conversation, error) {
	var out oas.Conversation
	if err := shareLockConversationContact(ctx, q, p.workspaceID, id); err != nil {
		return out, err
	}
	src, keepTeam, err := lockSplittable(ctx, q, p, id)
	if err != nil {
		return out, err
	}
	moved, last, err := splitSelection(ctx, q, src, messageID, includeLater)
	if err != nil {
		return out, err
	}
	ws, now := p.workspaceID, s.now()
	if subject == "" {
		mail, err := q.GetSplitSubject(ctx, store.GetSplitSubjectParams{WorkspaceID: ws, MessageID: messageID})
		if err != nil && !store.IsNotFound(err) {
			return out, err
		}
		subject = cmp.Or(truncateRunes(mail, 500), src.Subject)
	}
	assignee := src.AssigneeID
	if assignee != nil {
		ok, err := memberHasInbox(ctx, q, ws, src.InboxID, *assignee)
		if err != nil {
			return out, err
		}
		if !ok {
			assignee = nil
		}
	}
	team := src.TeamID
	if !keepTeam {
		team = nil
	}
	c, err := q.CreateConversation(ctx, store.CreateConversationParams{
		ID: newID(), WorkspaceID: ws, InboxID: src.InboxID, ContactID: src.ContactID, ChannelID: src.ChannelID, Subject: subject, Priority: src.Priority,
		AssigneeID: assignee, EmailAddress: src.EmailAddress, PageUrl: src.PageUrl, PageTitle: src.PageTitle, HelpArticleID: src.HelpArticleID, Automatic: src.Automatic, Now: now,
	})
	if err != nil {
		return out, err
	}
	if c, err = q.FillSplitConversation(ctx, store.FillSplitConversationParams{WorkspaceID: ws, ID: c.ID, SourceID: src.ID, TeamID: team, LastMessageAt: last, Now: now}); err != nil {
		return out, err
	}
	if err := mergeLabels(ctx, q, ws, c.ID, []uuid.UUID{src.ID}); err != nil {
		return out, err
	}
	if err := q.AddMergedParticipants(ctx, store.AddMergedParticipantsParams{WorkspaceID: ws, TargetID: c.ID, SourceIds: []uuid.UUID{src.ID}, Lim: maxParticipants}); err != nil {
		return out, err
	}
	if err := s.forgetAITexts(ctx, q, events, p, src); err != nil {
		return out, err
	}
	if err := s.greetAfterAI(ctx, q, events, src); err != nil {
		return out, err
	}
	if err := moveSplitMessages(ctx, q, ws, src.ID, c.ID, moved, now); err != nil {
		return out, err
	}
	if err := q.MoveSplitAiRuns(ctx, store.MoveSplitAiRunsParams{WorkspaceID: ws, SourceID: src.ID, TargetID: c.ID, MessageIds: moved}); err != nil {
		return out, err
	}
	if err := q.MoveSplitLatestPage(ctx, store.MoveSplitLatestPageParams{WorkspaceID: ws, SourceID: src.ID, TargetID: c.ID}); err != nil {
		return out, err
	}
	updated, err := q.MarkConversationSplit(ctx, store.MarkConversationSplitParams{WorkspaceID: ws, ID: src.ID, Now: now})
	if err != nil {
		return out, err
	}
	if updated, _, err = s.leaveHandling(ctx, q, events, p, updated, aiLeaving{greeted: true}); err != nil {
		return out, err
	}
	if c, err = q.GetConversation(ctx, store.GetConversationParams{WorkspaceID: ws, ID: c.ID}); err != nil {
		return out, err
	}
	if err := s.writeEvent(ctx, q, events, p, updated, oas.MessageEvent{Type: oas.SplitTo, ConversationId: &c.ID}, now); err != nil {
		return out, err
	}
	body, err := oneConversation(ctx, q, updated)
	if err != nil {
		return out, err
	}
	events.conversation(realtime.ConversationUpdated, updated, body)
	if out, err = oneConversation(ctx, q, c); err != nil {
		return out, err
	}
	events.conversation(realtime.ConversationCreated, c, out)
	if err := s.writeEvent(ctx, q, events, p, c, oas.MessageEvent{Type: oas.SplitFrom, ConversationId: &src.ID}, now); err != nil {
		return out, err
	}
	if aiHandles(src) || src.AiHeld {
		// The moved message may be the one that waits, and nobody was told of it either.
		if c, err = q.SetConversationAiState(ctx, store.SetConversationAiStateParams{WorkspaceID: ws, ID: c.ID, State: new(string(oas.AiHandling)), Since: &now}); err != nil {
			return out, err
		}
		if c, _, err = s.leaveHandling(ctx, q, events, p, c, aiLeaving{greeted: true}); err != nil {
			return out, err
		}
		if out, err = oneConversation(ctx, q, c); err != nil {
			return out, err
		}
	}
	if err := s.splitSLA(ctx, q, events, updated, c.ID); err != nil {
		return out, err
	}
	if err := s.scheduleMovedReplies(ctx, q, events, c, now); err != nil {
		return out, err
	}
	if err := s.addUsage(ctx, q, ws, 1, 0, 0); err != nil {
		return out, err
	}
	return out, s.audit(ctx, q, p, oas.AuditConversationSplit, oas.AuditTargetConversation, c.ID, auditDetails{"source_id": src.ID, "inbox_id": src.InboxID, "message_count": len(moved)})
}

// moveSplitMessages re-files the messages and every record of them, and gives each reader of the
// source the place they had reached in both conversations.
func moveSplitMessages(ctx context.Context, q *store.Queries, ws, from, to uuid.UUID, ids []uuid.UUID, now time.Time) error {
	texts := make([]string, len(ids))
	for i, id := range ids {
		texts[i] = id.String()
	}
	if err := q.NameSplitSlackPosts(ctx, store.NameSplitSlackPostsParams{WorkspaceID: ws, SourceID: from, MessageIds: ids}); err != nil {
		return err
	}
	if _, err := q.MoveSplitMessages(ctx, store.MoveSplitMessagesParams{WorkspaceID: ws, SourceID: from, TargetID: to, MessageIds: ids}); err != nil {
		return err
	}
	if err := q.MoveSplitAttachments(ctx, store.MoveSplitAttachmentsParams{WorkspaceID: ws, SourceID: from, TargetID: to, MessageIds: ids}); err != nil {
		return err
	}
	if err := q.MoveSplitMessageEmails(ctx, store.MoveSplitMessageEmailsParams{WorkspaceID: ws, SourceID: from, TargetID: to, MessageIds: ids}); err != nil {
		return err
	}
	if err := q.MoveSplitFeed(ctx, store.MoveSplitFeedParams{WorkspaceID: ws, SourceID: from, TargetID: to, MessageIds: ids}); err != nil {
		return err
	}
	if err := q.MoveSplitEvents(ctx, store.MoveSplitEventsParams{WorkspaceID: ws, SourceID: from, TargetID: to, MessageIds: texts}); err != nil {
		return err
	}
	if err := q.MoveSplitWebhookDeliveries(ctx, store.MoveSplitWebhookDeliveriesParams{WorkspaceID: ws, SourceID: from, TargetID: to, MessageIds: texts}); err != nil {
		return err
	}
	if err := q.CopySplitReads(ctx, store.CopySplitReadsParams{WorkspaceID: ws, SourceID: from, TargetID: to, Now: now}); err != nil {
		return err
	}
	if err := q.RewindSplitReads(ctx, store.RewindSplitReadsParams{WorkspaceID: ws, SourceID: from, MessageIds: ids}); err != nil {
		return err
	}
	if err := q.DropSplitReads(ctx, store.DropSplitReadsParams{WorkspaceID: ws, SourceID: from, MessageIds: ids}); err != nil {
		return err
	}
	if err := q.CopySplitContactRead(ctx, store.CopySplitContactReadParams{WorkspaceID: ws, SourceID: from, TargetID: to, Now: now}); err != nil {
		return err
	}
	if err := q.RewindSplitContactRead(ctx, store.RewindSplitContactReadParams{WorkspaceID: ws, SourceID: from, MessageIds: ids}); err != nil {
		return err
	}
	if err := q.DropSplitContactRead(ctx, store.DropSplitContactReadParams{WorkspaceID: ws, SourceID: from, MessageIds: ids}); err != nil {
		return err
	}
	return q.SetSplitContactReadAt(ctx, store.SetSplitContactReadAtParams{WorkspaceID: ws, SourceID: from})
}

// scheduleMovedReplies queues the e-mail and push checks again for replies the contact has not
// read: the ones queued for the source no longer find them there.
func (s *Server) scheduleMovedReplies(ctx context.Context, q *store.Queries, events *eventBatch, c store.Conversation, now time.Time) error {
	if c.ChannelID == nil {
		return nil
	}
	pending, err := q.ListPendingReplies(ctx, store.ListPendingRepliesParams{WorkspaceID: c.WorkspaceID, ConversationID: c.ID})
	if err != nil || len(pending) == 0 {
		return err
	}
	ch, err := q.GetChannel(ctx, store.GetChannelParams{WorkspaceID: c.WorkspaceID, ID: *c.ChannelID})
	if err != nil {
		return err
	}
	if emailsReplies(c, ch.Kind) {
		s.scheduleContinuity(events, c.WorkspaceID, c.ID, now)
	}
	return s.scheduleAppPush(ctx, q, events, c)
}

// slaWaitingSince is when the contact's oldest unanswered message was written.
func slaWaitingSince(hist []store.ListSLAMessagesRow) *time.Time {
	var since *time.Time
	for _, m := range hist {
		switch {
		case m.Direction == nil || *m.Direction != string(oas.In):
			since = nil
		case since == nil:
			since = &m.CreatedAt
		}
	}
	return since
}

// splitSLA moves the running reply target of a split conversation to the oldest unanswered message
// that stayed, or ends it without an outcome when none did. Met and breached targets of answered
// messages, the resolution target and pauses stay as they are; so does a target that already
// started later than that message.
func (s *Server) splitSLA(ctx context.Context, q *store.Queries, ev *eventBatch, c store.Conversation, newID uuid.UUID) error {
	in, err := q.ShareInbox(ctx, store.ShareInboxParams{WorkspaceID: c.WorkspaceID, ID: c.InboxID})
	if err != nil {
		return err
	}
	row, err := q.LockConversationSLA(ctx, store.LockConversationSLAParams{WorkspaceID: c.WorkspaceID, ConversationID: c.ID})
	if store.IsNotFound(err) || (err == nil && (!row.AwaitingReply || row.PolicyID == nil)) {
		return nil
	}
	if err != nil {
		return err
	}
	stayed, err := q.ListSLAMessages(ctx, store.ListSLAMessagesParams{WorkspaceID: c.WorkspaceID, ConversationID: c.ID})
	if err != nil {
		return err
	}
	moved, err := q.ListSLAMessages(ctx, store.ListSLAMessagesParams{WorkspaceID: c.WorkspaceID, ConversationID: newID})
	if err != nil {
		return err
	}
	all := slices.Concat(stayed, moved)
	slices.SortStableFunc(all, func(a, b store.ListSLAMessagesRow) int { return a.CreatedAt.Compare(b.CreatedAt) })
	since := slaWaitingSince(stayed)
	if sameTime(slaWaitingSince(all), since) {
		return nil
	}
	before := row
	run := &slaRun{row: &row, clock: inboxClock(in), now: s.now()}
	t := run.current()
	switch {
	case since == nil:
		*t.started, *t.targetS, *t.due, *t.remain, *t.met, *t.breached, *t.warned = nil, nil, nil, nil, nil, nil, nil
		row.AwaitingReply = false
	case *t.started == nil || !since.After(**t.started):
		return nil
	default:
		changes, err := q.ListStatusChanges(ctx, store.ListStatusChangesParams{WorkspaceID: c.WorkspaceID, ConversationID: c.ID})
		if err != nil {
			return err
		}
		run.postpone(t, *since, changes)
	}
	if row.DroppedAt != nil {
		return q.SaveConversationSLA(ctx, saveSLAParams(row, run.now))
	}
	run.settle(c.Status)
	if err := q.SaveConversationSLA(ctx, saveSLAParams(row, run.now)); err != nil {
		return err
	}
	if err := q.SetConversationSLADue(ctx, store.SetConversationSLADueParams{WorkspaceID: c.WorkspaceID, ID: c.ID, DueAt: slaDue(&row)}); err != nil {
		return err
	}
	queueSLAChecks(ev, before, row, true, run.now)
	return s.showSLA(ctx, q, ev, c, slaBody(row, run.now))
}
