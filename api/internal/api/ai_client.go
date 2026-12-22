package api

import (
	"bytes"
	"context"
	"strconv"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

// aiDoor is a channel where the agent answers customers by itself, at all hours or some.
type aiDoor struct {
	agent store.AiInbox
	conn  store.AiConnection
	// now: at this hour.
	now bool
}

// aiDoorOf is nil where the agent never answers by itself or cannot work.
func (s *Server) aiDoorOf(ctx context.Context, q *store.Queries, in store.Inbox, channelID uuid.UUID) (*aiDoor, error) {
	if s.ai.Off || in.Personal || in.Purpose == purposeMail {
		return nil, nil
	}
	ch, err := q.GetAiChannel(ctx, store.GetAiChannelParams{WorkspaceID: in.WorkspaceID, ChannelID: channelID})
	if err != nil {
		return nil, unlessNotFound(err)
	}
	automatic := string(oas.AiModeAutomatic)
	if ch.Mode != automatic && (ch.ClosedMode == nil || *ch.ClosedMode != automatic) {
		return nil, nil
	}
	d := aiDoor{now: aiModeNow(ch, in, s.now()) == oas.AiModeAutomatic}
	if d.agent, err = q.GetAiInbox(ctx, store.GetAiInboxParams{WorkspaceID: in.WorkspaceID, InboxID: in.ID}); err != nil {
		return nil, unlessNotFound(err)
	}
	if d.conn, err = q.GetAiConnection(ctx, in.WorkspaceID); err != nil {
		return nil, unlessNotFound(err)
	}
	if d.conn.State == string(oas.AiConnectionFailing) {
		return nil, nil
	}
	return &d, nil
}

func unlessNotFound(err error) error {
	if store.IsNotFound(err) {
		return nil
	}
	return err
}

func (s *Server) clientInboxAI(ctx context.Context, q *store.Queries, in store.Inbox, channelID uuid.UUID) (*oas.ClientInboxAi, error) {
	door, err := s.aiDoorOf(ctx, q, in, channelID)
	if err != nil || door == nil {
		return nil, err
	}
	spent, err := s.aiSpent(ctx, q, door.conn, true)
	if err != nil {
		return nil, err
	}
	return &oas.ClientInboxAi{Name: door.agent.Name, Now: door.now && !spent, AskConsent: door.agent.AskConsent, PrivacyUrl: door.agent.PrivacyUrl}, nil
}

// aiFrames sends the inbox's settings when the agent stopped or started answering since this connection last saw them.
// Hours, the budget and a refused key change that without an event.
func (f *clientFilter) aiFrames(ctx context.Context) ([]any, error) {
	now, err := f.s.clientInboxAI(ctx, f.s.st.Queries, f.inbox, f.cp.channelID)
	if err != nil || bytes.Equal(mustJSON(now), f.ai) {
		return nil, err
	}
	return f.inboxFrames(ctx)
}

// agreeToAI keeps that the customer lets the agent read the locked conversation, where the channel's agent is on.
func (s *Server) agreeToAI(ctx context.Context, q *store.Queries, c store.Conversation) error {
	if c.ChannelID == nil {
		return nil
	}
	ch, err := q.GetAiChannel(ctx, store.GetAiChannelParams{WorkspaceID: c.WorkspaceID, ChannelID: *c.ChannelID})
	if err != nil {
		return unlessNotFound(err)
	}
	if off := string(oas.AiModeOff); ch.Mode == off && (ch.ClosedMode == nil || *ch.ClosedMode == off) {
		return nil
	}
	return q.SetAiConsent(ctx, store.SetAiConsentParams{WorkspaceID: c.WorkspaceID, ID: c.ID, Now: s.now()})
}

// askForPerson passes the locked conversation to the team at once, without asking a model: one the agent handles, or
// one it would have taken with this message. passed is false otherwise, and the message goes its ordinary way.
func (s *Server) askForPerson(ctx context.Context, q *store.Queries, ev *eventBatch, c store.Conversation, msg messageRow) (left store.Conversation, passed bool, err error) {
	if !aiHandles(c) {
		if takes, err := s.aiWouldTake(ctx, q, c); err != nil || !takes {
			return c, false, err
		}
		now := s.now()
		if c, err = q.ClaimAiHandling(ctx, store.ClaimAiHandlingParams{WorkspaceID: c.WorkspaceID, ID: c.ID, MessageID: msg.ID, Now: now, Deadline: now.Add(aiAnswerDeadline)}); err != nil {
			return c, false, err
		}
	}
	told, err := s.handOver(ctx, q, ev, c, oas.AiHandoverAsked, "")
	if err != nil {
		return c, false, err
	}
	if told != nil {
		ev.aiQuiet = append(ev.aiQuiet, msg.ID)
	}
	c, err = q.GetConversation(ctx, store.GetConversationParams{WorkspaceID: c.WorkspaceID, ID: c.ID})
	return c, err == nil, err
}

// aiWouldTake says whether the agent answers new messages of the conversation by itself, but for its budget and the
// customer's consent, which nobody who asks for a person needs.
func (s *Server) aiWouldTake(ctx context.Context, q *store.Queries, c store.Conversation) (bool, error) {
	if c.ChannelID == nil || c.Spam || c.Automatic || c.TrashedAt != nil || c.DraftOf != nil || c.Kind == string(oas.ConversationKindFeedback) ||
		c.AssigneeID != nil || c.AiState != nil {
		return false, nil
	}
	contact, err := q.GetContact(ctx, store.GetContactParams{WorkspaceID: c.WorkspaceID, ID: c.ContactID})
	if err != nil || contact.Blocked {
		return false, unlessNotFound(err)
	}
	in, err := q.GetInbox(ctx, store.GetInboxParams{WorkspaceID: c.WorkspaceID, ID: c.InboxID})
	if err != nil {
		return false, unlessNotFound(err)
	}
	door, err := s.aiDoorOf(ctx, q, in, *c.ChannelID)
	if err != nil || door == nil || !door.now {
		return false, err
	}
	replied, err := q.TeamRepliedSinceClose(ctx, store.TeamRepliedSinceCloseParams{WorkspaceID: c.WorkspaceID, ConversationID: c.ID})
	return !replied, err
}

// aiChoices reads what the customer said about the agent from the form fields of a message.
func (in *messageInput) aiChoices() error {
	for name, to := range map[string]*bool{"ask_person": &in.askPerson, "ai_consent": &in.aiConsent} {
		v, ok := in.extra[name]
		if !ok {
			continue
		}
		var err error
		if *to, err = strconv.ParseBool(v); err != nil {
			return errValidation(name + " must be true or false")
		}
	}
	return nil
}
