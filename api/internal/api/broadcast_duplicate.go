package api

import (
	"context"
	"slices"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/mail/design"
	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

func (s *Server) DuplicateBroadcast(ctx context.Context, req oas.DuplicateBroadcastRequestObject) (oas.DuplicateBroadcastResponseObject, error) {
	p := principalFrom(ctx)
	var out store.Broadcast
	err := s.inTx(ctx, p.workspaceID, func(q *store.Queries, _ *eventBatch) error {
		src, err := visibleBroadcast(ctx, q, p, req.BroadcastId, false)
		if err != nil {
			return err
		}
		if err := s.requireBroadcastWriter(p); err != nil {
			return err
		}
		name := copyName(src.Name)
		if req.Body != nil && req.Body.Name != nil {
			if name, err = trimmed(*req.Body.Name, 1, 200, "name"); err != nil {
				return err
			}
		}
		if err := s.checkBroadcastLimit(ctx, q, p.workspaceID); err != nil {
			return err
		}
		out, err = s.copyBroadcast(ctx, q, p, src, name)
		return err
	})
	if err != nil {
		return nil, err
	}
	return oas.DuplicateBroadcast201JSONResponse(s.broadcastBody(out)), nil
}

func (s *Server) copyBroadcast(ctx context.Context, q *store.Queries, p principal, src store.Broadcast, name string) (store.Broadcast, error) {
	params := store.CreateBroadcastParams{
		ID: newID(), WorkspaceID: src.WorkspaceID, InboxID: src.InboxID, Name: name, Subject: src.Subject, Preheader: src.Preheader,
		Translations: src.Translations, ClickTracking: src.ClickTracking, Utm: src.Utm, UtmCampaign: src.UtmCampaign, CreatedBy: p.memberRef(),
		PacePerHour: src.PacePerHour, PacePerDay: src.PacePerDay, PacePerMonth: src.PacePerMonth, Timezone: src.Timezone,
		SendWindowStart: src.SendWindowStart, SendWindowEnd: src.SendWindowEnd, Kind: src.Kind, Trigger: src.Trigger,
		DelayMinutes: src.DelayMinutes, Basis: src.Basis, Now: s.now(),
	}
	if src.UtmCampaign == campaignOf(src.Name, src.ID) {
		params.UtmCampaign = campaignOf(name, params.ID)
	}
	if src.ChannelID != nil {
		switch err := s.broadcastChannel(ctx, q, src.WorkspaceID, src.InboxID, *src.ChannelID); err {
		case nil:
			params.ChannelID = src.ChannelID
		case errEmailChannelRequired:
		default:
			return store.Broadcast{}, err
		}
	}
	if src.GoalID != nil {
		switch _, _, err := s.readableGoal(ctx, q, p, *src.GoalID); err {
		case nil:
			params.GoalID = src.GoalID
		case errGoalNotFound:
		default:
			return store.Broadcast{}, err
		}
	}
	aud := parseAudience(src.Audience)
	lists, err := q.ListMailingListsByIDs(ctx, store.ListMailingListsByIDsParams{WorkspaceID: src.WorkspaceID, Ids: aud.ListIDs})
	if err != nil {
		return store.Broadcast{}, err
	}
	aud.ListIDs = slices.DeleteFunc(aud.ListIDs, func(id uuid.UUID) bool {
		return !slices.ContainsFunc(lists, func(l store.MailingList) bool {
			return l.ID == id && l.InboxID == src.InboxID && l.Kind != listKindStatus
		})
	})
	params.Audience = audienceJSON(aud)
	if params.DesignID, err = s.copyBroadcastDesign(ctx, q, p, src, name); err != nil {
		return store.Broadcast{}, err
	}
	return q.CreateBroadcast(ctx, params)
}

func (s *Server) copyBroadcastDesign(ctx context.Context, q *store.Queries, p principal, src store.Broadcast, name string) (*uuid.UUID, error) {
	current := src
	if src.Kind == bcTriggered && src.State == bcPaused && src.DesignID != nil {
		current.Document = nil
	}
	doc, row, err := s.broadcastDocument(ctx, q, current)
	if err == nil && doc == nil && src.Document != nil {
		doc, row, err = s.broadcastDocument(ctx, q, src)
	}
	if err != nil || doc == nil {
		return nil, err
	}
	params := store.CreateEmailDesignParams{
		ID: newID(), WorkspaceID: src.WorkspaceID, InboxID: &src.InboxID, Name: name, Document: design.Marshal(*doc),
		MemberID: p.memberRef(), Now: s.now(),
	}
	if row != nil {
		params.TemplateSlug = row.TemplateSlug
	}
	made, err := q.CreateEmailDesign(ctx, params)
	if err != nil {
		return nil, err
	}
	return &made.ID, s.snapshotDesign(ctx, q, p, made, "autosave", true)
}
