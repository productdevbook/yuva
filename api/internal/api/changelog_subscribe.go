package api

import (
	"context"
	"net/http"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

var errHostedOff = problem(http.StatusConflict, "hosted_page_unavailable", "turn on the list's hosted sign-up page first")

func mayChooseSubscribeList(p principal, list *uuid.UUID) error {
	if list == nil {
		return nil
	}
	return requireScope(p, oas.ListsRead)
}

// changelogSubscribeList locks the inbox and the list, in the order in which a deleted inbox and a
// changed list reach the changelog; it comes before the changelog's own lock. nil: no such list.
func changelogSubscribeList(ctx context.Context, q *store.Queries, p principal, inboxID, id uuid.UUID) (*store.MailingList, error) {
	if _, err := q.ShareInbox(ctx, store.ShareInboxParams{WorkspaceID: p.workspaceID, ID: inboxID}); store.IsNotFound(err) {
		return nil, errInboxGone
	} else if err != nil {
		return nil, err
	}
	l, err := q.ShareMailingList(ctx, store.ShareMailingListParams{WorkspaceID: p.workspaceID, ID: id})
	if store.IsNotFound(err) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &l, nil
}

func (s *Server) checkSubscribeList(ctx context.Context, q *store.Queries, inboxID uuid.UUID, l *store.MailingList) error {
	if l == nil || l.InboxID != inboxID {
		return errChangelogSubscribeList
	}
	refused, err := s.subscribeListRefused(ctx, q, *l)
	if err != nil {
		return err
	}
	return refused
}

// subscribeListRefused is why visitors cannot be sent to the list's hosted page now; nil when they can.
func (s *Server) subscribeListRefused(ctx context.Context, q *store.Queries, l store.MailingList) (refused, err error) {
	ready, err := s.readyChannels(ctx, q, l.WorkspaceID, []store.MailingList{l})
	if err != nil {
		return nil, err
	}
	if refused := hostedPageAllowed(l, l.ChannelID != nil && ready[*l.ChannelID]); refused != nil {
		return refused, nil
	}
	if !l.HostedPage {
		return errHostedOff, nil
	}
	return nil, nil
}

// changelogSubscribeURL is the hosted sign-up page the public pages link to, "" when they show no link.
func (s *Server) changelogSubscribeURL(ctx context.Context, q *store.Queries, c store.Changelog) (string, error) {
	if c.SubscribeListID == nil {
		return "", nil
	}
	l, err := q.GetMailingList(ctx, store.GetMailingListParams{WorkspaceID: c.WorkspaceID, ID: *c.SubscribeListID})
	if store.IsNotFound(err) {
		return "", nil
	}
	if err != nil {
		return "", err
	}
	refused, err := s.subscribeListRefused(ctx, q, l)
	if err != nil || refused != nil {
		return "", err
	}
	return s.hostedPageURL(l), nil
}

func (s *Server) touchListChangelogs(ctx context.Context, q *store.Queries, l store.MailingList) ([]store.TouchChangelogsOfListRow, error) {
	return q.TouchChangelogsOfList(ctx, store.TouchChangelogsOfListParams{WorkspaceID: l.WorkspaceID, ListID: l.ID, Now: s.now()})
}

func (s *Server) listChangelogSignals(ctx context.Context, ws uuid.UUID, touched []store.TouchChangelogsOfListRow) {
	for _, c := range touched {
		s.changelogUpdatedSignal(ctx, ws, c.InboxID, c.ID)
	}
}
