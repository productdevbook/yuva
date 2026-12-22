package api

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"regexp"
	"slices"
	"strings"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/riverqueue/river"
	"github.com/riverqueue/river/rivertype"

	"github.com/productdevbook/yuva/api/internal/mail"
	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/realtime"
	"github.com/productdevbook/yuva/api/internal/store"
)

const (
	defaultNotificationEmailDelay = 15
	minNotificationEmailDelay     = 5
	maxNotificationEmailDelay     = 1440
	notificationEmailPeriod       = time.Hour
	notificationEmailMessages     = 5
	pushPreviewRunes              = 140
	emailPreviewRunes             = 300
	liveNotificationTTL           = 4 * time.Hour
	asyncNotificationTTL          = 24 * time.Hour
	// Automatic assignment is queued only after a trigger's last rule; it gets to pick a member first.
	ruleTeamNotifyDelay = 10 * time.Second
)

type notificationEvent = oas.PushNotificationEvent

func roleNotificationDefaults(role string) oas.NotificationEvents {
	manager := role == roleOwner || role == roleAdmin
	return oas.NotificationEvents{
		NewLiveConversation:             oas.NotificationChannels{Push: true},
		NewAsyncConversation:            oas.NotificationChannels{Push: manager},
		MessageInMyConversation:         oas.NotificationChannels{Push: true, Email: true},
		MessageInUnassignedConversation: oas.NotificationChannels{Push: manager},
		AssignedToMe:                    oas.NotificationChannels{Push: true, Email: true},
		Mentioned:                       oas.NotificationChannels{Push: true, Email: true},
		SlaWarning:                      oas.NotificationChannels{Push: true},
		SlaBreached:                     oas.NotificationChannels{Push: true, Email: true},
		ForwardAnswer:                   oas.NotificationChannels{Push: true, Email: true},
		ScheduledSendFailed:             oas.NotificationChannels{Push: true, Email: true},
		MailForwarded:                   oas.NotificationChannels{Push: true, Email: true},
		SnoozeReturned:                  oas.NotificationChannels{Push: true},
		FollowedActivity:                oas.NotificationChannels{Push: true},
		ReplyFailed:                     oas.NotificationChannels{Push: true, Email: true},
		AssignedToMyTeam:                oas.NotificationChannels{Push: true},
		RatedBad:                        oas.NotificationChannels{Push: true, Email: true},
	}
}

func applyNotificationEvents(base oas.NotificationEvents, u oas.NotificationEventsUpdate) oas.NotificationEvents {
	set := func(dst *oas.NotificationChannels, v *oas.NotificationChannels) {
		if v != nil {
			*dst = *v
		}
	}
	set(&base.NewLiveConversation, u.NewLiveConversation)
	set(&base.NewAsyncConversation, u.NewAsyncConversation)
	set(&base.MessageInMyConversation, u.MessageInMyConversation)
	set(&base.MessageInUnassignedConversation, u.MessageInUnassignedConversation)
	set(&base.AssignedToMe, u.AssignedToMe)
	set(&base.Mentioned, u.Mentioned)
	set(&base.SlaWarning, u.SlaWarning)
	set(&base.SlaBreached, u.SlaBreached)
	set(&base.ForwardAnswer, u.ForwardAnswer)
	set(&base.ScheduledSendFailed, u.ScheduledSendFailed)
	set(&base.MailForwarded, u.MailForwarded)
	set(&base.SnoozeReturned, u.SnoozeReturned)
	set(&base.FollowedActivity, u.FollowedActivity)
	set(&base.ReplyFailed, u.ReplyFailed)
	set(&base.AssignedToMyTeam, u.AssignedToMyTeam)
	set(&base.RatedBad, u.RatedBad)
	return base
}

func mergeNotificationUpdates(base, u oas.NotificationEventsUpdate) oas.NotificationEventsUpdate {
	pick := func(a, b *oas.NotificationChannels) *oas.NotificationChannels {
		if b != nil {
			return b
		}
		return a
	}
	return oas.NotificationEventsUpdate{
		NewLiveConversation:             pick(base.NewLiveConversation, u.NewLiveConversation),
		NewAsyncConversation:            pick(base.NewAsyncConversation, u.NewAsyncConversation),
		MessageInMyConversation:         pick(base.MessageInMyConversation, u.MessageInMyConversation),
		MessageInUnassignedConversation: pick(base.MessageInUnassignedConversation, u.MessageInUnassignedConversation),
		AssignedToMe:                    pick(base.AssignedToMe, u.AssignedToMe),
		Mentioned:                       pick(base.Mentioned, u.Mentioned),
		SlaWarning:                      pick(base.SlaWarning, u.SlaWarning),
		SlaBreached:                     pick(base.SlaBreached, u.SlaBreached),
		ForwardAnswer:                   pick(base.ForwardAnswer, u.ForwardAnswer),
		ScheduledSendFailed:             pick(base.ScheduledSendFailed, u.ScheduledSendFailed),
		MailForwarded:                   pick(base.MailForwarded, u.MailForwarded),
		SnoozeReturned:                  pick(base.SnoozeReturned, u.SnoozeReturned),
		FollowedActivity:                pick(base.FollowedActivity, u.FollowedActivity),
		ReplyFailed:                     pick(base.ReplyFailed, u.ReplyFailed),
		AssignedToMyTeam:                pick(base.AssignedToMyTeam, u.AssignedToMyTeam),
		RatedBad:                        pick(base.RatedBad, u.RatedBad),
	}
}

func emptyNotificationUpdate(u oas.NotificationEventsUpdate) bool {
	return u.NewLiveConversation == nil && u.NewAsyncConversation == nil && u.MessageInMyConversation == nil &&
		u.MessageInUnassignedConversation == nil && u.AssignedToMe == nil && u.Mentioned == nil && u.SlaWarning == nil && u.SlaBreached == nil &&
		u.ForwardAnswer == nil && u.ScheduledSendFailed == nil && u.MailForwarded == nil && u.SnoozeReturned == nil && u.FollowedActivity == nil &&
		u.ReplyFailed == nil && u.AssignedToMyTeam == nil && u.RatedBad == nil
}

func notificationChannelsFor(e oas.NotificationEvents, ev notificationEvent) oas.NotificationChannels {
	switch ev {
	case oas.NewLiveConversation:
		return e.NewLiveConversation
	case oas.NewAsyncConversation:
		return e.NewAsyncConversation
	case oas.MessageInMyConversation:
		return e.MessageInMyConversation
	case oas.MessageInUnassignedConversation:
		return e.MessageInUnassignedConversation
	case oas.AssignedToMe:
		return e.AssignedToMe
	case oas.Mentioned:
		return e.Mentioned
	case oas.SlaWarning:
		return e.SlaWarning
	case oas.SlaBreached:
		return e.SlaBreached
	case oas.ForwardAnswer:
		return e.ForwardAnswer
	case oas.ScheduledSendFailed:
		return e.ScheduledSendFailed
	case oas.MailForwarded:
		return e.MailForwarded
	case oas.SnoozeReturned:
		return e.SnoozeReturned
	case oas.FollowedActivity:
		return e.FollowedActivity
	case oas.ReplyFailed:
		return e.ReplyFailed
	case oas.AssignedToMyTeam:
		return e.AssignedToMyTeam
	case oas.RatedBad:
		return e.RatedBad
	}
	return oas.NotificationChannels{}
}

func parseNotificationUpdate(raw []byte) oas.NotificationEventsUpdate {
	var u oas.NotificationEventsUpdate
	_ = json.Unmarshal(raw, &u)
	return u
}

func emailDelayMinutes(v *int32) int {
	if v == nil {
		return defaultNotificationEmailDelay
	}
	return int(*v)
}

func (s *Server) notificationSettings(ctx context.Context, p principal) (oas.NotificationSettings, error) {
	m, err := s.st.GetMemberByPerson(ctx, store.GetMemberByPersonParams{WorkspaceID: p.workspaceID, PersonID: p.personID})
	if err != nil {
		return oas.NotificationSettings{}, err
	}
	defaults := roleNotificationDefaults(m.Role)
	rows, err := s.st.ListInboxNotifications(ctx, store.ListInboxNotificationsParams{
		WorkspaceID: p.workspaceID, MemberID: m.ID, AllInboxes: p.seesAllInboxes(), ViewerID: p.viewerID(),
	})
	if err != nil {
		return oas.NotificationSettings{}, err
	}
	out := oas.NotificationSettings{
		Events:            applyNotificationEvents(defaults, parseNotificationUpdate(m.NotificationEvents)),
		Defaults:          defaults,
		EmailDelayMinutes: emailDelayMinutes(m.NotificationEmailDelay),
		FollowOnReply:     m.FollowOnReply,
		FollowOnMention:   m.FollowOnMention,
		Inboxes:           make([]oas.InboxNotifications, len(rows)),
	}
	for i, r := range rows {
		out.Inboxes[i] = inboxNotificationsBody(r)
	}
	return out, nil
}

func inboxNotificationsBody(r store.InboxNotification) oas.InboxNotifications {
	return oas.InboxNotifications{InboxId: r.InboxID, Events: parseNotificationUpdate(r.Events), UpdatedAt: r.UpdatedAt}
}

func (s *Server) GetNotificationSettings(ctx context.Context, _ oas.GetNotificationSettingsRequestObject) (oas.GetNotificationSettingsResponseObject, error) {
	out, err := s.notificationSettings(ctx, principalFrom(ctx))
	if err != nil {
		return nil, err
	}
	return oas.GetNotificationSettings200JSONResponse(out), nil
}

func (s *Server) UpdateNotificationSettings(ctx context.Context, req oas.UpdateNotificationSettingsRequestObject) (oas.UpdateNotificationSettingsResponseObject, error) {
	p := principalFrom(ctx)
	b := req.Body
	if b.Events == nil && b.EmailDelayMinutes == nil && b.FollowOnReply == nil && b.FollowOnMention == nil {
		return nil, errValidation("send events, email_delay_minutes, follow_on_reply or follow_on_mention")
	}
	if d := b.EmailDelayMinutes; d != nil && (*d < minNotificationEmailDelay || *d > maxNotificationEmailDelay) {
		return nil, errValidation("email_delay_minutes must be 5 to 1440")
	}
	err := s.st.InTx(ctx, func(q *store.Queries) error {
		m, err := q.GetMemberByPerson(ctx, store.GetMemberByPersonParams{WorkspaceID: p.workspaceID, PersonID: p.personID})
		if err != nil {
			return err
		}
		events := parseNotificationUpdate(m.NotificationEvents)
		if b.Events != nil {
			events = mergeNotificationUpdates(events, *b.Events)
		}
		delay := m.NotificationEmailDelay
		if b.EmailDelayMinutes != nil {
			delay = new(int32(*b.EmailDelayMinutes))
		}
		if b.FollowOnReply != nil {
			m.FollowOnReply = *b.FollowOnReply
		}
		if b.FollowOnMention != nil {
			m.FollowOnMention = *b.FollowOnMention
		}
		return q.SetMemberNotifications(ctx, store.SetMemberNotificationsParams{
			WorkspaceID: p.workspaceID, ID: m.ID, Events: mustJSON(events), EmailDelay: delay,
			FollowOnReply: m.FollowOnReply, FollowOnMention: m.FollowOnMention,
		})
	})
	if err != nil {
		return nil, err
	}
	out, err := s.notificationSettings(ctx, p)
	if err != nil {
		return nil, err
	}
	return oas.UpdateNotificationSettings200JSONResponse(out), nil
}

func (s *Server) SetInboxNotifications(ctx context.Context, req oas.SetInboxNotificationsRequestObject) (oas.SetInboxNotificationsResponseObject, error) {
	p := principalFrom(ctx)
	if emptyNotificationUpdate(req.Body.Events) {
		return nil, errValidation("events must name at least one event; DELETE removes the override")
	}
	if _, err := visibleInbox(ctx, s.st.Queries, p, req.InboxId); err != nil {
		return nil, err
	}
	r, err := s.st.UpsertInboxNotifications(ctx, store.UpsertInboxNotificationsParams{
		WorkspaceID: p.workspaceID, MemberID: p.memberID, InboxID: req.InboxId, Events: mustJSON(req.Body.Events), Now: s.now(),
	})
	if err != nil {
		return nil, err
	}
	return oas.SetInboxNotifications200JSONResponse(inboxNotificationsBody(r)), nil
}

func (s *Server) DeleteInboxNotifications(ctx context.Context, req oas.DeleteInboxNotificationsRequestObject) (oas.DeleteInboxNotificationsResponseObject, error) {
	p := principalFrom(ctx)
	if _, err := visibleInbox(ctx, s.st.Queries, p, req.InboxId); err != nil {
		return nil, err
	}
	n, err := s.st.DeleteInboxNotifications(ctx, store.DeleteInboxNotificationsParams{WorkspaceID: p.workspaceID, MemberID: p.memberID, InboxID: req.InboxId})
	if err != nil {
		return nil, err
	}
	if n == 0 {
		return nil, errNotFound
	}
	return oas.DeleteInboxNotifications204Response{}, nil
}

type NotifyArgs struct {
	WorkspaceID uuid.UUID `json:"workspace_id"`
	MessageID   uuid.UUID `json:"message_id"`
	// Handover: the AI agent held the notification of this customer's message until it left the conversation.
	Handover bool `json:"handover,omitempty"`
	// Except is the member who made it leave.
	Except *uuid.UUID `json:"except,omitempty"`
}

func (NotifyArgs) Kind() string { return "notify" }

type notifyWorker struct {
	river.WorkerDefaults[NotifyArgs]
	s *Server
}

func (w *notifyWorker) Work(ctx context.Context, job *river.Job[NotifyArgs]) error {
	return w.s.Notify(ctx, job.Args)
}

// notifiable tells whether a new message may notify members: a contact's message, an assignment to a
// member or a team, the end of a snooze, a bad rating, a reply or a note.
func notifiable(e pendingEvent) bool {
	if e.typ != realtime.MessageCreated {
		return false
	}
	var m struct {
		Kind      oas.MessageKind `json:"kind"`
		Direction *oas.Direction  `json:"direction"`
		Author    struct {
			Type oas.AuthorType `json:"type"`
		} `json:"author"`
		Event *struct {
			Type   oas.EventType    `json:"type"`
			TeamID *uuid.UUID       `json:"team_id"`
			Reason *oas.EventReason `json:"reason"`
			Rating *oas.Rating      `json:"rating"`
		} `json:"event"`
	}
	if json.Unmarshal(e.data, &m) != nil {
		return false
	}
	switch m.Kind {
	case oas.MessageKindMessage, oas.MessageKindNote:
		return followed(m.Kind, m.Author.Type)
	case oas.MessageKindEvent:
		return m.Event != nil && (m.Event.Type == oas.Assigned || (m.Event.Type == oas.TeamAssigned && m.Event.TeamID != nil) || ratedBad(m.Event.Type, m.Event.Rating) || snoozeEnded(m.Event.Reason))
	case oas.MessageKindForward:
		return m.Direction != nil && *m.Direction == oas.In
	}
	return false
}

func snoozeEnded(r *oas.EventReason) bool {
	return r != nil && *r == oas.EventReasonSnoozeEnded
}

func (s *Server) queueNotifications(ctx context.Context, tx pgx.Tx, workspaceID uuid.UUID, ev *eventBatch) error {
	var jobs []river.InsertManyParams
	for _, e := range ev.items {
		if e.onlyMember != nil || !notifiable(e) {
			continue
		}
		var m struct {
			ID    uuid.UUID         `json:"id"`
			Rule  *struct{}         `json:"rule"`
			Event *oas.MessageEvent `json:"event"`
		}
		if err := json.Unmarshal(e.data, &m); err != nil {
			return err
		}
		if slices.Contains(ev.aiQuiet, m.ID) {
			continue
		}
		job := river.InsertManyParams{Args: NotifyArgs{WorkspaceID: workspaceID, MessageID: m.ID, Handover: slices.Contains(ev.heldWith, m.ID)}}
		if m.Rule != nil && m.Event != nil && m.Event.Type == oas.TeamAssigned {
			job.InsertOpts = &river.InsertOpts{ScheduledAt: s.now().Add(ruleTeamNotifyDelay)}
		}
		jobs = append(jobs, job)
	}
	if len(jobs) == 0 {
		return nil
	}
	_, err := s.jobs.InsertManyTx(ctx, tx, jobs)
	return err
}

// classify decides which notification a message causes and, for events about particular members,
// who gets it.
func (s *Server) classify(ctx context.Context, ws uuid.UUID, m store.GetMessageRow, c store.Conversation, in store.Inbox, handover bool) (notificationEvent, []uuid.UUID, error) {
	switch {
	case handover && c.AssigneeID != nil:
		return oas.MessageInMyConversation, []uuid.UUID{*c.AssigneeID}, nil
	case handover && in.Mode == string(oas.Live):
		return oas.NewLiveConversation, nil, nil
	case handover:
		return oas.NewAsyncConversation, nil, nil
	case m.Kind == string(oas.MessageKindMessage) && m.AuthorType == string(oas.AuthorTypeContact):
		first, err := s.st.GetFirstPublicMessage(ctx, store.GetFirstPublicMessageParams{WorkspaceID: ws, ConversationID: c.ID})
		if err != nil {
			return "", nil, err
		}
		switch {
		case first == m.ID && in.Mode == string(oas.Live):
			return oas.NewLiveConversation, nil, nil
		case first == m.ID:
			return oas.NewAsyncConversation, nil, nil
		case c.AssigneeID == nil:
			return oas.MessageInUnassignedConversation, nil, nil
		default:
			return oas.MessageInMyConversation, []uuid.UUID{*c.AssigneeID}, nil
		}
	case m.Kind == string(oas.MessageKindNote) && len(m.Mentions) > 0:
		return oas.Mentioned, m.Mentions, nil
	case m.Kind == string(oas.MessageKindForward) && m.Direction != nil && *m.Direction == string(oas.In):
		only, err := s.forwardAnswerMembers(ctx, ws, m.ID, c)
		if err != nil || len(only) == 0 {
			return "", nil, err
		}
		return oas.ForwardAnswer, only, nil
	case m.Kind == string(oas.MessageKindEvent):
		var ev oas.MessageEvent
		if json.Unmarshal(m.Event, &ev) != nil {
			return "", nil, nil
		}
		if snoozeEnded(ev.Reason) {
			if c.SnoozeReturnedAt == nil || !c.SnoozeReturnedAt.Equal(m.CreatedAt) {
				return "", nil, nil
			}
			only, err := s.st.ListFeedMembersOfMessage(ctx, store.ListFeedMembersOfMessageParams{WorkspaceID: ws, MessageID: m.ID, Event: string(oas.FeedSnoozeReturned)})
			if err != nil || len(only) == 0 {
				return "", nil, err
			}
			return oas.SnoozeReturned, only, nil
		}
		if ev.Type == oas.TeamAssigned {
			if ev.TeamId == nil || c.AssigneeID != nil || !sameID(c.TeamID, ev.TeamId) {
				return "", nil, nil
			}
			only, _, err := slaRecipients(ctx, s.st.Queries, c)
			if err != nil || len(only) == 0 {
				return "", nil, err
			}
			return oas.AssignedToMyTeam, only, nil
		}
		if ratedBad(ev.Type, ev.Rating) {
			only, err := s.ratedBadMember(ctx, m, c)
			if err != nil || len(only) == 0 {
				return "", nil, err
			}
			return oas.RatedBad, only, nil
		}
		if ev.Type != oas.Assigned || ev.AssigneeId == nil {
			return "", nil, nil
		}
		if m.AuthorMemberID != nil && *m.AuthorMemberID == *ev.AssigneeId {
			return "", nil, nil
		}
		if c.AssigneeID == nil || *c.AssigneeID != *ev.AssigneeId {
			return "", nil, nil
		}
		return oas.AssignedToMe, []uuid.UUID{*ev.AssigneeId}, nil
	}
	return "", nil, nil
}

func (s *Server) contactDisplayName(ctx context.Context, ws, id uuid.UUID) (string, error) {
	ct, err := s.st.GetContact(ctx, store.GetContactParams{WorkspaceID: ws, ID: id})
	if store.IsNotFound(err) {
		return "", nil
	}
	if err != nil {
		return "", err
	}
	if ct.Name != "" {
		return ct.Name, nil
	}
	emails, err := s.st.ListContactEmails(ctx, store.ListContactEmailsParams{WorkspaceID: ws, ContactIds: []uuid.UUID{id}})
	if err != nil || len(emails) == 0 {
		return "", err
	}
	return emails[0].Email, nil
}

func (s *Server) memberDisplayName(ctx context.Context, ws uuid.UUID, id *uuid.UUID) (string, error) {
	if id == nil {
		return "", nil
	}
	m, err := s.st.GetMember(ctx, store.GetMemberParams{WorkspaceID: ws, ID: *id})
	if store.IsNotFound(err) {
		return "", nil
	}
	if err != nil {
		return "", err
	}
	if m.Name != "" {
		return m.Name, nil
	}
	return m.Email, nil
}

func conversationPath(ws, conv uuid.UUID) string {
	return "/conversations/" + conv.String() + "?workspace_id=" + ws.String()
}

// redactedPreview stands for the text of a redacted message in the notification of a handover.
const redactedPreview = "…"

// messageToTell reads the message of a notification, which is off when somebody redacted it. The one of a handover
// stands for everything the customer still waits for: it is told with the newest message left, or without a text when
// none is.
func (s *Server) messageToTell(ctx context.Context, ws, id uuid.UUID, handover bool) (store.GetMessageRow, bool, error) {
	m, err := s.st.GetMessage(ctx, store.GetMessageParams{WorkspaceID: ws, ID: id})
	if err != nil {
		return m, false, unlessNotFound(err)
	}
	if m.RedactedAt == nil || !handover {
		return m, m.RedactedAt == nil, nil
	}
	waits, err := aiWaits(ctx, s.st.Queries, store.Conversation{WorkspaceID: ws, ID: m.ConversationID})
	if err != nil || waits == nil {
		return m, false, err
	}
	if m, err = s.st.GetMessage(ctx, store.GetMessageParams{WorkspaceID: ws, ID: *waits}); err != nil {
		return m, false, unlessNotFound(err)
	}
	if m.RedactedAt != nil {
		m.Body = redactedPreview
	}
	return m, true, nil
}

// Notify sends the pushes and schedules the e-mail fallbacks a new message causes.
func (s *Server) Notify(ctx context.Context, a NotifyArgs) error {
	ws := a.WorkspaceID
	if live, err := s.workspaceLive(ctx, ws); err != nil || !live {
		return err
	}
	m, tells, err := s.messageToTell(ctx, ws, a.MessageID, a.Handover)
	if err != nil || !tells {
		return err
	}
	c, err := s.st.GetConversation(ctx, store.GetConversationParams{WorkspaceID: ws, ID: m.ConversationID})
	if store.IsNotFound(err) || (err == nil && c.Spam) {
		return nil
	}
	if err != nil {
		return err
	}
	if m.Kind == string(oas.MessageKindMessage) && m.AuthorType == string(oas.AuthorTypeContact) {
		now := s.now()
		if err := s.st.InTx(ctx, func(q *store.Queries) error {
			woken, err := q.WakeFeedOnReply(ctx, store.WakeFeedOnReplyParams{Now: &now, WorkspaceID: ws, ConversationID: c.ID})
			if err != nil || len(woken) == 0 {
				return err
			}
			s.feedChangedAfter(ctx, q, ws, woken)
			return s.dropRepeatedFollowed(ctx, q, ws, c.ID)
		}); err != nil {
			return err
		}
	}
	in, err := s.st.GetInbox(ctx, store.GetInboxParams{WorkspaceID: ws, ID: c.InboxID})
	if err != nil {
		return err
	}
	ev, only, err := s.classify(ctx, ws, m, c, in, a.Handover)
	if err != nil {
		return err
	}
	if c.Automatic && (ev == oas.NewLiveConversation || ev == oas.NewAsyncConversation || ev == oas.MessageInUnassignedConversation) {
		ev = ""
	}
	followers, err := s.followersToNotify(ctx, m)
	if err != nil || (ev == "" && len(followers) == 0) {
		return err
	}
	if ev != "" {
		if err := s.queueSlack(ctx, ws, in.ID, m.ID, ev, a.Handover); err != nil {
			return err
		}
	}
	candidates, err := s.st.ListNotificationCandidates(ctx, store.ListNotificationCandidatesParams{WorkspaceID: ws, InboxID: in.ID})
	if err != nil {
		return err
	}
	if a.Except != nil {
		candidates = slices.DeleteFunc(candidates, func(r store.ListNotificationCandidatesRow) bool { return r.ID == *a.Except })
	}
	overrides, err := s.st.ListInboxNotificationsOfInbox(ctx, store.ListInboxNotificationsOfInboxParams{WorkspaceID: ws, InboxID: in.ID})
	if err != nil {
		return err
	}
	perMember := make(map[uuid.UUID]oas.NotificationEventsUpdate, len(overrides))
	for _, o := range overrides {
		perMember[o.MemberID] = parseNotificationUpdate(o.Events)
	}
	viewing, err := s.st.ListViewingMembers(ctx, store.ListViewingMembersParams{WorkspaceID: ws, ConversationID: &c.ID, FreshAfter: s.now().Add(-presenceFresh)})
	if err != nil {
		return err
	}
	contact, err := s.contactDisplayName(ctx, ws, c.ContactID)
	if err != nil {
		return err
	}
	actorName := ""
	if ev == oas.AssignedToMe || ev == oas.AssignedToMyTeam || ev == oas.Mentioned {
		if actorName, err = s.memberDisplayName(ctx, ws, m.AuthorMemberID); err != nil {
			return err
		}
	}
	if ev == oas.ForwardAnswer && m.AuthorContactID != nil {
		if actorName, err = s.contactDisplayName(ctx, ws, *m.AuthorContactID); err != nil {
			return err
		}
	}
	team := ""
	if ev == oas.AssignedToMyTeam {
		if team, err = s.teamName(ctx, ws, c.TeamID); err != nil {
			return err
		}
	}
	if fe, ok := feedEventOf[ev]; ok {
		var to []uuid.UUID
		for _, r := range candidates {
			if containsID(only, r.ID) && (m.AuthorMemberID == nil || *m.AuthorMemberID != r.ID) {
				to = append(to, r.ID)
			}
		}
		record := func(q *store.Queries) error {
			return s.recordFeed(ctx, q, ws, fe, to, c.ID, &m.ID, actorName, m.CreatedAt)
		}
		if ev == oas.RatedBad {
			stale := false
			err = s.st.InTx(ctx, func(q *store.Queries) error {
				// Before the feed items, as a merge or a split does; it also keeps a newer rating out until the item is written.
				cur, err := q.LockConversationForRead(ctx, store.LockConversationForReadParams{WorkspaceID: ws, ID: c.ID})
				if stale = store.IsNotFound(err) || (err == nil && !latestRating(cur, m)); stale {
					return nil
				}
				if err != nil {
					return err
				}
				if err := q.DeleteEarlierRatedFeed(ctx, store.DeleteEarlierRatedFeedParams{WorkspaceID: ws, ConversationID: c.ID, MessageID: m.ID, MemberIds: to}); err != nil {
					return err
				}
				return record(q)
			})
			if err == nil && stale {
				return nil
			}
		} else {
			err = record(s.st.Queries)
		}
		if err != nil {
			return err
		}
	}
	var following []uuid.UUID
	for _, r := range candidates {
		if containsID(followers, r.ID) && !containsID(only, r.ID) {
			following = append(following, r.ID)
		}
	}
	if ev == oas.MessageInUnassignedConversation {
		if only, err = s.teamWithAccess(ctx, c, candidates); err != nil {
			return err
		}
	}
	who := ""
	if len(following) > 0 {
		if m.AuthorType != string(oas.AuthorTypeContact) {
			if who, err = s.followedActor(ctx, ws, m.AuthorMemberID, m.SentByMemberID, m.BotName, m.ImportedAuthor); err != nil {
				return err
			}
		}
		if err := s.recordFollowedFeed(ctx, m, following, who); err != nil {
			return err
		}
	}
	mine := ev == oas.MessageInMyConversation || ev == oas.AssignedToMe || ev == oas.Mentioned || ev == oas.ForwardAnswer || ev == oas.SnoozeReturned || ev == oas.RatedBad
	grouped := c.BroadcastID != nil && (ev == oas.NewLiveConversation || ev == oas.NewAsyncConversation)
	now := s.now()
	var jobs []river.InsertManyParams
	for _, r := range candidates {
		ev, mine, grouped, actor := ev, mine, grouped, actorName
		if containsID(following, r.ID) {
			ev, mine, grouped, actor = oas.FollowedActivity, false, false, who
		} else if ev == "" || (only != nil && !containsID(only, r.ID)) {
			continue
		}
		if m.AuthorMemberID != nil && *m.AuthorMemberID == r.ID {
			continue
		}
		if containsID(viewing, r.ID) {
			continue
		}
		if r.Availability == "away" && !mine {
			continue
		}
		defaults := roleNotificationDefaults(r.Role)
		if ev == oas.MessageInUnassignedConversation && only != nil {
			defaults.MessageInUnassignedConversation.Push = true
		}
		events := applyNotificationEvents(defaults, parseNotificationUpdate(r.NotificationEvents))
		events = applyNotificationEvents(events, perMember[r.ID])
		ch := notificationChannelsFor(events, ev)
		if grouped {
			if ch.Push && s.push != nil {
				jobs = append(jobs, replyNotifyArgs(ws, *c.BroadcastID, r.ID, now))
			}
			continue
		}
		if ch.Push && s.push != nil {
			subs, err := s.pushSubscriptionsFor(ctx, r.PersonID, ws, now)
			if err != nil {
				return err
			}
			if len(subs) > 0 {
				payload, err := s.pushPayload(ev, r.Locale, ws, c, in, contact, actor, team, m)
				if err != nil {
					return err
				}
				for _, id := range subs {
					args := s.pushArgs(&ws, id, payload, in, c)
					args.MessageID = &m.ID
					jobs = append(jobs, river.InsertManyParams{Args: args, InsertOpts: pushOpts()})
				}
			}
		}
		if ch.Email {
			at := now.Add(time.Duration(emailDelayMinutes(r.NotificationEmailDelay)) * time.Minute)
			jobs = append(jobs, river.InsertManyParams{
				Args:       NotificationEmailArgs{WorkspaceID: ws, MemberID: r.ID, ConversationID: c.ID, Handover: a.Handover},
				InsertOpts: notificationEmailOpts(at),
			})
		}
	}
	if len(jobs) == 0 {
		return nil
	}
	_, err = s.jobs.InsertMany(ctx, jobs)
	return err
}

// teamWithAccess are the members of the conversation's team who can see it, or nil, which stands for
// everyone with access, when it has no team or none of them can.
func (s *Server) teamWithAccess(ctx context.Context, c store.Conversation, candidates []store.ListNotificationCandidatesRow) ([]uuid.UUID, error) {
	team, _, err := slaRecipients(ctx, s.st.Queries, c)
	if err != nil {
		return nil, err
	}
	var out []uuid.UUID
	for _, r := range candidates {
		if containsID(team, r.ID) {
			out = append(out, r.ID)
		}
	}
	return out, nil
}

func (s *Server) teamName(ctx context.Context, ws uuid.UUID, id *uuid.UUID) (string, error) {
	if id == nil {
		return "", nil
	}
	t, err := s.st.GetTeam(ctx, store.GetTeamParams{WorkspaceID: ws, ID: *id})
	if store.IsNotFound(err) {
		return "", nil
	}
	return t.Name, err
}

func containsID(ids []uuid.UUID, id uuid.UUID) bool {
	for _, v := range ids {
		if v == id {
			return true
		}
	}
	return false
}

func (s *Server) pushPayload(ev notificationEvent, locale string, ws uuid.UUID, c store.Conversation, in store.Inbox, contact, actor, team string, m store.GetMessageRow) (oas.PushNotification, error) {
	tmpl := "push_message"
	switch ev {
	case oas.AssignedToMe:
		tmpl = "push_assigned"
	case oas.AssignedToMyTeam:
		tmpl = "push_team_assigned"
	case oas.RatedBad:
		tmpl = "push_rated_bad"
	case oas.Mentioned:
		tmpl = "push_mention"
	case oas.ForwardAnswer:
		tmpl = "push_forward_answer"
	case oas.SnoozeReturned:
		tmpl = "push_snooze_returned"
	case oas.FollowedActivity:
		if m.AuthorType != string(oas.AuthorTypeContact) {
			tmpl = "push_followed"
		}
	}
	msg, err := mail.Render(tmpl, locale, map[string]string{
		"Inbox": in.Name, "Contact": contact, "Actor": actor, "Team": team, "Preview": excerpt(m.Body, pushPreviewRunes),
	})
	if err != nil {
		return oas.PushNotification{}, err
	}
	conv, inbox := c.ID, in.ID
	return oas.PushNotification{
		Event: ev, Title: msg.Subject, Body: strings.TrimSpace(msg.Text), Url: conversationPath(ws, c.ID),
		Tag: "conversation-" + c.ID.String(), ConversationId: &conv, WorkspaceId: &ws, InboxId: &inbox,
	}, nil
}

func (s *Server) pushArgs(ws *uuid.UUID, sub uuid.UUID, p oas.PushNotification, in store.Inbox, c store.Conversation) PushArgs {
	ttl, urgency := asyncNotificationTTL, "normal"
	if in.Mode == string(oas.Live) {
		ttl, urgency = liveNotificationTTL, "high"
	}
	return PushArgs{
		WorkspaceID: ws, SubscriptionID: sub, Payload: mustJSON(p), TTL: int(ttl / time.Second), Urgency: urgency,
		Topic: strings.ReplaceAll(c.ID.String(), "-", ""),
	}
}

type NotificationEmailArgs struct {
	WorkspaceID    uuid.UUID `json:"workspace_id"`
	MemberID       uuid.UUID `json:"member_id"`
	ConversationID uuid.UUID `json:"conversation_id"`
	Handover       bool      `json:"handover,omitempty"`
}

func (NotificationEmailArgs) Kind() string { return "notification_email" }

type notificationEmailWorker struct {
	river.WorkerDefaults[NotificationEmailArgs]
	s *Server
}

func (w *notificationEmailWorker) Work(ctx context.Context, job *river.Job[NotificationEmailArgs]) error {
	next, err := w.s.SendNotificationEmail(ctx, job.Args)
	if err != nil || next == nil {
		return err
	}
	_, err = w.s.jobs.Insert(ctx, job.Args, &river.InsertOpts{ScheduledAt: *next})
	return err
}

// notificationEmailOpts keeps one pending e-mail check per member and conversation; finished
// checks do not block the next one.
func notificationEmailOpts(at time.Time) *river.InsertOpts {
	return &river.InsertOpts{ScheduledAt: at, UniqueOpts: river.UniqueOpts{ByArgs: true, ByState: []rivertype.JobState{
		rivertype.JobStateAvailable, rivertype.JobStatePending, rivertype.JobStateRunning,
		rivertype.JobStateRetryable, rivertype.JobStateScheduled,
	}}}
}

type notificationMention struct {
	By   string
	Text string
}

type notificationFailure struct {
	Own    bool
	Reason string
}

type notificationEmailData struct {
	Inbox       string
	Contact     string
	Subject     string
	Messages    []string
	More        int
	Mentions    []notificationMention
	Answers     []notificationMention
	Assigned    bool
	AssignedBy  string
	Team        string
	TeamBy      string
	Rated       bool
	RatedText   string
	Returned    bool
	Activity    []notificationMention
	Failed      []notificationFailure
	URL         string
	SettingsURL string
	Minutes     int
}

// SendNotificationEmail e-mails a member the conversation's contact messages (and an assignment, a
// failed reply) they have not read once the oldest is older than their e-mail delay, at most once per
// conversation per hour. It returns when to check again, or nil.
func (s *Server) SendNotificationEmail(ctx context.Context, a NotificationEmailArgs) (*time.Time, error) {
	ws, now := a.WorkspaceID, s.now()
	if live, err := s.workspaceLive(ctx, ws); err != nil || !live {
		return nil, err
	}
	c, err := s.st.GetConversation(ctx, store.GetConversationParams{WorkspaceID: ws, ID: a.ConversationID})
	if store.IsNotFound(err) || (err == nil && c.Spam) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	candidates, err := s.st.ListNotificationCandidates(ctx, store.ListNotificationCandidatesParams{WorkspaceID: ws, InboxID: c.InboxID})
	if err != nil {
		return nil, err
	}
	var r *store.ListNotificationCandidatesRow
	for i := range candidates {
		if candidates[i].ID == a.MemberID {
			r = &candidates[i]
		}
	}
	if r == nil {
		return nil, nil
	}
	assigned := c.AssigneeID != nil && *c.AssigneeID == r.ID
	mentionsOnly := r.Availability == "away" && !assigned
	viewing, err := s.st.ListViewingMembers(ctx, store.ListViewingMembersParams{WorkspaceID: ws, ConversationID: &c.ID, FreshAfter: now.Add(-presenceFresh)})
	if err != nil || containsID(viewing, r.ID) {
		return nil, err
	}
	var after time.Time
	read, err := s.st.GetConversationRead(ctx, store.GetConversationReadParams{WorkspaceID: ws, MemberID: r.ID, ConversationID: c.ID})
	if err == nil {
		after = read.LastReadAt
	} else if !store.IsNotFound(err) {
		return nil, err
	}
	last, err := s.st.GetNotificationEmail(ctx, store.GetNotificationEmailParams{WorkspaceID: ws, MemberID: r.ID, ConversationID: c.ID})
	if err == nil {
		after = later(after, &last.Through)
	} else if !store.IsNotFound(err) {
		return nil, err
	}
	overrides, err := s.st.ListInboxNotificationsOfInbox(ctx, store.ListInboxNotificationsOfInboxParams{WorkspaceID: ws, InboxID: c.InboxID})
	if err != nil {
		return nil, err
	}
	events := applyNotificationEvents(roleNotificationDefaults(r.Role), parseNotificationUpdate(r.NotificationEvents))
	for _, o := range overrides {
		if o.MemberID == r.ID {
			events = applyNotificationEvents(events, parseNotificationUpdate(o.Events))
		}
	}
	var returned *time.Time
	if events.SnoozeReturned.Email {
		returned = c.SnoozeReturnedAt
	}
	items, err := s.st.ListNotifiableMessages(ctx, store.ListNotifiableMessagesParams{
		WorkspaceID: ws, ConversationID: c.ID, After: after, MemberID: r.ID, Assigned: assigned, Messages: !mentionsOnly, Mentions: events.Mentioned.Email,
		Answers: events.ForwardAnswer.Email, Activity: events.FollowedActivity.Email && r.Availability != "away", ReturnedAt: returned,
		Rated: events.RatedBad.Email, Team: events.AssignedToMyTeam.Email && r.Availability != "away",
	})
	if err != nil {
		return nil, err
	}
	if a.Handover && !mentionsOnly && len(items) == 0 {
		waits, err := aiWaits(ctx, s.st.Queries, c)
		if err != nil {
			return nil, err
		}
		if waits != nil {
			m, tells, err := s.messageToTell(ctx, ws, *waits, true)
			if err != nil {
				return nil, err
			}
			if tells && m.CreatedAt.After(after) {
				items = append(items, store.ListNotifiableMessagesRow{ID: m.ID, Kind: m.Kind, Body: m.Body, AuthorType: m.AuthorType, CreatedAt: m.CreatedAt})
			}
		}
	}
	var failed []store.ListUnreadFailedRepliesRow
	if events.ReplyFailed.Email {
		if failed, err = s.st.ListUnreadFailedReplies(ctx, store.ListUnreadFailedRepliesParams{WorkspaceID: ws, MemberID: r.ID, ConversationID: c.ID, After: last.FailedThrough}); err != nil {
			return nil, err
		}
	}
	if len(items) == 0 && len(failed) == 0 {
		return nil, nil
	}
	var times []time.Time
	through, failedThrough := last.Through, last.FailedThrough
	for _, it := range items {
		times, through = append(times, it.CreatedAt), later(through, &it.CreatedAt)
	}
	for _, f := range failed {
		times, failedThrough = append(times, f.CreatedAt), later(failedThrough, &f.CreatedAt)
	}
	delay := time.Duration(emailDelayMinutes(r.NotificationEmailDelay)) * time.Minute
	due := slices.MinFunc(times, time.Time.Compare).Add(delay)
	if last.SentAt.Add(notificationEmailPeriod).After(due) {
		due = last.SentAt.Add(notificationEmailPeriod)
	}
	if due.After(now) {
		return &due, nil
	}
	mute, err := s.personMute(ctx, r.PersonID, now)
	if err != nil || mute.paused {
		return nil, err
	}
	if mute.quietUntil != nil {
		return mute.quietUntil, nil
	}
	in, err := s.st.GetInbox(ctx, store.GetInboxParams{WorkspaceID: ws, ID: c.InboxID})
	if err != nil {
		return nil, err
	}
	contact, err := s.contactDisplayName(ctx, ws, c.ContactID)
	if err != nil {
		return nil, err
	}
	data := notificationEmailData{
		Inbox: in.Name, Contact: contact, Subject: c.Subject, Minutes: int(delay / time.Minute),
		URL:         s.auth.PublicURL + conversationPath(ws, c.ID),
		SettingsURL: s.auth.PublicURL + "/settings/notifications?workspace_id=" + ws.String(),
	}
	for _, f := range failed[:min(len(failed), notificationEmailMessages)] {
		data.Failed = append(data.Failed, notificationFailure{Own: f.Own, Reason: excerpt(f.Error, emailPreviewRunes)})
	}
	for _, it := range items {
		switch {
		case it.Reason == string(oas.EventReasonSnoozeEnded):
			data.Returned = true
		case it.EventType == string(oas.TeamAssigned):
			if data.Team, err = s.teamName(ctx, ws, c.TeamID); err != nil {
				return nil, err
			}
			if data.TeamBy, err = s.memberDisplayName(ctx, ws, it.AuthorMemberID); err != nil {
				return nil, err
			}
		case it.EventType == string(oas.Rated):
			data.Rated, data.RatedText = true, excerpt(it.Body, emailPreviewRunes)
		case isActivity(it):
			if len(data.Activity) == notificationEmailMessages {
				continue
			}
			by, err := s.followedActor(ctx, ws, it.AuthorMemberID, it.SentByMemberID, it.BotName, it.ImportedAuthor)
			if err != nil {
				return nil, err
			}
			data.Activity = append(data.Activity, notificationMention{By: by, Text: excerpt(it.Body, emailPreviewRunes)})
		case it.Kind == string(oas.MessageKindEvent) && assigned:
			data.Assigned = true
			if data.AssignedBy, err = s.memberDisplayName(ctx, ws, it.AuthorMemberID); err != nil {
				return nil, err
			}
		case it.Kind == string(oas.MessageKindNote) && len(data.Mentions) < notificationEmailMessages:
			by, err := s.memberDisplayName(ctx, ws, it.AuthorMemberID)
			if err != nil {
				return nil, err
			}
			data.Mentions = append(data.Mentions, notificationMention{By: by, Text: excerpt(it.Body, emailPreviewRunes)})
		case it.Kind == string(oas.MessageKindForward) && len(data.Answers) < notificationEmailMessages:
			var by string
			if it.AuthorContactID != nil {
				if by, err = s.contactDisplayName(ctx, ws, *it.AuthorContactID); err != nil {
					return nil, err
				}
			}
			data.Answers = append(data.Answers, notificationMention{By: by, Text: excerpt(it.Body, emailPreviewRunes)})
		case it.Kind == string(oas.MessageKindMessage) && len(data.Messages) < notificationEmailMessages:
			data.Messages = append(data.Messages, excerpt(it.Body, emailPreviewRunes))
		case it.Kind == string(oas.MessageKindMessage):
			data.More++
		}
	}
	if len(data.Messages) == 0 && !data.Assigned && data.Team == "" && !data.Rated && !data.Returned && len(data.Activity) == 0 && len(data.Mentions) == 0 && len(data.Answers) == 0 && len(data.Failed) == 0 {
		return nil, nil
	}
	msg, err := mail.Render("notification", r.Locale, data)
	if err != nil {
		return nil, err
	}
	msg.To = r.Email
	if err := s.st.RecordNotificationEmail(ctx, store.RecordNotificationEmailParams{
		WorkspaceID: ws, MemberID: r.ID, ConversationID: c.ID, Now: now, Through: through, FailedThrough: failedThrough,
	}); err != nil {
		return nil, err
	}
	if err := s.mailer.Send(ctx, msg); err != nil {
		s.log.WarnContext(ctx, "notification e-mail", slog.Any("error", err))
	}
	return nil, nil
}

// isActivity tells a reply or note of someone else in a followed conversation from the notes that
// mention the member.
func isActivity(it store.ListNotifiableMessagesRow) bool {
	return it.AuthorType != string(oas.AuthorTypeContact) && !it.Mentioned &&
		(it.Kind == string(oas.MessageKindMessage) || it.Kind == string(oas.MessageKindNote))
}

var errPushDisabled = problem(http.StatusNotFound, "push_disabled", "this server has no Web Push keys configured")

var errPushRetry = errors.New("push attempt failed")

// forwardAnswerMembers is who an answer to a forward notifies: the members who sent the forwards it
// answers and the conversation's assignee.
func (s *Server) forwardAnswerMembers(ctx context.Context, ws, messageID uuid.UUID, c store.Conversation) ([]uuid.UUID, error) {
	out, err := s.st.ListForwardAnswerMembers(ctx, store.ListForwardAnswerMembersParams{WorkspaceID: ws, MessageID: messageID})
	if err != nil {
		return nil, err
	}
	if c.AssigneeID != nil && !containsID(out, *c.AssigneeID) {
		out = append(out, *c.AssigneeID)
	}
	return out, nil
}

const (
	minAwayUntil         = time.Minute
	maxAwayUntil         = 30 * 24 * time.Hour
	maxNotificationPause = 7 * 24 * time.Hour
)

var quietClock = regexp.MustCompile(`^([01][0-9]|2[0-3]):[0-5][0-9]$`)

func validQuietHours(q oas.QuietHours) error {
	if len(q.Days) == 0 || len(q.Days) > 7 {
		return errValidation("quiet_hours.days must name 1 to 7 days")
	}
	seen := map[int32]bool{}
	for _, d := range q.Days {
		if d < 0 || d > 6 || seen[d] {
			return errValidation("quiet_hours.days must be distinct days from 0 (Sunday) to 6 (Saturday)")
		}
		seen[d] = true
	}
	if !quietClock.MatchString(q.Start) || !quietClock.MatchString(q.End) {
		return errValidation("quiet_hours.start and end must be HH:MM")
	}
	if q.Start == q.End {
		return errValidation("quiet_hours.start and end must differ")
	}
	return nil
}

func parseQuietHours(raw []byte) *oas.QuietHours {
	if raw == nil {
		return nil
	}
	var q oas.QuietHours
	if json.Unmarshal(raw, &q) != nil || validQuietHours(q) != nil {
		return nil
	}
	return &q
}

// quietHoursEnd gives the end of the quiet period now falls in, if any. A period belongs to the day
// it starts on, so 22:00–08:00 on Friday runs into Saturday morning.
func quietHoursEnd(q oas.QuietHours, loc *time.Location, now time.Time) (time.Time, bool) {
	start, _ := clockMinutes(q.Start)
	end, _ := clockMinutes(q.End)
	if end <= start {
		end += 1440
	}
	l := now.In(loc)
	for i := -1; i <= 0; i++ {
		day := time.Date(l.Year(), l.Month(), l.Day()+i, 12, 0, 0, 0, loc)
		if !slices.Contains(q.Days, int32(day.Weekday())) {
			continue
		}
		opens := resolveLocal(loc, day.Year(), day.Month(), day.Day(), start, false)
		closes := resolveLocal(loc, day.Year(), day.Month(), day.Day(), end, true)
		if !now.Before(opens) && now.Before(closes) {
			return closes, true
		}
	}
	return time.Time{}, false
}

// personMute is what a person's pause and quiet hours allow now, in every workspace.
type personMute struct {
	paused     bool
	quietUntil *time.Time
}

func (m personMute) noPush() bool { return m.paused || m.quietUntil != nil }

func (s *Server) personMute(ctx context.Context, personID uuid.UUID, now time.Time) (personMute, error) {
	r, err := s.st.GetPersonNotifyPrefs(ctx, personID)
	if store.IsNotFound(err) {
		return personMute{paused: true}, nil
	}
	if err != nil {
		return personMute{}, err
	}
	m := personMute{paused: r.NotificationsPausedUntil != nil && r.NotificationsPausedUntil.After(now)}
	q := parseQuietHours(r.QuietHours)
	if q == nil || r.TimeZone == nil {
		return m, nil
	}
	loc, err := zone(*r.TimeZone)
	if err != nil {
		return m, nil
	}
	if end, ok := quietHoursEnd(*q, loc, now); ok {
		m.quietUntil = &end
	}
	return m, nil
}

// pushSubscriptionsFor lists the subscriptions a notification in the workspace goes to now: none
// while the person paused notifications or is inside their quiet hours.
func (s *Server) pushSubscriptionsFor(ctx context.Context, personID, ws uuid.UUID, now time.Time) ([]uuid.UUID, error) {
	m, err := s.personMute(ctx, personID, now)
	if err != nil || m.noPush() {
		return nil, err
	}
	return s.st.ListLivePushSubscriptionIDs(ctx, store.ListLivePushSubscriptionIDsParams{PersonID: personID, Now: now, WorkspaceID: &ws})
}

// notificationsPaused tells whether notification e-mails to the person wait out their pause.
func (s *Server) notificationsPaused(ctx context.Context, personID uuid.UUID, now time.Time) (bool, error) {
	m, err := s.personMute(ctx, personID, now)
	return m.paused, err
}
