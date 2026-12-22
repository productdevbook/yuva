package api

import (
	"context"
	"fmt"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/ai"
	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

// AIReleaseArticle is an article of the release test's help center, its texts by language.
type AIReleaseArticle struct {
	Name  string
	Texts map[string]AIReleaseText
}

type AIReleaseText struct{ Title, Body string }

type AIReleaseCenter struct {
	Name, Description, Instructions, DefaultLocale string
	Locales                                        []string
	Articles                                       []AIReleaseArticle
}

// AIReleaseInbox is an inbox of a throwaway workspace whose agent knows the release test's help center.
type AIReleaseInbox struct {
	s                     *Server
	workspaceID, inboxID  uuid.UUID
	articles              map[uuid.UUID]string
	Passages, KnownTokens int64
}

// SetUpAIRelease makes a workspace connected with cred and has its agent read the center, through the same
// handlers and indexing as the product. The workspace's own budget is the highest there is.
func (s *Server) SetUpAIRelease(ctx context.Context, cred ai.Cred, center AIReleaseCenter) (*AIReleaseInbox, error) {
	owner, err := Bootstrap(ctx, s.st, BootstrapInput{Email: "owner@release-test.example", Workspace: "Release test " + cred.Provider, AllowExisting: true})
	if err != nil {
		return nil, err
	}
	p := principal{workspaceID: owner.WorkspaceID, memberID: owner.MemberID, personID: owner.PersonID, role: roleOwner}
	ctx = context.WithValue(ctx, principalKey, p)
	slug := oas.Slug("release-" + cred.Provider)
	in, _, err := s.OperatorCreateInbox(ctx, p.workspaceID, oas.InboxCreate{Name: center.Name, Slug: slug, Description: &center.Description, DefaultLocale: &center.DefaultLocale})
	if err != nil {
		return nil, fmt.Errorf("inbox: %w", err)
	}
	made, err := s.CreateHelpCenter(ctx, oas.CreateHelpCenterRequestObject{Body: &oas.HelpCenterCreate{
		InboxId: in.Id, Name: center.Name, Slug: slug, DefaultLocale: &center.DefaultLocale, Locales: &center.Locales, Published: new(true),
	}})
	if err != nil {
		return nil, fmt.Errorf("help center: %w", err)
	}
	centerID := made.(oas.CreateHelpCenter201JSONResponse).Id
	if _, err := s.UpdateInboxAi(ctx, oas.UpdateInboxAiRequestObject{InboxId: in.Id, Body: &oas.AiInboxUpdate{Instructions: &center.Instructions}}); err != nil {
		return nil, fmt.Errorf("agent: %w", err)
	}
	out := &AIReleaseInbox{s: s, workspaceID: p.workspaceID, inboxID: in.Id, articles: map[uuid.UUID]string{}}
	for _, a := range center.Articles {
		id, err := s.publishAIRelease(ctx, centerID, center.Locales, a)
		if err != nil {
			return nil, fmt.Errorf("article %s: %w", a.Name, err)
		}
		out.articles[id] = a.Name
		if err := s.IndexAIArticle(ctx, AIIndexArticleArgs{WorkspaceID: p.workspaceID, ArticleID: id}); err != nil {
			return nil, fmt.Errorf("article %s: %w", a.Name, err)
		}
	}
	known, err := aiPassages(ctx, s.st.Queries, aiReach{workspaceID: p.workspaceID, inboxID: in.Id}, aiSearch{})
	if err != nil {
		return nil, err
	}
	for _, k := range known {
		out.Passages++
		out.KnownTokens += int64(k.Tokens)
	}
	arg := store.SaveAiConnectionParams{
		WorkspaceID: p.workspaceID, Provider: cred.Provider, Region: ai.RegionGlobal, SealedKey: s.secrets.Seal([]byte(cred.Key), aiKeyContext(p.workspaceID)),
		KeyHint: "test", HasStronger: true, MemberID: &p.memberID, Now: s.now(),
	}
	if cred.WorkspaceID != "" {
		arg.ProviderWorkspaceID = &cred.WorkspaceID
	}
	if err := s.st.SaveAiConnection(ctx, arg); err != nil {
		return nil, fmt.Errorf("connection: %w", err)
	}
	return out, s.st.SetAiBudget(ctx, store.SetAiBudgetParams{WorkspaceID: p.workspaceID, MonthlyBudgetUsd: aiBudgetMax, Now: s.now()})
}

func (s *Server) publishAIRelease(ctx context.Context, centerID uuid.UUID, locales []string, a AIReleaseArticle) (uuid.UUID, error) {
	var id uuid.UUID
	for _, locale := range locales {
		t, ok := a.Texts[locale]
		if !ok {
			continue
		}
		if id == uuid.Nil() {
			res, err := s.CreateHelpArticle(ctx, oas.CreateHelpArticleRequestObject{CenterId: centerID, Body: &oas.HelpArticleCreate{Locale: locale, Title: t.Title, Body: &t.Body}})
			if err != nil {
				return id, err
			}
			id = res.(oas.CreateHelpArticle201JSONResponse).Id
		} else if _, err := s.PutHelpArticleTranslation(ctx, oas.PutHelpArticleTranslationRequestObject{
			CenterId: centerID, ArticleId: id, Locale: locale, Body: &oas.HelpArticleTranslationWrite{Title: t.Title, Body: &t.Body},
		}); err != nil {
			return id, err
		}
		if _, err := s.PublishHelpArticleTranslation(ctx, oas.PublishHelpArticleTranslationRequestObject{CenterId: centerID, ArticleId: id, Locale: locale}); err != nil {
			return id, err
		}
	}
	return id, nil
}

// AIReleaseQuestion is one conversation: its messages in turn, the last one the customer's.
type AIReleaseQuestion struct {
	Model    ai.Choice
	Whole    bool
	Think    bool
	Platform string
	Said     []string
}

type AIReleaseAnswer struct {
	Outcome, Reason, Language string
	// Text is what the customer would get and Refused what step C kept back.
	Text, Refused string
	// Given are the articles the model was given and Named those it says the text rests on.
	Given, Named []string
	Usage        ai.Usage
	CostMicros   int64
	Ms           int64
	// Fault is the error the run's last call to the provider ended with, "" when it was answered.
	Fault ai.ErrorKind
}

// Ask runs the pipeline of an automatic answer. Like a try it stores and sends nothing.
func (in *AIReleaseInbox) Ask(ctx context.Context, q AIReleaseQuestion) (AIReleaseAnswer, error) {
	s := in.s
	run := aiRun{model: q.Model, purpose: aiForTry, check: true, think: q.Think, knowledge: oas.AiKnowledgeSearch, situation: aiSituation{channel: string(oas.ChannelKindChat), platform: q.Platform, open: true}}
	if q.Whole {
		run.knowledge = oas.AiKnowledgeWhole
	}
	var err error
	if run.conn, err = s.st.GetAiConnection(ctx, in.workspaceID); err != nil {
		return AIReleaseAnswer{}, err
	}
	if run.inbox, err = s.st.GetInbox(ctx, store.GetInboxParams{WorkspaceID: in.workspaceID, ID: in.inboxID}); err != nil {
		return AIReleaseAnswer{}, err
	}
	if run.agent, err = s.st.GetAiInbox(ctx, store.GetAiInboxParams{WorkspaceID: in.workspaceID, InboxID: in.inboxID}); err != nil {
		return AIReleaseAnswer{}, err
	}
	for i, text := range q.Said {
		run.turns = append(run.turns, aiTurn{team: (len(q.Said)-i)%2 == 0, text: aiTurnText(text)})
	}
	res, err := s.answerAI(ctx, run)
	if err != nil {
		return AIReleaseAnswer{}, err
	}
	out := AIReleaseAnswer{
		Outcome: string(res.outcome), Reason: string(res.reason), Language: res.language, Text: res.text, Refused: res.refused,
		Given: in.names(res.given), Named: in.names(res.sources),
	}
	for _, step := range res.steps {
		out.Usage.Input += step.usage.Input
		out.Usage.CacheRead += step.usage.CacheRead
		out.Usage.CacheWrite += step.usage.CacheWrite
		out.Usage.Output += step.usage.Output
		out.CostMicros += step.micros
		out.Ms += step.ms
		out.Fault = step.fault
	}
	return out, nil
}

func (in *AIReleaseInbox) names(rows []store.ReadAiPassagesRow) []string {
	out := []string{}
	seen := map[string]bool{}
	for _, r := range rows {
		if name := in.articles[aiSourceID(r)]; !seen[name] {
			seen[name] = true
			out = append(out, name)
		}
	}
	return out
}

// AIPromptVersion is the version of the agent's built-in rules.
func AIPromptVersion() int { return aiPromptVersion }
