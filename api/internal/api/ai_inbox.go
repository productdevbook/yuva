package api

import (
	"context"
	"encoding/json"
	"maps"
	"net/http"
	"strings"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

const (
	aiAgentName       = "AI agent"
	aiInstructionsMax = 4000
	aiHandoverMax     = 500
)

var errAISupportOnly = problem(http.StatusConflict, "purpose_mismatch", "the AI agent works in support inboxes only")

func aiPlain(v string, least, most int, field string) (string, error) {
	v, err := trimmed(v, least, most, field)
	if err == nil && strings.ContainsRune(v, 0) {
		err = errValidation(field + " must be plain text")
	}
	return v, err
}

func aiSupportInbox(ctx context.Context, q *store.Queries, p principal, id uuid.UUID) (store.Inbox, error) {
	in, err := visibleInbox(ctx, q, p, id)
	if err == nil && in.Purpose == purposeMail {
		err = errAISupportOnly
	}
	return in, err
}

// setUpAI locks the agent of in, made with the defaults when there is none; what the help center has is then
// read in the background.
func (s *Server) setUpAI(ctx context.Context, q *store.Queries, ev *eventBatch, in store.Inbox) (store.AiInbox, error) {
	// The share lock keeps the inbox from becoming a mail inbox meanwhile.
	purpose, err := q.ShareInboxPurpose(ctx, store.ShareInboxPurposeParams{WorkspaceID: in.WorkspaceID, ID: in.ID})
	if store.IsNotFound(err) {
		return store.AiInbox{}, errInboxGone
	}
	if err != nil {
		return store.AiInbox{}, err
	}
	if purpose == purposeMail {
		return store.AiInbox{}, errAISupportOnly
	}
	made, err := q.CreateAiInbox(ctx, store.CreateAiInboxParams{WorkspaceID: in.WorkspaceID, InboxID: in.ID, Now: s.now()})
	if err != nil {
		return store.AiInbox{}, err
	}
	if made > 0 {
		ev.job(AIIndexInboxArgs{WorkspaceID: in.WorkspaceID, InboxID: in.ID}, nil)
	}
	return q.LockAiInbox(ctx, store.LockAiInboxParams{WorkspaceID: in.WorkspaceID, InboxID: in.ID})
}

func (s *Server) aiInboxOut(ctx context.Context, q *store.Queries, p principal, inboxID uuid.UUID) (oas.AiInbox, error) {
	out := oas.AiInbox{
		InboxId: inboxID, Name: aiAgentName, Model: oas.AiModelEconomy, HandoverTranslations: map[string]string{}, UseHelpCenter: true,
	}
	a, err := q.GetAiInbox(ctx, store.GetAiInboxParams{WorkspaceID: p.workspaceID, InboxID: inboxID})
	if store.IsNotFound(err) {
		return out, nil
	}
	if err != nil {
		return out, err
	}
	out.SetUp, out.Name, out.Instructions, out.Model = true, a.Name, a.Instructions, oas.AiModelChoice(a.Model)
	out.HandoverText, out.PrivacyUrl, out.AskConsent = a.HandoverText, a.PrivacyUrl, a.AskConsent
	out.OtherLanguages, out.UseHelpCenter = a.OtherLanguages, a.UseHelpCenter
	if err := json.Unmarshal(a.HandoverTranslations, &out.HandoverTranslations); err != nil {
		return out, err
	}
	documents, err := q.CountAiDocuments(ctx, store.CountAiDocumentsParams{WorkspaceID: p.workspaceID, InboxID: inboxID})
	if err != nil {
		return out, err
	}
	known, err := aiPassages(ctx, q, aiReach{workspaceID: p.workspaceID, inboxID: inboxID, teamToo: true}, aiSearch{})
	if err != nil {
		return out, err
	}
	articles := map[uuid.UUID]bool{}
	for _, k := range known {
		if k.ArticleID != nil {
			articles[*k.ArticleID] = true
		}
		if k.Audience == string(oas.AiAudienceCustomers) {
			out.Knowledge.CustomerPassages++
			out.Knowledge.CustomerTokens += int64(k.Tokens)
		}
	}
	out.Knowledge.Documents, out.Knowledge.Articles, out.Knowledge.Passages = int32(documents), int32(len(articles)), int32(len(known))
	return out, nil
}

func (s *Server) GetInboxAi(ctx context.Context, req oas.GetInboxAiRequestObject) (oas.GetInboxAiResponseObject, error) {
	p := principalFrom(ctx)
	in, err := aiSupportInbox(ctx, s.st.Queries, p, req.InboxId)
	if err != nil {
		return nil, err
	}
	out, err := s.aiInboxOut(ctx, s.st.Queries, p, in.ID)
	if err != nil {
		return nil, err
	}
	return oas.GetInboxAi200JSONResponse(out), nil
}

// aiInboxFields checks b and gives the agent with it applied, and the names of the fields that differ.
func aiInboxFields(cur store.AiInbox, b *oas.AiInboxUpdate) (store.AiInbox, []string, error) {
	next := cur
	changed := []string{}
	mark := func(field string, differs bool) {
		if differs {
			changed = append(changed, field)
		}
	}
	var err error
	if b.Name != nil {
		if next.Name, err = aiPlain(*b.Name, 1, 40, "name"); err != nil {
			return cur, nil, err
		}
		mark("name", next.Name != cur.Name)
	}
	if b.Model != nil {
		if !b.Model.Valid() {
			return cur, nil, errValidation("model must be economy or stronger")
		}
		next.Model = string(*b.Model)
		mark("model", next.Model != cur.Model)
	}
	if b.Instructions != nil {
		if next.Instructions, err = aiPlain(*b.Instructions, 0, aiInstructionsMax, "instructions"); err != nil {
			return cur, nil, err
		}
		mark("instructions", next.Instructions != cur.Instructions)
	}
	if b.HandoverText != nil {
		if next.HandoverText, err = aiPlain(*b.HandoverText, 0, aiHandoverMax, "handover_text"); err != nil {
			return cur, nil, err
		}
		mark("handover_text", next.HandoverText != cur.HandoverText)
	}
	if b.HandoverTranslations != nil {
		texts, err := textsByLanguage("handover_translations", *b.HandoverTranslations)
		if err != nil {
			return cur, nil, err
		}
		stored := map[string]string{}
		if err := json.Unmarshal(cur.HandoverTranslations, &stored); err != nil {
			return cur, nil, err
		}
		next.HandoverTranslations = mustJSON(texts)
		mark("handover_translations", !maps.Equal(texts, stored))
	}
	if next.PrivacyUrl, err = statusLink(nullableLink(b.PrivacyUrl, cur.PrivacyUrl), "privacy_url", "https"); err != nil {
		return cur, nil, err
	}
	mark("privacy_url", !equalPtr(next.PrivacyUrl, cur.PrivacyUrl))
	next.AskConsent = boolOr(b.AskConsent, cur.AskConsent)
	mark("ask_consent", next.AskConsent != cur.AskConsent)
	next.OtherLanguages = boolOr(b.OtherLanguages, cur.OtherLanguages)
	mark("other_languages", next.OtherLanguages != cur.OtherLanguages)
	next.UseHelpCenter = boolOr(b.UseHelpCenter, cur.UseHelpCenter)
	mark("use_help_center", next.UseHelpCenter != cur.UseHelpCenter)
	return next, changed, nil
}

func (s *Server) UpdateInboxAi(ctx context.Context, req oas.UpdateInboxAiRequestObject) (oas.UpdateInboxAiResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManagerOrKey(p); err != nil {
		return nil, err
	}
	b := req.Body
	if !memberSession(p) && (b.Instructions != nil || b.HandoverText != nil || b.HandoverTranslations != nil || b.PrivacyUrl.IsSpecified() ||
		b.AskConsent != nil || b.OtherLanguages != nil) {
		return nil, errMemberSessionRequired
	}
	var out oas.AiInbox
	err := s.inTx(ctx, p.workspaceID, func(q *store.Queries, ev *eventBatch) error {
		in, err := visibleInbox(ctx, q, p, req.InboxId)
		if err != nil {
			return err
		}
		cur, err := s.setUpAI(ctx, q, ev, in)
		if err != nil {
			return err
		}
		next, changed, err := aiInboxFields(cur, b)
		if err != nil {
			return err
		}
		if len(changed) > 0 {
			if _, err := q.UpdateAiInbox(ctx, store.UpdateAiInboxParams{
				WorkspaceID: cur.WorkspaceID, InboxID: cur.InboxID, Name: next.Name, Instructions: next.Instructions, Model: next.Model,
				HandoverText: next.HandoverText, HandoverTranslations: next.HandoverTranslations, PrivacyUrl: next.PrivacyUrl,
				AskConsent: next.AskConsent, OtherLanguages: next.OtherLanguages, UseHelpCenter: next.UseHelpCenter, Now: s.now(),
			}); err != nil {
				return err
			}
			if err := q.DeleteAiContexts(ctx, store.DeleteAiContextsParams{WorkspaceID: cur.WorkspaceID, InboxID: cur.InboxID}); err != nil {
				return err
			}
			if err := s.audit(ctx, q, p, oas.AuditAiSettingsChanged, oas.AuditTargetInbox, cur.InboxID, auditDetails{"fields": changed}); err != nil {
				return err
			}
		}
		switch {
		case next.UseHelpCenter && !cur.UseHelpCenter:
			ev.job(AIIndexInboxArgs{WorkspaceID: cur.WorkspaceID, InboxID: cur.InboxID}, nil)
		case !next.UseHelpCenter && cur.UseHelpCenter:
			if err := q.DeleteAiArticlePassages(ctx, store.DeleteAiArticlePassagesParams{WorkspaceID: cur.WorkspaceID, InboxID: cur.InboxID}); err != nil {
				return err
			}
		}
		out, err = s.aiInboxOut(ctx, q, p, cur.InboxID)
		return err
	})
	if err != nil {
		return nil, err
	}
	return oas.UpdateInboxAi200JSONResponse(out), nil
}
