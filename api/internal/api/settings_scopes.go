package api

import (
	"context"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

const maxScopedInboxes = 100

var (
	variablePattern = regexp.MustCompile(`\{\{\s*([^{}]*?)\s*\}\}`)
	replyVariables  = []oas.CannedReplyVariable{
		{Key: "contact.name", Description: "The contact's name."},
		{Key: "contact.first_name", Description: "The first word of the contact's name."},
		{Key: "member.name", Description: "The name of the member who sends the reply; the inbox's name in an automation rule's reply."},
		{Key: "member.first_name", Description: "The first word of the sending member's name; the inbox's name in an automation rule's reply."},
		{Key: "inbox.name", Description: "The name of the conversation's inbox."},
		{Key: "conversation.number", Description: "The conversation's number, such as 1234, without the #; empty in a new mail."},
	}
	errRuleCannedInbox = problem(http.StatusConflict, "canned_reply_inbox", "the rule's canned reply is not offered in the conversation's inbox")
)

func knownVariable(key string) bool {
	return slices.ContainsFunc(replyVariables, func(v oas.CannedReplyVariable) bool { return v.Key == key })
}

// checkVariables refuses a body with an unknown variable or a stray brace pair, so nothing that
// looks like a template reaches a customer.
func checkVariables(body, field string) error {
	for _, m := range variablePattern.FindAllStringSubmatch(body, -1) {
		if !knownVariable(m[1]) {
			return errValidation(field + " holds the unknown variable {{" + m[1] + "}}; see GET /v1/canned-replies/variables")
		}
	}
	rest := variablePattern.ReplaceAllString(body, "")
	if strings.Contains(rest, "{{") || strings.Contains(rest, "}}") {
		return errValidation(field + " holds {{ or }} that is not a variable")
	}
	return nil
}

func usedVariables(body string) []string {
	out := []string{}
	for _, m := range variablePattern.FindAllStringSubmatch(body, -1) {
		if knownVariable(m[1]) && !slices.Contains(out, m[1]) {
			out = append(out, m[1])
		}
	}
	return out
}

func firstName(name string) string {
	if f := strings.Fields(name); len(f) > 0 {
		return f[0]
	}
	return ""
}

type replyValues struct {
	contact, member, inbox, number string
}

// expand fills in the variables in one pass; an unknown one becomes empty text.
func (v replyValues) expand(body string) string {
	return variablePattern.ReplaceAllStringFunc(body, func(m string) string {
		switch variablePattern.FindStringSubmatch(m)[1] {
		case "contact.name":
			return strings.TrimSpace(v.contact)
		case "contact.first_name":
			return firstName(v.contact)
		case "member.name":
			return strings.TrimSpace(v.member)
		case "member.first_name":
			return firstName(v.member)
		case "inbox.name":
			return v.inbox
		case "conversation.number":
			return v.number
		}
		return ""
	})
}

// replyValuesFor are the values for a reply in c by member, or by the inbox itself when member is nil.
func replyValuesFor(ctx context.Context, q *store.Queries, c store.Conversation, member *uuid.UUID) (replyValues, error) {
	in, err := q.GetInbox(ctx, store.GetInboxParams{WorkspaceID: c.WorkspaceID, ID: c.InboxID})
	if err != nil {
		return replyValues{}, err
	}
	ct, err := q.GetContact(ctx, store.GetContactParams{WorkspaceID: c.WorkspaceID, ID: c.ContactID})
	if err != nil {
		return replyValues{}, err
	}
	v := replyValues{contact: ct.Name, member: in.Name, inbox: in.Name, number: strconv.FormatInt(c.Number, 10)}
	if member != nil {
		m, err := q.GetMember(ctx, store.GetMemberParams{WorkspaceID: c.WorkspaceID, ID: *member})
		if err != nil && !store.IsNotFound(err) {
			return replyValues{}, err
		}
		if err == nil {
			v.member = m.Name
		}
	}
	return v, nil
}

func (s *Server) ListCannedReplyVariables(_ context.Context, _ oas.ListCannedReplyVariablesRequestObject) (oas.ListCannedReplyVariablesResponseObject, error) {
	return oas.ListCannedReplyVariables200JSONResponse{Items: slices.Clone(replyVariables)}, nil
}

// scopeVisible: a caller limited to some inboxes sees what is offered in one of them, the
// unrestricted included; inbox narrows it to what is offered in that inbox.
func scopeVisible(ids []uuid.UUID, seen map[uuid.UUID]bool, inbox *uuid.UUID) bool {
	if len(ids) == 0 {
		return true
	}
	if inbox != nil && !slices.Contains(ids, *inbox) {
		return false
	}
	return seen == nil || slices.ContainsFunc(ids, func(id uuid.UUID) bool { return seen[id] })
}

func scopeBody(ids []uuid.UUID, seen map[uuid.UUID]bool) []uuid.UUID {
	out := onlySeen(ids, seen)
	if out == nil {
		return []uuid.UUID{}
	}
	return out
}

func appliesIn(ids []uuid.UUID, inbox uuid.UUID) bool {
	return len(ids) == 0 || slices.Contains(ids, inbox)
}

// keepUnseen adds to checked inbox_ids those of cur the writer does not see. cur is of a row locked for the write, so
// a deleted inbox is stripped from it before or after.
func keepUnseen(ids, cur []uuid.UUID, seen map[uuid.UUID]bool) ([]uuid.UUID, error) {
	if seen == nil {
		return ids, nil
	}
	out := slices.Clone(ids)
	for _, id := range cur {
		if !seen[id] && !slices.Contains(ids, id) {
			out = append(out, id)
		}
	}
	if len(out) > maxScopedInboxes {
		return nil, errValidation("inbox_ids holds at most 100 inboxes")
	}
	return sortedIDs(out), nil
}

// scopedInboxes checks the inbox_ids a writer sends: inboxes it sees, locked until the write
// commits so a deleted inbox either fails it or is stripped afterwards. The ids of cur the writer
// does not see are kept, unless their inbox is gone.
func scopedInboxes(ctx context.Context, q *store.Queries, p principal, sent, cur []uuid.UUID) ([]uuid.UUID, error) {
	want := sortedIDs(sent)
	if len(want) > maxScopedInboxes {
		return nil, errValidation("inbox_ids holds at most 100 inboxes")
	}
	seen, err := seenInboxes(ctx, q, p)
	if err != nil {
		return nil, err
	}
	var kept []uuid.UUID
	if seen != nil {
		for _, id := range cur {
			if !seen[id] && !slices.Contains(want, id) {
				kept = append(kept, id)
			}
		}
	}
	all := sortedIDs(append(slices.Clone(want), kept...))
	if len(all) == 0 {
		return []uuid.UUID{}, nil
	}
	found, err := q.LockInboxesShared(ctx, store.LockInboxesSharedParams{WorkspaceID: p.workspaceID, Ids: all})
	if err != nil {
		return nil, err
	}
	exists := map[uuid.UUID]bool{}
	for _, f := range found {
		exists[f.ID] = true
	}
	out := []uuid.UUID{}
	for _, id := range all {
		if !exists[id] {
			if slices.Contains(want, id) {
				return nil, errValidation("inbox_ids names an inbox that does not exist")
			}
			continue
		}
		if slices.Contains(want, id) {
			ok, err := canSeeInbox(ctx, q, p, id)
			if err != nil {
				return nil, err
			}
			if !ok {
				return nil, errValidation("inbox_ids names an inbox that does not exist")
			}
		}
		out = append(out, id)
	}
	if len(out) > maxScopedInboxes {
		return nil, errValidation("inbox_ids holds at most 100 inboxes")
	}
	return out, nil
}

// stripInboxScopes takes a deleted inbox out of what is offered per inbox. What was offered only
// there is deleted with it: an empty inbox_ids would offer it everywhere.
func stripInboxScopes(ctx context.Context, q *store.Queries, events *eventBatch, workspaceID, inboxID uuid.UUID, now time.Time) error {
	owners, err := q.LockCannedRepliesOnlyIn(ctx, store.LockCannedRepliesOnlyInParams{WorkspaceID: workspaceID, InboxID: inboxID})
	if err != nil {
		return err
	}
	macros, err := q.LockMacrosOnlyIn(ctx, store.LockMacrosOnlyInParams{WorkspaceID: workspaceID, InboxID: inboxID})
	if err != nil {
		return err
	}
	if owners = append(owners, macros...); len(owners) > 0 {
		keys, err := q.DeleteSavedFilesOf(ctx, store.DeleteSavedFilesOfParams{WorkspaceID: workspaceID, OwnerIds: owners})
		if err != nil {
			return err
		}
		events.deleteStored(workspaceID, keys)
	}
	if err := q.DeleteCannedRepliesOnlyIn(ctx, store.DeleteCannedRepliesOnlyInParams{WorkspaceID: workspaceID, InboxID: inboxID}); err != nil {
		return err
	}
	if err := q.StripInboxFromCannedReplies(ctx, store.StripInboxFromCannedRepliesParams{WorkspaceID: workspaceID, InboxID: inboxID, Now: now}); err != nil {
		return err
	}
	if err := q.DeleteMacrosOnlyIn(ctx, store.DeleteMacrosOnlyInParams{WorkspaceID: workspaceID, InboxID: inboxID}); err != nil {
		return err
	}
	if err := q.StripInboxFromMacros(ctx, store.StripInboxFromMacrosParams{WorkspaceID: workspaceID, InboxID: inboxID, Now: now}); err != nil {
		return err
	}
	if err := q.LockCustomFields(ctx, workspaceID); err != nil {
		return err
	}
	gone, err := q.DeleteCustomFieldsOnlyIn(ctx, store.DeleteCustomFieldsOnlyInParams{WorkspaceID: workspaceID, InboxID: inboxID})
	if err != nil {
		return err
	}
	for _, f := range gone {
		if f.Object != fieldObjectConv {
			continue
		}
		events.job(CustomFieldClearArgs{WorkspaceID: workspaceID, FieldID: &f.ID, Key: f.Key, Run: newID()}, nil)
		if err := q.StripFieldFromSavedViews(ctx, store.StripFieldFromSavedViewsParams{WorkspaceID: workspaceID, Key: f.Key}); err != nil {
			return err
		}
	}
	return q.StripInboxFromCustomFields(ctx, store.StripInboxFromCustomFieldsParams{WorkspaceID: workspaceID, InboxID: inboxID, Now: now})
}
