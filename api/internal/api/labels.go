package api

import (
	"context"
	"net/http"
	"slices"
	"strings"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

const defaultLabelColor = "#6b7280"

var (
	errLabelTaken    = problem(http.StatusConflict, "label_taken", "another label has this name")
	errShortcutTaken = problem(http.StatusConflict, "shortcut_taken", "another canned reply has this shortcut")
)

func labelBody(l store.Label) oas.Label {
	return oas.Label{Id: l.ID, Name: l.Name, Color: l.Color, Description: l.Description, CreatedAt: l.CreatedAt}
}

func labelDescription(d string) (string, error) {
	d = strings.TrimSpace(d)
	if len([]rune(d)) > 500 {
		return "", errValidation("description must be at most 500 characters")
	}
	return d, nil
}

func labelColor(c string) (string, error) {
	if !colorPattern.MatchString(c) {
		return "", errValidation("color must be #rrggbb")
	}
	return strings.ToLower(c), nil
}

func (s *Server) ListLabels(ctx context.Context, _ oas.ListLabelsRequestObject) (oas.ListLabelsResponseObject, error) {
	rows, err := s.st.ListLabels(ctx, principalFrom(ctx).workspaceID)
	if err != nil {
		return nil, err
	}
	out := oas.ListLabels200JSONResponse{Items: make([]oas.Label, len(rows))}
	for i, r := range rows {
		out.Items[i] = labelBody(r)
	}
	return out, nil
}

func (s *Server) CreateLabel(ctx context.Context, req oas.CreateLabelRequestObject) (oas.CreateLabelResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManagerOrKey(p); err != nil {
		return nil, err
	}
	name, err := trimmed(req.Body.Name, 1, 64, "name")
	if err != nil {
		return nil, err
	}
	color := defaultLabelColor
	if req.Body.Color != nil {
		if color, err = labelColor(*req.Body.Color); err != nil {
			return nil, err
		}
	}
	description := ""
	if req.Body.Description != nil {
		if description, err = labelDescription(*req.Body.Description); err != nil {
			return nil, err
		}
	}
	l, err := s.st.CreateLabel(ctx, store.CreateLabelParams{ID: newID(), WorkspaceID: p.workspaceID, Name: name, Color: color, Description: description, Now: s.now()})
	if store.IsUniqueViolation(err) {
		return nil, errLabelTaken
	}
	if err != nil {
		return nil, err
	}
	return oas.CreateLabel201JSONResponse(labelBody(l)), nil
}

func (s *Server) UpdateLabel(ctx context.Context, req oas.UpdateLabelRequestObject) (oas.UpdateLabelResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManagerOrKey(p); err != nil {
		return nil, err
	}
	cur, err := s.st.GetLabel(ctx, store.GetLabelParams{WorkspaceID: p.workspaceID, ID: req.LabelId})
	if store.IsNotFound(err) {
		return nil, errLabelGone
	}
	if err != nil {
		return nil, err
	}
	if req.Body.Name != nil {
		if cur.Name, err = trimmed(*req.Body.Name, 1, 64, "name"); err != nil {
			return nil, err
		}
	}
	if req.Body.Color != nil {
		if cur.Color, err = labelColor(*req.Body.Color); err != nil {
			return nil, err
		}
	}
	if req.Body.Description != nil {
		if cur.Description, err = labelDescription(*req.Body.Description); err != nil {
			return nil, err
		}
	}
	l, err := s.st.UpdateLabel(ctx, store.UpdateLabelParams{WorkspaceID: p.workspaceID, ID: cur.ID, Name: cur.Name, Color: cur.Color, Description: cur.Description})
	if store.IsUniqueViolation(err) {
		return nil, errLabelTaken
	}
	if store.IsNotFound(err) {
		return nil, errLabelGone
	}
	if err != nil {
		return nil, err
	}
	return oas.UpdateLabel200JSONResponse(labelBody(l)), nil
}

func (s *Server) DeleteLabel(ctx context.Context, req oas.DeleteLabelRequestObject) (oas.DeleteLabelResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManagerOrKey(p); err != nil {
		return nil, err
	}
	err := s.inTx(ctx, p.workspaceID, func(q *store.Queries, ev *eventBatch) error {
		driven, err := slaConversationsOf(ctx, q, p.workspaceID, func(sp store.SlaPolicy) bool { return slices.Contains(sp.LabelIds, req.LabelId) })
		if err != nil {
			return err
		}
		if err := lockSLAConversations(ctx, q, p.workspaceID, driven); err != nil {
			return err
		}
		n, err := q.DeleteLabel(ctx, store.DeleteLabelParams{WorkspaceID: p.workspaceID, ID: req.LabelId})
		if err != nil {
			return err
		}
		if n == 0 {
			return errLabelGone
		}
		if err := q.StripLabelFromSLAPolicies(ctx, store.StripLabelFromSLAPoliciesParams{WorkspaceID: p.workspaceID, LabelID: req.LabelId, Now: s.now()}); err != nil {
			return err
		}
		if err := s.syncSLAConversations(ctx, q, ev, p.workspaceID, driven); err != nil {
			return err
		}
		if err := q.StripLabelFromMacros(ctx, store.StripLabelFromMacrosParams{WorkspaceID: p.workspaceID, LabelID: req.LabelId.String()}); err != nil {
			return err
		}
		return q.StripLabelFromSavedViews(ctx, store.StripLabelFromSavedViewsParams{WorkspaceID: p.workspaceID, LabelID: req.LabelId.String()})
	})
	if err != nil {
		return nil, err
	}
	return oas.DeleteLabel204Response{}, nil
}

func cannedBody(c store.CannedReply, seen map[uuid.UUID]bool, files []oas.SavedFile) oas.CannedReply {
	out := oas.CannedReply{
		Id: c.ID, Shortcut: c.Shortcut, Title: c.Title, Body: c.Body, InboxIds: scopeBody(c.InboxIds, seen), Variables: usedVariables(c.Body), Files: files,
		CreatedAt: c.CreatedAt, UpdatedAt: c.UpdatedAt,
	}
	if c.SavedByKind != nil {
		out.SavedBy = &oas.AutomationRuleAuthor{Type: oas.AutomationRuleAuthorType(*c.SavedByKind), MemberId: c.SavedByMemberID, ApiKeyId: c.SavedByApiKeyID}
	}
	return out
}

func validCanned(c *store.CannedReply) error {
	if err := validSlug(c.Shortcut, "shortcut"); err != nil {
		return err
	}
	var err error
	if c.Title, err = trimmed(c.Title, 1, 200, "title"); err != nil {
		return err
	}
	if strings.TrimSpace(c.Body) == "" || len([]rune(c.Body)) > maxMessageBodyRunes {
		return errValidation("body must be 1 to 65536 characters")
	}
	return nil
}

func (s *Server) ListCannedReplies(ctx context.Context, req oas.ListCannedRepliesRequestObject) (oas.ListCannedRepliesResponseObject, error) {
	p := principalFrom(ctx)
	rows, err := s.st.ListCannedReplies(ctx, p.workspaceID)
	if err != nil {
		return nil, err
	}
	seen, err := seenInboxes(ctx, s.st.Queries, p)
	if err != nil {
		return nil, err
	}
	ids := make([]uuid.UUID, len(rows))
	for i, r := range rows {
		ids[i] = r.ID
	}
	files, err := savedFilesOf(ctx, s.st.Queries, p.workspaceID, ids...)
	if err != nil {
		return nil, err
	}
	out := oas.ListCannedReplies200JSONResponse{Items: []oas.CannedReply{}}
	for _, r := range rows {
		if scopeVisible(r.InboxIds, seen, req.Params.InboxId) {
			out.Items = append(out.Items, cannedBody(r, seen, files[r.ID]))
		}
	}
	return out, nil
}

// cannedFor is a canned reply the caller sees.
func (s *Server) cannedFor(ctx context.Context, q *store.Queries, p principal, id uuid.UUID) (store.CannedReply, map[uuid.UUID]bool, error) {
	c, err := q.GetCannedReply(ctx, store.GetCannedReplyParams{WorkspaceID: p.workspaceID, ID: id})
	if store.IsNotFound(err) {
		return c, nil, errCannedReplyGone
	}
	if err != nil {
		return c, nil, err
	}
	seen, err := seenInboxes(ctx, q, p)
	if err != nil {
		return c, nil, err
	}
	if !scopeVisible(c.InboxIds, seen, nil) {
		return c, nil, errCannedReplyGone
	}
	return c, seen, nil
}

func (s *Server) CreateCannedReply(ctx context.Context, req oas.CreateCannedReplyRequestObject) (oas.CreateCannedReplyResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManagerOrKey(p); err != nil {
		return nil, err
	}
	c := store.CannedReply{Shortcut: req.Body.Shortcut, Title: req.Body.Title, Body: req.Body.Body}
	if err := validCanned(&c); err != nil {
		return nil, err
	}
	if err := checkVariables(c.Body, "body"); err != nil {
		return nil, err
	}
	kind, member, key := savedBy(p)
	var out store.CannedReply
	var seen map[uuid.UUID]bool
	err := s.st.InTx(ctx, func(q *store.Queries) error {
		ids := []uuid.UUID{}
		if req.Body.InboxIds != nil {
			var err error
			if ids, err = scopedInboxes(ctx, q, p, *req.Body.InboxIds, nil); err != nil {
				return err
			}
		}
		var err error
		if seen, err = seenInboxes(ctx, q, p); err != nil {
			return err
		}
		out, err = q.CreateCannedReply(ctx, store.CreateCannedReplyParams{
			ID: newID(), WorkspaceID: p.workspaceID, Shortcut: c.Shortcut, Title: c.Title, Body: c.Body, InboxIds: ids, Now: s.now(),
			SavedByKind: &kind, SavedByMemberID: member, SavedByApiKeyID: key,
		})
		return err
	})
	if store.IsUniqueViolation(err) {
		return nil, errShortcutTaken
	}
	if err != nil {
		return nil, err
	}
	return oas.CreateCannedReply201JSONResponse(cannedBody(out, seen, []oas.SavedFile{})), nil
}

// refuseDraftsOnlyCanned keeps a drafts-only grant from changing what a send_reply rule sends.
func (s *Server) refuseDraftsOnlyCanned(ctx context.Context, p principal, id uuid.UUID) error {
	if !p.draftsOnly {
		return nil
	}
	used, err := s.st.CannedReplySentByRule(ctx, store.CannedReplySentByRuleParams{WorkspaceID: p.workspaceID, CannedReplyID: id})
	if err != nil {
		return err
	}
	if used {
		return errDraftsOnly
	}
	return nil
}

func (s *Server) UpdateCannedReply(ctx context.Context, req oas.UpdateCannedReplyRequestObject) (oas.UpdateCannedReplyResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManagerOrKey(p); err != nil {
		return nil, err
	}
	if _, _, err := s.cannedFor(ctx, s.st.Queries, p, req.CannedReplyId); err != nil {
		return nil, err
	}
	if err := s.refuseDraftsOnlyCanned(ctx, p, req.CannedReplyId); err != nil {
		return nil, err
	}
	var out store.CannedReply
	var seen map[uuid.UUID]bool
	var files map[uuid.UUID][]oas.SavedFile
	err := s.st.InTx(ctx, func(q *store.Queries) error {
		var inboxIDs []uuid.UUID
		if req.Body.InboxIds != nil {
			ids, err := scopedInboxes(ctx, q, p, *req.Body.InboxIds, nil)
			if err != nil {
				return err
			}
			inboxIDs = ids
		}
		if _, err := q.LockCannedReply(ctx, store.LockCannedReplyParams{WorkspaceID: p.workspaceID, ID: req.CannedReplyId}); err != nil {
			return err
		}
		c, sees, err := s.cannedFor(ctx, q, p, req.CannedReplyId)
		if err != nil {
			return err
		}
		seen = sees
		if inboxIDs != nil {
			if inboxIDs, err = keepUnseen(inboxIDs, c.InboxIds, seen); err != nil {
				return err
			}
		}
		before := c.Body
		if req.Body.Shortcut != nil {
			c.Shortcut = *req.Body.Shortcut
		}
		if req.Body.Title != nil {
			c.Title = *req.Body.Title
		}
		if req.Body.Body != nil {
			c.Body = *req.Body.Body
		}
		if err := validCanned(&c); err != nil {
			return err
		}
		if req.Body.Body != nil {
			if err := checkVariables(c.Body, "body"); err != nil {
				return err
			}
		}
		arg := store.UpdateCannedReplyParams{
			WorkspaceID: p.workspaceID, ID: c.ID, Shortcut: c.Shortcut, Title: c.Title, Body: c.Body, InboxIds: inboxIDs, Now: s.now(),
		}
		if c.Body != before {
			kind, member, key := savedBy(p)
			arg.Resaved, arg.SavedByKind, arg.SavedByMemberID, arg.SavedByApiKeyID = true, &kind, member, key
		}
		if out, err = q.UpdateCannedReply(ctx, arg); err != nil {
			return err
		}
		files, err = savedFilesOf(ctx, q, p.workspaceID, out.ID)
		return err
	})
	if store.IsUniqueViolation(err) {
		return nil, errShortcutTaken
	}
	if store.IsNotFound(err) {
		return nil, errCannedReplyGone
	}
	if err != nil {
		return nil, err
	}
	return oas.UpdateCannedReply200JSONResponse(cannedBody(out, seen, files[out.ID])), nil
}

func (s *Server) DeleteCannedReply(ctx context.Context, req oas.DeleteCannedReplyRequestObject) (oas.DeleteCannedReplyResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManagerOrKey(p); err != nil {
		return nil, err
	}
	if _, _, err := s.cannedFor(ctx, s.st.Queries, p, req.CannedReplyId); err != nil {
		return nil, err
	}
	if err := s.refuseDraftsOnlyCanned(ctx, p, req.CannedReplyId); err != nil {
		return nil, err
	}
	err := s.inTx(ctx, p.workspaceID, func(q *store.Queries, events *eventBatch) error {
		_, err := q.LockCannedReply(ctx, store.LockCannedReplyParams{WorkspaceID: p.workspaceID, ID: req.CannedReplyId})
		if store.IsNotFound(err) {
			return errCannedReplyGone
		}
		if err != nil {
			return err
		}
		if _, _, err := s.cannedFor(ctx, q, p, req.CannedReplyId); err != nil {
			return err
		}
		keys, err := q.DeleteSavedFilesOf(ctx, store.DeleteSavedFilesOfParams{WorkspaceID: p.workspaceID, OwnerIds: []uuid.UUID{req.CannedReplyId}})
		if err != nil {
			return err
		}
		events.deleteStored(p.workspaceID, keys)
		_, err = q.DeleteCannedReply(ctx, store.DeleteCannedReplyParams{WorkspaceID: p.workspaceID, ID: req.CannedReplyId})
		return err
	})
	if err != nil {
		return nil, err
	}
	return oas.DeleteCannedReply204Response{}, nil
}

func (s *Server) GetUsage(ctx context.Context, _ oas.GetUsageRequestObject) (oas.GetUsageResponseObject, error) {
	p := principalFrom(ctx)
	if err := requireManagerOrKey(p); err != nil {
		return nil, err
	}
	rows, err := s.st.ListUsage(ctx, p.workspaceID)
	if err != nil {
		return nil, err
	}
	out := oas.GetUsage200JSONResponse{Items: make([]oas.UsageMonth, len(rows))}
	for i, r := range rows {
		out.Items[i] = oas.UsageMonth{
			Month: r.Month.Format("2006-01"), Conversations: r.Conversations, Messages: r.Messages, AttachmentBytes: r.AttachmentBytes,
			BroadcastRecipients: r.BroadcastRecipients, ImportedConversations: r.ImportedConversations, ImportedMessages: r.ImportedMessages,
			ImportedBytes: r.ImportedBytes, AnalyticsEvents: r.AnalyticsEvents,
		}
	}
	return out, nil
}
