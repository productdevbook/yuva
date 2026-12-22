package api

import (
	"context"
	"crypto/sha256"
	"errors"
	"net/http"
	"slices"
	"strconv"
	"time"
	"uuid"

	"github.com/riverqueue/river"
	"github.com/riverqueue/river/rivertype"

	"github.com/productdevbook/yuva/api/internal/jobs"
	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/realtime"
	"github.com/productdevbook/yuva/api/internal/store"
)

const (
	// aiAnswerDelay lets the next short message of the same question arrive.
	aiAnswerDelay = 4 * time.Second
	aiJobAttempts = 3
	aiRunsKept    = 13
	aiRunsBatch   = 5000
)

var errAIDraftEdited = problem(http.StatusConflict, "ai_draft_edited", "a draft of the AI agent that somebody edited waits to be sent")

// AIAnswerArgs answers the claimed message of a conversation, together with those before it.
type AIAnswerArgs struct {
	WorkspaceID    uuid.UUID `json:"workspace_id"`
	ConversationID uuid.UUID `json:"conversation_id"`
	MessageID      uuid.UUID `json:"message_id"`
}

func (AIAnswerArgs) Kind() string { return "ai_answer" }

func (AIAnswerArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{Queue: jobs.AIQueue, MaxAttempts: aiJobAttempts}
}

type aiAnswerWorker struct {
	river.WorkerDefaults[AIAnswerArgs]
	s *Server
}

func (w *aiAnswerWorker) Work(ctx context.Context, job *river.Job[AIAnswerArgs]) error {
	return w.s.AnswerCustomer(ctx, job.Args)
}

func (w *aiAnswerWorker) Timeout(*river.Job[AIAnswerArgs]) time.Duration { return aiSlotLease }

// AIDraftArgs writes the draft a member asked for.
type AIDraftArgs struct {
	WorkspaceID    uuid.UUID `json:"workspace_id" river:"unique"`
	RunID          uuid.UUID `json:"run_id" river:"unique"`
	ConversationID uuid.UUID `json:"conversation_id"`
	MemberID       uuid.UUID `json:"member_id"`
}

func (AIDraftArgs) Kind() string { return "ai_draft" }

// InsertOpts: a finished job does not count, so a request that stored no run can be made again.
func (AIDraftArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{Queue: jobs.AIQueue, MaxAttempts: aiJobAttempts, UniqueOpts: river.UniqueOpts{ByArgs: true, ByState: []rivertype.JobState{
		rivertype.JobStateAvailable, rivertype.JobStatePending, rivertype.JobStateRetryable, rivertype.JobStateRunning, rivertype.JobStateScheduled,
	}}}
}

type aiDraftWorker struct {
	river.WorkerDefaults[AIDraftArgs]
	s *Server
}

func (w *aiDraftWorker) Work(ctx context.Context, job *river.Job[AIDraftArgs]) error {
	return w.s.DraftForMember(ctx, job.Args)
}

func (w *aiDraftWorker) Timeout(*river.Job[AIDraftArgs]) time.Duration { return aiSlotLease }

// aiDraft is one draft to write: for the claimed message, or for the member who asked.
type aiDraft struct {
	workspaceID  uuid.UUID
	conversation uuid.UUID
	run          uuid.UUID
	message      uuid.UUID
	member       *uuid.UUID
	// sends: the agent handles the conversation, so its text goes to the customer without a member.
	sends bool
}

func (d aiDraft) purpose() aiPurpose {
	if d.sends {
		return aiForAnswer
	}
	return aiForDraft
}

func (s *Server) AnswerCustomer(ctx context.Context, a AIAnswerArgs) error {
	c, err := s.st.GetConversation(ctx, store.GetConversationParams{WorkspaceID: a.WorkspaceID, ID: a.ConversationID})
	if store.IsNotFound(err) {
		return nil
	}
	if err != nil {
		return err
	}
	return s.draftWithAI(ctx, aiDraft{workspaceID: a.WorkspaceID, conversation: a.ConversationID, run: newID(), message: a.MessageID, sends: aiHandles(c)})
}

func (s *Server) DraftForMember(ctx context.Context, a AIDraftArgs) error {
	return s.draftWithAI(ctx, aiDraft{workspaceID: a.WorkspaceID, conversation: a.ConversationID, run: a.RunID, member: &a.MemberID})
}

func (s *Server) draftWithAI(ctx context.Context, d aiDraft) error {
	if live, err := s.workspaceLive(ctx, d.workspaceID); err != nil || !live || s.ai.Off {
		return err
	}
	err := func() error {
		if _, _, err := s.aiDraftWanted(ctx, s.st.Queries, d, false); err != nil {
			return err
		}
		return s.inAISlot(ctx, d.workspaceID, d.purpose(), func(ctx context.Context) error { return s.writeAIDraft(ctx, d) })
	}()
	if d.sends && err != nil {
		return s.endWithoutAnswer(ctx, d, err)
	}
	var refused *apiError
	if errors.Is(err, errAISilent) || errors.As(err, &refused) {
		return nil
	}
	return err
}

// endWithoutAnswer passes the conversation to the team when a run that had to answer ended with nothing stored. A
// failure of our own is returned, so the job runs again; past the deadline the sweep hands over.
func (s *Server) endWithoutAnswer(ctx context.Context, d aiDraft, cause error) error {
	reason := oas.AiHandoverUnsure
	var refused *apiError
	if why, ok := aiReasonOf(cause); ok {
		reason = why
	} else if errors.Is(cause, errAINoKnowledge) {
		reason = oas.AiHandoverNotInSources
	} else if !errors.Is(cause, errAISilent) && !errors.As(cause, &refused) {
		return cause
	}
	return s.inTx(ctx, d.workspaceID, func(q *store.Queries, ev *eventBatch) error {
		if err := shareLockConversationContact(ctx, q, d.workspaceID, d.conversation); err != nil {
			return err
		}
		c, err := q.LockConversation(ctx, store.LockConversationParams{WorkspaceID: d.workspaceID, ID: d.conversation})
		if store.IsNotFound(err) || err == nil && !d.claims(c) {
			return nil
		}
		if err != nil {
			return err
		}
		finished, err := q.HasAiRun(ctx, store.HasAiRunParams{WorkspaceID: d.workspaceID, MessageID: d.message, Purpose: string(d.purpose())})
		if err != nil || finished {
			return err
		}
		if _, err = s.handOver(ctx, q, ev, c, reason, ""); err != nil {
			return err
		}
		if _, ok := errors.AsType[aiMailDraft](cause); ok {
			ev.aiClaims = append(ev.aiClaims, aiClaim{conversation: c.ID, message: d.message})
		}
		return nil
	})
}

// claims says whether the conversation still has the run's message claimed, and for the same end: a draft or an answer.
func (d aiDraft) claims(c store.Conversation) bool {
	return c.AiMessageID != nil && *c.AiMessageID == d.message && aiHandles(c) == d.sends
}

// aiPrincipal is who a draft is written for: the member who asked, with the access they have now, or the agent.
func (s *Server) aiPrincipal(ctx context.Context, q *store.Queries, d aiDraft) (principal, error) {
	if d.member == nil {
		return principal{workspaceID: d.workspaceID, ai: true}, nil
	}
	m, err := q.GetMember(ctx, store.GetMemberParams{WorkspaceID: d.workspaceID, ID: *d.member})
	if store.IsNotFound(err) {
		return principal{}, errAISilent
	}
	return principal{workspaceID: d.workspaceID, memberID: m.ID, personID: m.PersonID, role: m.Role}, err
}

// aiDraftWanted reads the conversation through the gate and says whether the draft is still wanted: before the
// first call, before each one, and with the conversation locked before the draft is stored.
func (s *Server) aiDraftWanted(ctx context.Context, q *store.Queries, d aiDraft, lock bool) (store.Conversation, aiStanding, error) {
	var st aiStanding
	p, err := s.aiPrincipal(ctx, q, d)
	if err != nil {
		return store.Conversation{}, st, err
	}
	c, err := aiConversation(ctx, q, p, nil, d.conversation, lock)
	if err != nil {
		return c, st, err
	}
	if d.member != nil {
		if st, err = aiReady(ctx, q, c); err != nil {
			return c, st, err
		}
		if err := requireWrite(ctx, q, p, c.InboxID); err != nil {
			return c, st, err
		}
	} else {
		if !d.claims(c) || !d.sends && c.Status != string(oas.ConversationStatusOpen) {
			return c, st, errAISilent
		}
		if st, err = s.aiMayAnswer(ctx, q, c); err != nil {
			return c, st, err
		}
		if automatic := st.mode == oas.AiModeAutomatic; automatic != d.sends && (d.sends || !aiByMail(c)) {
			return c, st, aiKeepsOut(oas.AiHandoverTurnedOff)
		}
		if d.sends && (c.AiDeadline == nil || !s.now().Before(*c.AiDeadline)) {
			return c, st, aiStop(oas.AiHandoverProvider)
		}
		ids := []uuid.UUID{d.message}
		usable, err := q.CountUsableAiMessages(ctx, store.CountUsableAiMessagesParams{WorkspaceID: c.WorkspaceID, ConversationID: c.ID, Ids: ids})
		if err != nil {
			return c, st, err
		}
		answered, err := q.AiMessageAnswered(ctx, store.AiMessageAnsweredParams{WorkspaceID: c.WorkspaceID, ConversationID: c.ID, MessageID: d.message})
		if err != nil {
			return c, st, err
		}
		finished, err := q.HasAiRun(ctx, store.HasAiRunParams{WorkspaceID: c.WorkspaceID, MessageID: d.message, Purpose: string(d.purpose())})
		if err != nil {
			return c, st, err
		}
		if !d.sends && !finished {
			// What the agent refused to send is a draft already.
			if finished, err = q.HasAiRun(ctx, store.HasAiRunParams{WorkspaceID: c.WorkspaceID, MessageID: d.message, Purpose: string(aiForAnswer)}); err != nil {
				return c, st, err
			}
		}
		if usable == 0 || answered || finished {
			return c, st, errAISilent
		}
		if d.sends {
			if aiByMail(c) {
				err = s.aiMailStands(ctx, q, c, d.message)
			}
			return c, st, err
		}
	}
	drafts, err := q.ListPendingAiDrafts(ctx, store.ListPendingAiDraftsParams{WorkspaceID: c.WorkspaceID, ConversationID: c.ID})
	if err == nil && slices.ContainsFunc(drafts, func(r store.ListPendingAiDraftsRow) bool { return r.Edited }) {
		err = errAIDraftEdited
	}
	return c, st, err
}

// aiReady is what a member's request needs of the inbox's agent and the connection.
func aiReady(ctx context.Context, q *store.Queries, c store.Conversation) (aiStanding, error) {
	st := aiStanding{mode: oas.AiModeOff}
	var err error
	if st.inbox, err = q.GetInbox(ctx, store.GetInboxParams{WorkspaceID: c.WorkspaceID, ID: c.InboxID}); err != nil {
		return st, err
	}
	st.conn, err = q.GetAiConnection(ctx, c.WorkspaceID)
	if store.IsNotFound(err) {
		return st, errAINotConnected
	}
	if err != nil {
		return st, err
	}
	if st.conn.State == string(oas.AiConnectionFailing) {
		return st, errAIRefused
	}
	st.agent, err = q.GetAiInbox(ctx, store.GetAiInboxParams{WorkspaceID: c.WorkspaceID, InboxID: c.InboxID})
	if store.IsNotFound(err) {
		return st, errAINoKnowledge
	}
	return st, err
}

func (s *Server) writeAIDraft(ctx context.Context, d aiDraft) error {
	c, st, err := s.aiDraftWanted(ctx, s.st.Queries, d, false)
	if err != nil {
		return err
	}
	if c.ChannelID != nil && d.member != nil {
		ch, err := s.st.GetAiChannel(ctx, store.GetAiChannelParams{WorkspaceID: c.WorkspaceID, ChannelID: *c.ChannelID})
		if err != nil && !store.IsNotFound(err) {
			return err
		}
		if err == nil {
			st.mode = aiModeNow(ch, st.inbox, s.now())
		}
	}
	// Counted here and not on the stored runs, which leave out those a newer message overtook.
	if d.member == nil && !s.limits.allow(ctx, nil, "ai:contact:"+c.WorkspaceID.String()+":"+c.ContactID.String(), limitAIContact) {
		if d.sends {
			return aiStop(oas.AiHandoverLimit)
		}
		return nil
	}
	most := aiRunTimeout
	if d.sends {
		most = min(most, c.AiDeadline.Sub(s.now()))
		defer s.showAITyping(ctx, d, c, st.agent.Name)()
	}
	work, cancel := context.WithTimeout(ctx, most)
	defer cancel()
	for last := false; ; last = true {
		agent := st.agent
		run := aiRun{
			conn: st.conn, inbox: st.inbox, agent: st.agent, model: aiChoice(st.agent, st.conn), purpose: d.purpose(), customer: d.member == nil, teamToo: !d.sends, check: d.sends, mail: d.sends && aiByMail(c), conversation: c.ID,
			gate: func(ctx context.Context) error {
				now, read, err := s.aiDraftWanted(ctx, s.st.Queries, d, false)
				if err == nil && now.InboxID != c.InboxID {
					err = errAISilent
				}
				if err == nil {
					agent = read.agent
				}
				return err
			},
		}
		if d.sends {
			run.released = func(language string) bool { return s.aiReleased(st.conn, run.model, agent, language) }
		}
		var mail *uuid.UUID
		if run.mail {
			mail = &d.message
		}
		if run.turns, run.situation, err = s.aiTurnsOf(ctx, st.conn.Provider, st.inbox, c, mail); err != nil {
			return err
		}
		if d.sends && run.situation.cut {
			return aiStop(oas.AiHandoverUnsure)
		}
		if i := lastTeamTurn(run.turns); i >= 0 {
			if run.asked, err = s.st.AiAsked(ctx, store.AiAskedParams{WorkspaceID: c.WorkspaceID, MessageID: run.turns[i].id}); err != nil {
				return err
			}
		}
		res, err := s.answerAI(work, run)
		if err != nil && work.Err() != nil && ctx.Err() == nil {
			res.outcome, res.reason, res.text, err = oas.AiOutcomeHandOver, oas.AiHandoverProvider, "", nil
		}
		if why, ok := aiReasonOf(err); ok && d.sends && res.refused != "" {
			res.outcome, res.reason, res.text, err = oas.AiOutcomeHandOver, why, "", nil
		}
		if err != nil {
			return err
		}
		if res.stale && !last {
			if c, st.agent, err = s.aiAgain(ctx, d, st.inbox.ID); err != nil {
				return err
			}
			continue
		}
		if d.member == nil && res.reason == oas.AiHandoverBudget && len(res.steps) == 0 {
			if d.sends {
				return aiStop(oas.AiHandoverBudget)
			}
			return nil
		}
		changed, err := s.storeAIDraft(ctx, d, c, st, run, res, last)
		if err != nil || !changed {
			return err
		}
		if c, st.agent, err = s.aiAgain(ctx, d, st.inbox.ID); err != nil {
			return err
		}
	}
}

func lastTeamTurn(turns []aiTurn) int {
	for i := len(turns) - 1; i >= 0; i-- {
		if turns[i].team {
			return i
		}
	}
	return -1
}

func (s *Server) aiAgain(ctx context.Context, d aiDraft, inboxID uuid.UUID) (store.Conversation, store.AiInbox, error) {
	c, st, err := s.aiDraftWanted(ctx, s.st.Queries, d, false)
	if err == nil && c.InboxID != inboxID {
		err = errAISilent
	}
	return c, st.agent, err
}

// storeAIDraft writes the run and its draft in one transaction, when nothing it rests on changed since: the
// conversation still wants it, no message it read was redacted, and the knowledge it was given stands. changed says
// that the knowledge does not, or that the customer wrote more since a member asked, so the run starts over; the last
// one ends as unsure instead when the knowledge changed again.
func (s *Server) storeAIDraft(ctx context.Context, d aiDraft, read store.Conversation, st aiStanding, run aiRun, res aiResult, last bool) (changed bool, err error) {
	answered := run.turns[len(run.turns)-1].id
	if d.member == nil {
		answered = d.message
	}
	writes := res.outcome == oas.AiOutcomeAnswer || res.outcome == oas.AiOutcomeAsk
	var cards []oas.MessageCard
	err = s.inTx(ctx, d.workspaceID, func(q *store.Queries, ev *eventBatch) error {
		if d.sends {
			if err := shareLockConversationContact(ctx, q, d.workspaceID, d.conversation); err != nil {
				return err
			}
			if run.mail {
				if err := q.LockAiMail(ctx, store.LockAiMailParams{WorkspaceID: d.workspaceID, ContactID: read.ContactID}); err != nil {
					return err
				}
			}
		}
		// All before the conversation and in the order of whoever changes them: the connection with its key and budget,
		// the inbox, which the run's row needs, the agent with its knowledge, the channel's mode.
		if _, err := q.ShareLockAiConnection(ctx, d.workspaceID); err != nil && !store.IsNotFound(err) {
			return err
		}
		if _, err := q.ShareInboxPurpose(ctx, store.ShareInboxPurposeParams{WorkspaceID: d.workspaceID, ID: st.inbox.ID}); store.IsNotFound(err) {
			return errAISilent
		} else if err != nil {
			return err
		}
		if _, err := q.ShareLockAiInbox(ctx, store.ShareLockAiInboxParams{WorkspaceID: d.workspaceID, InboxID: st.inbox.ID}); store.IsNotFound(err) {
			return errAISilent
		} else if err != nil {
			return err
		}
		if read.ChannelID != nil {
			if err := q.ShareLockAiChannel(ctx, store.ShareLockAiChannelParams{WorkspaceID: d.workspaceID, ChannelID: *read.ChannelID}); err != nil {
				return err
			}
		}
		c, now, err := s.aiDraftWanted(ctx, q, d, true)
		if d.sends {
			var why oas.AiHandoverReason
			if why, err = s.aiWithheld(ctx, q, d, c, now, run, res, err); err == nil && why != "" && res.outcome != oas.AiOutcomeHandOver && (writes || !run.mail) {
				if writes {
					res.refused = res.text
				}
				res.outcome, res.reason, res.text, writes = oas.AiOutcomeHandOver, why, "", false
			}
		}
		if (errors.Is(err, errAISilent) || errors.Is(err, errAIRefused)) && res.reason == oas.AiHandoverProvider {
			// The refused key this run found has turned the connection failing.
			c, err = s.aiFailedRunWanted(ctx, q, d)
		}
		if err != nil {
			return err
		}
		if c.InboxID != st.inbox.ID || c.ID != read.ID || run.mail && c.ContactID != read.ContactID {
			return errAISilent
		}
		if err := aiTurnsStand(ctx, q, d.workspaceID, c.ID, run.turns); err != nil {
			return err
		}
		if d.member != nil {
			newest, err := q.ListAiTurns(ctx, store.ListAiTurnsParams{WorkspaceID: d.workspaceID, ConversationID: c.ID, Chars: 1, Lim: 1})
			if err != nil {
				return err
			}
			if len(newest) == 0 {
				return errAISilent
			}
			if newest[0].ID != answered {
				if changed = !last; changed {
					return nil
				}
				// The customer's newer message already has its own draft.
				finished, err := q.HasAiRun(ctx, store.HasAiRunParams{WorkspaceID: d.workspaceID, MessageID: newest[0].ID, Purpose: string(aiForDraft)})
				if err != nil {
					return err
				}
				if finished {
					return errAISilent
				}
			}
		}
		if writes || res.refused != "" {
			ok, err := aiKnowledgeStands(ctx, q, run, res)
			if err != nil {
				return err
			}
			if !ok {
				if changed = writes && !last; changed {
					return nil
				}
				if writes {
					res.outcome, res.reason, res.text, writes = oas.AiOutcomeHandOver, oas.AiHandoverUnsure, "", false
				}
				res.refused, res.sources = "", nil
			}
		}
		if d.sends && !res.heard {
			if res.language, err = aiLanguageOf(ctx, q, c, st.inbox); err != nil {
				return err
			}
		}
		var plan *emailPlan
		if run.mail && writes {
			if plan, err = s.planAIMail(ctx, q, c, d.message); err != nil {
				return err
			}
			if plan == nil {
				res.refused = res.text
				res.outcome, res.reason, res.text, writes = oas.AiOutcomeHandOver, oas.AiHandoverUnsure, "", false
			}
		}
		arg := aiRunRow(d, c, st, res)
		arg.MessageID, arg.CreatedAt = answered, s.now()
		n, err := q.CreateAiRun(ctx, arg)
		if err != nil || n == 0 {
			return err
		}
		if res.reason != oas.AiHandoverProvider && res.reason != oas.AiHandoverBudget {
			if err := discardAIDrafts(ctx, q, ev, c.ID, c, false); err != nil {
				return err
			}
		}
		if d.sends {
			cards, err = s.sendAIAnswer(ctx, q, ev, d, c, st.inbox, res, plan)
			return err
		}
		if !writes {
			return nil
		}
		return s.draftAIText(ctx, q, ev, d, c, res.text)
	})
	if err == nil {
		s.countHelpSent(ctx, d.workspaceID, st.inbox.ID, cards)
	}
	return changed && err == nil, err
}

// draftAIText keeps the text of a run as a draft for the team.
func (s *Server) draftAIText(ctx context.Context, q *store.Queries, ev *eventBatch, d aiDraft, c store.Conversation, text string) error {
	msg, err := s.writeAIText(ctx, q, d, c, store.CreateMessageParams{Body: text, Draft: true, CreatedAt: s.now()})
	if err != nil {
		return err
	}
	ev.conversation(realtime.DraftCreated, c, messageBody(msg, nil))
	return nil
}

// writeAIText stores a message of the agent as the reply of the run.
func (s *Server) writeAIText(ctx context.Context, q *store.Queries, d aiDraft, c store.Conversation, arg store.CreateMessageParams) (messageRow, error) {
	direction := string(oas.Out)
	arg.ID, arg.WorkspaceID, arg.ConversationID, arg.Kind, arg.Direction = newID(), d.workspaceID, c.ID, string(oas.MessageKindMessage), &direction
	arg.AuthorType, _, _ = authorFor(principal{workspaceID: d.workspaceID, ai: true})
	arg.AuthorAi = true
	msg, err := q.CreateMessage(ctx, arg)
	if err != nil {
		return messageRow(msg), err
	}
	return messageRow(msg), q.SetAiRunReply(ctx, store.SetAiRunReplyParams{WorkspaceID: d.workspaceID, ID: d.run, MessageID: msg.ID})
}

// aiFailedRunWanted lets a run whose own call made the connection fail be recorded, so the team reads why there is
// no draft.
func (s *Server) aiFailedRunWanted(ctx context.Context, q *store.Queries, d aiDraft) (store.Conversation, error) {
	p, err := s.aiPrincipal(ctx, q, d)
	if err != nil {
		return store.Conversation{}, err
	}
	c, err := aiConversation(ctx, q, p, nil, d.conversation, true)
	if err == nil && d.member == nil && !d.claims(c) {
		err = errAISilent
	}
	return c, err
}

// aiKnowledgeStands says whether every passage given is still there with the same text and audience and, when all
// of the knowledge was given for a text that goes out, whether the built text is still the current one. A change of the
// agent's settings drops the built text, but takes no withheld text from the team.
func aiKnowledgeStands(ctx context.Context, q *store.Queries, run aiRun, res aiResult) (bool, error) {
	ids := make([]uuid.UUID, len(res.given))
	for i, r := range res.given {
		ids[i] = r.ID
	}
	rows, err := q.ListAiPassageHashes(ctx, store.ListAiPassageHashesParams{WorkspaceID: run.inbox.WorkspaceID, InboxID: run.inbox.ID, Ids: ids})
	if err != nil {
		return false, err
	}
	stands := map[uuid.UUID]store.ListAiPassageHashesRow{}
	for _, r := range rows {
		stands[r.ID] = r
	}
	for _, r := range res.given {
		if now, ok := stands[r.ID]; !ok || now.Hash != r.Hash || now.Audience != r.Audience {
			return false, nil
		}
	}
	if !res.whole || res.text == "" {
		return true, nil
	}
	reach := aiReach{workspaceID: run.inbox.WorkspaceID, inboxID: run.inbox.ID, teamToo: run.teamToo}
	c, err := q.GetAiContext(ctx, store.GetAiContextParams{WorkspaceID: reach.workspaceID, InboxID: reach.inboxID, Audience: reach.audience(), Kind: aiContextWhole})
	if store.IsNotFound(err) {
		return false, nil
	}
	return err == nil && c.Hash == res.contextHash, err
}

func aiRunRow(d aiDraft, c store.Conversation, st aiStanding, res aiResult) store.CreateAiRunParams {
	arg := store.CreateAiRunParams{
		ID: d.run, WorkspaceID: d.workspaceID, ConversationID: c.ID, InboxID: c.InboxID, Purpose: string(d.purpose()), Requested: d.member != nil,
		RequestedByMemberID: d.member, Mode: string(st.mode), Outcome: string(res.outcome), Reason: nonEmpty(string(res.reason)), Language: res.language,
		PassageIds: []uuid.UUID{}, GivenIds: []uuid.UUID{}, ArticleIds: []uuid.UUID{}, DocumentIds: []uuid.UUID{}, PromptVersion: aiPromptVersion,
	}
	add := func(ids []uuid.UUID, id uuid.UUID) []uuid.UUID {
		if slices.Contains(ids, id) {
			return ids
		}
		return append(ids, id)
	}
	for _, r := range res.given {
		arg.PassageIds, arg.GivenIds = append(arg.PassageIds, r.ID), add(arg.GivenIds, aiSourceID(r))
	}
	for _, r := range res.sources {
		if r.ArticleID != nil {
			arg.ArticleIds = add(arg.ArticleIds, *r.ArticleID)
		} else {
			arg.DocumentIds = add(arg.DocumentIds, *r.DocumentID)
		}
		arg.TeamContent = arg.TeamContent || r.Audience == aiAudienceTeam
	}
	for _, step := range res.steps {
		arg.InputTokens += step.usage.Input
		arg.CacheReadTokens += step.usage.CacheRead
		arg.CacheWriteTokens += step.usage.CacheWrite
		arg.OutputTokens += step.usage.Output
		arg.CostMicros += step.micros
		arg.Ms += step.ms
		if arg.Model == nil || step.step == oas.AiStepAnswer {
			arg.Model = new(step.model)
		}
	}
	return arg
}

// discardAIDrafts deletes the agent's pending drafts of the locked conversation from, those somebody edited only when
// told, and announces it on c.
func discardAIDrafts(ctx context.Context, q *store.Queries, ev *eventBatch, from uuid.UUID, c store.Conversation, edited bool) error {
	drafts, err := q.ListPendingAiDrafts(ctx, store.ListPendingAiDraftsParams{WorkspaceID: c.WorkspaceID, ConversationID: from})
	if err != nil {
		return err
	}
	for _, r := range drafts {
		if r.Edited && !edited {
			continue
		}
		if err := discardAIDraft(ctx, q, ev, c, r.ID); err != nil {
			return err
		}
	}
	return nil
}

// discardAIDraft deletes a draft and announces it without its text.
func discardAIDraft(ctx context.Context, q *store.Queries, ev *eventBatch, c store.Conversation, id uuid.UUID) error {
	m, err := q.GetMessage(ctx, store.GetMessageParams{WorkspaceID: c.WorkspaceID, ID: id})
	if err != nil {
		return err
	}
	atts, err := q.ListAttachmentsOfMessage(ctx, store.ListAttachmentsOfMessageParams{WorkspaceID: c.WorkspaceID, MessageID: id})
	if err != nil {
		return err
	}
	if _, err := q.DeleteDraft(ctx, store.DeleteDraftParams{WorkspaceID: c.WorkspaceID, ID: id}); err != nil {
		return err
	}
	keys := make([]string, len(atts))
	for i, a := range atts {
		keys[i] = a.StorageKey
	}
	ev.deleteStored(c.WorkspaceID, keys)
	m.Body, m.Html, m.HelpCards, m.SignatureHtml, m.SignatureText = "", nil, nil, nil, nil
	ev.conversation(realtime.DraftDeleted, c, messageBody(messageRow(m), nil))
	return nil
}

// withdrawAISources treats the pending drafts whose run was given one of the articles or documents, which the caller
// takes away while it holds the inbox's agent: one nobody edited is discarded, an edited one is marked.
func (s *Server) withdrawAISources(ctx context.Context, q *store.Queries, ev *eventBatch, ws, inboxID uuid.UUID, ids []uuid.UUID) error {
	if len(ids) == 0 {
		return nil
	}
	rows, err := q.ListAiDraftsFromSources(ctx, store.ListAiDraftsFromSourcesParams{WorkspaceID: ws, InboxID: inboxID, Ids: ids})
	if err != nil {
		return err
	}
	for _, r := range rows {
		c, err := q.LockConversation(ctx, store.LockConversationParams{WorkspaceID: ws, ID: r.ConversationID})
		if store.IsNotFound(err) {
			continue
		}
		if err != nil {
			return err
		}
		pending, err := q.ListPendingAiDrafts(ctx, store.ListPendingAiDraftsParams{WorkspaceID: ws, ConversationID: c.ID})
		if err != nil {
			return err
		}
		i := slices.IndexFunc(pending, func(p store.ListPendingAiDraftsRow) bool { return p.ID == r.ID })
		if i < 0 {
			continue
		}
		if !pending[i].Edited {
			if err := discardAIDraft(ctx, q, ev, c, r.ID); err != nil {
				return err
			}
			continue
		}
		if err := q.MarkAiSourceWithdrawn(ctx, store.MarkAiSourceWithdrawnParams{WorkspaceID: ws, MessageID: r.ID, Now: s.now()}); err != nil {
			return err
		}
		m, err := q.GetMessage(ctx, store.GetMessageParams{WorkspaceID: ws, ID: r.ID})
		if err != nil {
			return err
		}
		atts, err := messageAttachments(ctx, q, ws, []uuid.UUID{r.ID})
		if err != nil {
			return err
		}
		ev.conversation(realtime.DraftUpdated, c, messageBody(messageRow(m), atts[r.ID]))
	}
	return nil
}

func (s *Server) RequestAiDraft(ctx context.Context, req oas.RequestAiDraftRequestObject) (oas.RequestAiDraftResponseObject, error) {
	p := principalFrom(ctx)
	c, err := aiConversation(ctx, s.st.Queries, p, nil, req.ConversationId, false)
	if err != nil {
		return nil, err
	}
	if err := requireWrite(ctx, s.st.Queries, p, c.InboxID); err != nil {
		return nil, err
	}
	st, err := aiReady(ctx, s.st.Queries, c)
	if err != nil {
		return nil, err
	}
	known, err := aiPassages(ctx, s.st.Queries, aiReach{workspaceID: c.WorkspaceID, inboxID: c.InboxID, teamToo: true}, aiSearch{})
	if err != nil {
		return nil, err
	}
	if len(known) == 0 {
		return nil, errAINoKnowledge
	}
	if spent, err := s.aiSpent(ctx, s.st.Queries, st.conn, false); err != nil {
		return nil, err
	} else if spent {
		return nil, errAIPaused
	}
	turns, _, err := s.aiTurnsOf(ctx, st.conn.Provider, st.inbox, c, nil)
	if err != nil {
		return nil, err
	}
	drafts, err := s.st.ListPendingAiDrafts(ctx, store.ListPendingAiDraftsParams{WorkspaceID: c.WorkspaceID, ConversationID: c.ID})
	if err != nil {
		return nil, err
	}
	if slices.ContainsFunc(drafts, func(r store.ListPendingAiDraftsRow) bool { return r.Edited }) {
		return nil, errAIDraftEdited
	}
	before, err := s.st.CountRequestedAiRuns(ctx, store.CountRequestedAiRunsParams{WorkspaceID: c.WorkspaceID, ConversationID: c.ID})
	if err != nil {
		return nil, err
	}
	run := aiRunID(c.ID, turns[len(turns)-1].id, before)
	for {
		// A split takes runs away, so the count can come to a number it had before.
		if _, err := s.st.GetAiRun(ctx, store.GetAiRunParams{WorkspaceID: c.WorkspaceID, ID: run}); store.IsNotFound(err) {
			break
		} else if err != nil {
			return nil, err
		}
		before++
		run = aiRunID(c.ID, turns[len(turns)-1].id, before)
	}
	if _, err := s.jobs.Insert(ctx, AIDraftArgs{WorkspaceID: c.WorkspaceID, RunID: run, ConversationID: c.ID, MemberID: p.memberID}, nil); err != nil {
		return nil, err
	}
	return oas.RequestAiDraft202JSONResponse{RunId: run}, nil
}

// aiRunID is the same for every request made until one of them has finished.
func aiRunID(conversation, message uuid.UUID, before int64) uuid.UUID {
	sum := sha256.Sum256(slices.Concat([]byte("ai-run:"), conversation[:], message[:], strconv.AppendInt(nil, before, 10)))
	id := uuid.UUID(sum[:16])
	id[6], id[8] = id[6]&0x0f|0x80, id[8]&0x3f|0x80
	return id
}

func (s *Server) aiRunsOut(ctx context.Context, p principal, rows []store.AiRun) ([]oas.AiRun, error) {
	titles, sees := map[uuid.UUID]string{}, map[uuid.UUID]bool{}
	if requireScope(p, oas.HelpRead) == nil {
		var ids []uuid.UUID
		for _, r := range rows {
			// A run stays with a conversation that moved, its sources are the inbox's it was written in.
			seen, asked := sees[r.InboxID]
			if !asked {
				var err error
				if seen, err = canSeeInbox(ctx, s.st.Queries, p, r.InboxID); err != nil {
					return nil, err
				}
				sees[r.InboxID] = seen
			}
			if !seen {
				continue
			}
			ids = append(append(ids, r.ArticleIds...), r.DocumentIds...)
		}
		if len(ids) > 0 {
			found, err := s.st.ListAiSourceTitles(ctx, store.ListAiSourceTitlesParams{WorkspaceID: p.workspaceID, Ids: ids})
			if err != nil {
				return nil, err
			}
			for _, t := range found {
				titles[t.ID] = t.Title
			}
		}
	}
	managing := memberSession(p) && requireManager(p) == nil
	out := make([]oas.AiRun, len(rows))
	for i, r := range rows {
		out[i] = oas.AiRun{
			Id: r.ID, ConversationId: r.ConversationID, MessageId: r.MessageID, Purpose: oas.AiRunPurpose(r.Purpose), RequestedByMemberId: r.RequestedByMemberID,
			Outcome: oas.AiOutcome(r.Outcome), Reason: (*oas.AiHandoverReason)(r.Reason), Language: r.Language, ReplyMessageId: r.ReplyMessageID,
			Sources: []oas.AiRunSource{}, UsesTeamContent: r.TeamContent, DraftEdited: r.DraftEditedAt != nil, SourceWithdrawn: r.SourceWithdrawnAt != nil,
			Model: r.Model, PromptVersion: r.PromptVersion, InputTokens: r.InputTokens, CacheReadTokens: r.CacheReadTokens, CacheWriteTokens: r.CacheWriteTokens,
			OutputTokens: r.OutputTokens, Ms: r.Ms, Verdict: (*oas.AiVerdict)(r.Verdict), VerdictByMemberId: r.VerdictByMemberID, CreatedAt: r.CreatedAt,
		}
		title := func(id uuid.UUID) *string {
			if !sees[r.InboxID] {
				return nil
			}
			return nonEmpty(titles[id])
		}
		for _, id := range r.ArticleIds {
			out[i].Sources = append(out[i].Sources, oas.AiRunSource{ArticleId: new(id), Title: title(id)})
		}
		for _, id := range r.DocumentIds {
			out[i].Sources = append(out[i].Sources, oas.AiRunSource{DocumentId: new(id), Title: title(id)})
		}
		if managing {
			out[i].CostUsd = new(float64(r.CostMicros) / aiMicros)
		}
	}
	return out, nil
}

func (s *Server) ListAiRuns(ctx context.Context, req oas.ListAiRunsRequestObject) (oas.ListAiRunsResponseObject, error) {
	p := principalFrom(ctx)
	lim, err := pageSize(req.Params.Limit)
	if err != nil {
		return nil, err
	}
	before, beforeID, err := decodeCursor(req.Params.Cursor)
	if err != nil {
		return nil, err
	}
	c, err := visibleConversation(ctx, s.st.Queries, p, req.ConversationId, false)
	if err != nil {
		return nil, err
	}
	rows, err := s.st.ListAiRuns(ctx, store.ListAiRunsParams{WorkspaceID: p.workspaceID, ConversationID: c.ID, Before: before, BeforeID: beforeID, Lim: lim + 1})
	if err != nil {
		return nil, err
	}
	out := oas.AiRunPage{}
	if len(rows) > int(lim) {
		rows = rows[:lim]
		last := rows[len(rows)-1]
		out.NextCursor = new(encodeCursor(last.CreatedAt, last.ID))
	}
	if out.Items, err = s.aiRunsOut(ctx, p, rows); err != nil {
		return nil, err
	}
	return oas.ListAiRuns200JSONResponse(out), nil
}

var errAIRunGone = problem(http.StatusNotFound, "not_found", "no such AI run")

func (s *Server) SetAiRunVerdict(ctx context.Context, req oas.SetAiRunVerdictRequestObject) (oas.SetAiRunVerdictResponseObject, error) {
	p := principalFrom(ctx)
	if !req.Body.Verdict.Valid() {
		return nil, errValidation("verdict must be right or wrong")
	}
	var r store.AiRun
	err := s.st.InTx(ctx, func(q *store.Queries) error {
		var err error
		if r, err = q.GetAiRun(ctx, store.GetAiRunParams{WorkspaceID: p.workspaceID, ID: req.RunId}); err != nil {
			return err
		}
		// Locked, so it cannot move to an inbox the member does not see before the verdict is written.
		if _, err := visibleConversation(ctx, q, p, r.ConversationID, true); err != nil {
			return err
		}
		r, err = q.SetAiRunVerdict(ctx, store.SetAiRunVerdictParams{
			WorkspaceID: p.workspaceID, ID: r.ID, ConversationID: r.ConversationID, Verdict: string(req.Body.Verdict), MemberID: p.memberID,
		})
		return err
	})
	if store.IsNotFound(err) || errors.Is(err, errConversationGone) {
		return nil, errAIRunGone
	}
	if err != nil {
		return nil, err
	}
	out, err := s.aiRunsOut(ctx, p, []store.AiRun{r})
	if err != nil {
		return nil, err
	}
	return oas.SetAiRunVerdict200JSONResponse(out[0]), nil
}

// CleanAIRuns deletes the runs older than 13 months; the daily totals stay.
func (s *Server) CleanAIRuns(ctx context.Context) error {
	ids, err := s.st.ListWorkspaceIDs(ctx)
	if err != nil {
		return err
	}
	before := s.now().AddDate(0, -aiRunsKept, 0)
	for _, ws := range ids {
		for {
			n, err := s.st.DeleteOldAiRuns(ctx, store.DeleteOldAiRunsParams{WorkspaceID: ws, Before: before, Lim: aiRunsBatch})
			if err != nil {
				return err
			}
			if n < aiRunsBatch {
				break
			}
		}
	}
	return nil
}
