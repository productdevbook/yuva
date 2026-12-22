package api

import (
	"context"
	"errors"
	"strings"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/riverqueue/river"

	"github.com/productdevbook/yuva/api/internal/mail"
	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

type ReplyFailedArgs struct {
	WorkspaceID uuid.UUID `json:"workspace_id"`
	MessageID   uuid.UUID `json:"message_id"`
	At          time.Time `json:"at"`
}

func (ReplyFailedArgs) Kind() string { return "reply_failed_notify" }

type replyFailedWorker struct {
	river.WorkerDefaults[ReplyFailedArgs]
	s *Server
}

func (w *replyFailedWorker) Work(ctx context.Context, job *river.Job[ReplyFailedArgs]) error {
	return w.s.NotifyReplyFailed(ctx, job.Args)
}

// automaticMail tells mail nobody wrote as a reply: it is neither sent again nor reported to members.
func automaticMail(authorType string, rule []byte) bool {
	return authorType == string(oas.AuthorTypeSystem) || len(rule) > 0
}

// replyFailedRecipients are the message's author, else the assignee, else the team's members, else
// everyone with access; whoever cannot see the inbox is passed over. The second result tells whether
// it is theirs as an author or assignee.
func replyFailedRecipients(ctx context.Context, q *store.Queries, c store.Conversation, author *uuid.UUID, candidates []store.ListNotificationCandidatesRow) ([]store.ListNotificationCandidatesRow, bool, error) {
	among := func(ids ...uuid.UUID) (out []store.ListNotificationCandidatesRow) {
		for _, r := range candidates {
			if containsID(ids, r.ID) {
				out = append(out, r)
			}
		}
		return out
	}
	for _, id := range []*uuid.UUID{author, c.AssigneeID} {
		if id == nil {
			continue
		}
		if who := among(*id); len(who) > 0 {
			return who, true, nil
		}
	}
	if c.TeamID != nil {
		c.AssigneeID = nil
		team, _, err := slaRecipients(ctx, q, c)
		if err != nil {
			return nil, false, err
		}
		if who := among(team...); len(who) > 0 {
			return who, false, nil
		}
	}
	return candidates, false, nil
}

const replyFailedTries = 3

var errMessageMoved = errors.New("the message moved to another conversation meanwhile")

// NotifyReplyFailed tells the members a failed reply concerns: a feed item, a push the first time
// the message fails, and the e-mail fallback. It starts over when a merge moved the message meanwhile.
func (s *Server) NotifyReplyFailed(ctx context.Context, a ReplyFailedArgs) error {
	var err error
	for range replyFailedTries {
		if err = s.notifyReplyFailed(ctx, a); !errors.Is(err, errMessageMoved) {
			return err
		}
	}
	return err
}

func (s *Server) notifyReplyFailed(ctx context.Context, a ReplyFailedArgs) error {
	ws := a.WorkspaceID
	if live, err := s.workspaceLive(ctx, ws); err != nil || !live {
		return err
	}
	m, err := s.st.GetMessage(ctx, store.GetMessageParams{WorkspaceID: ws, ID: a.MessageID})
	if store.IsNotFound(err) {
		return nil
	}
	if err != nil {
		return err
	}
	c, err := s.st.GetConversation(ctx, store.GetConversationParams{WorkspaceID: ws, ID: m.ConversationID})
	if store.IsNotFound(err) {
		return errMessageMoved
	}
	if err == nil && (c.Spam || c.TrashedAt != nil) {
		return nil
	}
	if err != nil {
		return err
	}
	in, err := s.st.GetInbox(ctx, store.GetInboxParams{WorkspaceID: ws, ID: c.InboxID})
	if err != nil {
		return err
	}
	candidates, err := s.st.ListNotificationCandidates(ctx, store.ListNotificationCandidatesParams{WorkspaceID: ws, InboxID: in.ID})
	if err != nil {
		return err
	}
	author := m.AuthorMemberID
	if author == nil {
		author = m.SentByMemberID
	}
	who, mine, err := replyFailedRecipients(ctx, s.st.Queries, c, author, candidates)
	if err != nil || len(who) == 0 {
		return err
	}
	overrides, err := s.st.ListInboxNotificationsOfInbox(ctx, store.ListInboxNotificationsOfInboxParams{WorkspaceID: ws, InboxID: in.ID})
	if err != nil {
		return err
	}
	perMember := make(map[uuid.UUID]oas.NotificationEventsUpdate, len(overrides))
	for _, o := range overrides {
		perMember[o.MemberID] = parseNotificationUpdate(o.Events)
	}
	now := s.now()
	viewing, err := s.st.ListViewingMembers(ctx, store.ListViewingMembersParams{WorkspaceID: ws, ConversationID: &c.ID, FreshAfter: now.Add(-presenceFresh)})
	if err != nil {
		return err
	}
	contact, err := s.contactDisplayName(ctx, ws, c.ContactID)
	if err != nil {
		return err
	}
	actor := m.BotName
	if author != nil {
		if actor, err = s.memberDisplayName(ctx, ws, author); err != nil {
			return err
		}
	}
	reason := ""
	if m.DeliveryError != nil {
		reason = excerpt(*m.DeliveryError, pushPreviewRunes)
	}
	members, ids := make([]uuid.UUID, len(who)), make([]uuid.UUID, len(who))
	pushes, mails := map[uuid.UUID][]river.InsertManyParams{}, map[uuid.UUID]river.InsertManyParams{}
	for i, r := range who {
		members[i], ids[i] = r.ID, newID()
		if containsID(viewing, r.ID) || (r.Availability == "away" && !mine) {
			continue
		}
		events := applyNotificationEvents(roleNotificationDefaults(r.Role), parseNotificationUpdate(r.NotificationEvents))
		ch := notificationChannelsFor(applyNotificationEvents(events, perMember[r.ID]), oas.ReplyFailed)
		if ch.Push && s.push != nil {
			if pushes[r.ID], err = s.replyFailedPushes(ctx, r, m, c, in, contact, reason, sameID(author, &r.ID), now); err != nil {
				return err
			}
		}
		if ch.Email {
			at := now.Add(time.Duration(emailDelayMinutes(r.NotificationEmailDelay)) * time.Minute)
			mails[r.ID] = river.InsertManyParams{
				Args:       NotificationEmailArgs{WorkspaceID: ws, MemberID: r.ID, ConversationID: c.ID},
				InsertOpts: notificationEmailOpts(at),
			}
		}
	}
	return s.st.InTxRaw(ctx, func(tx pgx.Tx, q *store.Queries) error {
		// Before the message, as a merge does: the feed item's foreign key locks the conversation after it.
		if err := q.KeepConversation(ctx, store.KeepConversationParams{WorkspaceID: ws, ID: c.ID}); err != nil {
			return err
		}
		lm, err := q.LockMessage(ctx, store.LockMessageParams{WorkspaceID: ws, ID: m.ID})
		if store.IsNotFound(err) {
			return nil
		}
		if err != nil {
			return err
		}
		if lm.ConversationID != c.ID {
			return errMessageMoved
		}
		if lm.DeliveryState == nil || *lm.DeliveryState != deliveryFailed || lm.RedactedAt != nil {
			return nil
		}
		rows, err := q.InsertReplyFailedFeed(ctx, store.InsertReplyFailedFeedParams{
			WorkspaceID: ws, ConversationID: c.ID, MessageID: m.ID, AuthorID: author, Actor: actor, Now: a.At, Ids: ids, MemberIds: members,
		})
		if err != nil || len(rows) == 0 {
			return err
		}
		if !lm.FailureNotified {
			if err := q.MarkFailureNotified(ctx, store.MarkFailureNotifiedParams{WorkspaceID: ws, ID: m.ID}); err != nil {
				return err
			}
		}
		var jobs []river.InsertManyParams
		told := make([]uuid.UUID, len(rows))
		for i, r := range rows {
			told[i] = r.MemberID
			if !lm.FailureNotified {
				jobs = append(jobs, pushes[r.MemberID]...)
			}
			if j, ok := mails[r.MemberID]; ok {
				jobs = append(jobs, j)
			}
		}
		s.feedChangedAfter(ctx, q, ws, told)
		if len(jobs) == 0 {
			return nil
		}
		_, err = s.jobs.InsertManyTx(ctx, tx, jobs)
		return err
	})
}

func (s *Server) replyFailedPushes(ctx context.Context, r store.ListNotificationCandidatesRow, m store.GetMessageRow, c store.Conversation, in store.Inbox, contact, reason string, own bool, now time.Time) ([]river.InsertManyParams, error) {
	ws := m.WorkspaceID
	subs, err := s.pushSubscriptionsFor(ctx, r.PersonID, ws, now)
	if err != nil || len(subs) == 0 {
		return nil, err
	}
	msg, err := mail.Render("push_reply_failed", r.Locale, map[string]any{"Inbox": in.Name, "Contact": contact, "Own": own, "Reason": reason})
	if err != nil {
		return nil, err
	}
	payload := oas.PushNotification{
		Event: oas.ReplyFailed, Title: msg.Subject, Body: strings.TrimSpace(msg.Text),
		Url: conversationPath(ws, c.ID) + "&message_id=" + m.ID.String(),
		Tag: "reply-failed-" + m.ID.String(), ConversationId: &c.ID, WorkspaceId: &ws, InboxId: &in.ID,
	}
	jobs := make([]river.InsertManyParams, len(subs))
	for i, id := range subs {
		args := s.pushArgs(&ws, id, payload, in, c)
		args.MessageID, args.Topic = &m.ID, strings.ReplaceAll(m.ID.String(), "-", "")
		jobs[i] = river.InsertManyParams{Args: args, InsertOpts: pushOpts()}
	}
	return jobs, nil
}
