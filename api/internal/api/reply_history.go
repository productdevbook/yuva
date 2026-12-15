package api

import (
	"context"
	"html"
	"slices"
	"strings"
	"unicode/utf8"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/email"
	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

const (
	maxQuotedMails = 10
	// A client that quotes our mail again must stay inside reply.MaxScan, or an answer written
	// below the quote is not found.
	maxQuotedBytes = 30 << 10
	quoteCut       = "[…]"
)

// relayedThread names the mail the sent one answers by the ids its recipients know: a relay such as
// Amazon SES replaces our Message-IDs, and its id exists only once the earlier mail was sent. The
// ids are stored before sending, because MessageIDSharedBeyond tells from the stored ones who was
// given an id.
func (s *Server) relayedThread(ctx context.Context, msgs []messageRow, me store.MessageEmail) (string, []string, error) {
	var parent string
	if me.InReplyTo != nil {
		parent = *me.InReplyTo
	}
	ids := slices.Clone(me.ReferencesIds)
	if parent != "" {
		ids = append(ids, parent)
	}
	if len(ids) == 0 {
		return "", nil, nil
	}
	rows, err := s.st.ListRelayMessageIDs(ctx, store.ListRelayMessageIDsParams{WorkspaceID: me.WorkspaceID, Ids: ids})
	if err != nil || len(rows) == 0 {
		return parent, me.ReferencesIds, err
	}
	relayed := map[string]string{}
	for _, r := range rows {
		relayed[r.HeaderMessageID] = r.RelayMessageID
	}
	if id, ok := relayed[parent]; ok {
		parent = id
	}
	refs := make([]string, 0, len(me.ReferencesIds))
	for _, id := range me.ReferencesIds {
		if r, ok := relayed[id]; ok {
			id = r
		}
		if !slices.Contains(refs, id) {
			refs = append(refs, id)
		}
	}
	arg := store.SetMessageEmailThreadParams{WorkspaceID: me.WorkspaceID, ReferencesIds: refs, MessageIds: messageIDs(msgs)}
	if parent != "" {
		arg.InReplyTo = &parent
	}
	return parent, refs, s.st.SetMessageEmailThread(ctx, arg)
}

func messageIDs(msgs []messageRow) []uuid.UUID {
	out := make([]uuid.UUID, len(msgs))
	for i, m := range msgs {
		out[i] = m.ID
	}
	return out
}

func quotesHistory(conv store.Conversation, msg messageRow, me store.MessageEmail) bool {
	written := msg.AuthorType == string(oas.AuthorTypeMember) || msg.AuthorType == string(oas.AuthorTypeBot)
	return written && !me.Auto && conv.ChannelID != nil && me.ChannelID != nil && *conv.ChannelID == *me.ChannelID
}

type quotedMail struct{ attribution, body string }

// replyHistory returns the earlier mails of the conversation to quote below a reply to rcpts, newest
// first. A mail is quoted only when everyone who gets the reply was on it, so a mail one person sent
// us alone is never shown to another.
func (s *Server) replyHistory(ctx context.Context, conv store.Conversation, msgs []messageRow, me store.MessageEmail, rcpts []string) ([]quotedMail, error) {
	var rows []store.ListQuotableMailsRow
	mails := map[uuid.UUID]messageRow{}
	// Read under the messages' share locks, so a redaction in progress is waited for.
	err := s.st.InTx(ctx, func(q *store.Queries) error {
		people, err := quoteAudience(ctx, q, conv, msgs, me, rcpts)
		if err != nil || len(people) == 0 {
			return err
		}
		rows, err = q.ListQuotableMails(ctx, store.ListQuotableMailsParams{
			WorkspaceID: conv.WorkspaceID, ConversationID: conv.ID, Before: me.CreatedAt, BeforeID: me.MessageID,
			ExcludeIds: messageIDs(msgs), People: people, Lim: maxQuotedMails,
		})
		if err != nil || len(rows) == 0 {
			return err
		}
		ids := make([]uuid.UUID, len(rows))
		for i, r := range rows {
			ids[i] = r.MessageID
		}
		if _, err := q.LockMessagesShared(ctx, store.LockMessagesSharedParams{WorkspaceID: conv.WorkspaceID, Ids: ids}); err != nil {
			return err
		}
		for _, id := range ids {
			m, err := q.GetMessage(ctx, store.GetMessageParams{WorkspaceID: conv.WorkspaceID, ID: id})
			if store.IsNotFound(err) {
				continue
			}
			if err != nil {
				return err
			}
			if m.ConversationID == conv.ID && m.RedactedAt == nil {
				mails[id] = messageRow(m)
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	var out []quotedMail
	left := maxQuotedBytes
	for _, r := range rows {
		m, ok := mails[r.MessageID]
		if !ok {
			continue
		}
		name := r.ContactName
		if r.Direction == string(oas.Out) {
			if name, err = s.sentFromName(ctx, conv, m, r); err != nil {
				return nil, err
			}
		}
		attribution := quoteAttribution(m, name, r.FromAddress)
		left -= len(attribution) + 2
		body, whole := cutQuote(strings.TrimSpace(strings.ReplaceAll(m.Body, "\r\n", "\n")), left)
		if !whole && len(out) > 0 {
			break
		}
		out = append(out, quotedMail{attribution: attribution, body: body})
		if !whole {
			break
		}
		left -= quotedSize(body)
	}
	return out, nil
}

// quoteAudience names the people an earlier mail must have reached to be quoted to rcpts. Someone on
// no earlier mail has just been added and does not count, except the conversation's contact, whose
// address may have been replaced. It returns none, so nothing is quoted, when the reply goes To
// someone other than the contact who is on no earlier mail, and when a deleted contact was taken off
// an earlier mail, since then nobody can be told to be new.
func quoteAudience(ctx context.Context, q *store.Queries, conv store.Conversation, msgs []messageRow, me store.MessageEmail, rcpts []string) ([]string, error) {
	addrs := make([]string, len(rcpts))
	for i, addr := range rcpts {
		addrs[i] = strings.ToLower(addr)
	}
	rows, err := q.ListAddressContacts(ctx, store.ListAddressContactsParams{WorkspaceID: conv.WorkspaceID, Emails: addrs})
	if err != nil {
		return nil, err
	}
	contacts := map[string]string{}
	for _, r := range rows {
		contacts[r.Email] = r.ContactID.String()
	}
	contact := conv.ContactID.String()
	personOf := func(addr string) string {
		if person, ok := contacts[addr]; ok {
			return person
		}
		return addr
	}
	var people []string
	for _, addr := range addrs {
		people = append(people, personOf(addr))
	}
	to := personOf(strings.ToLower(me.ToAddresses[0]))
	earlier, err := q.EarlierMailPeople(ctx, store.EarlierMailPeopleParams{
		WorkspaceID: conv.WorkspaceID, ConversationID: conv.ID, Before: me.CreatedAt, BeforeID: me.MessageID,
		ExcludeIds: messageIDs(msgs), People: people,
	})
	if err != nil {
		return nil, err
	}
	if to != contact && !slices.Contains(earlier.People, to) {
		return nil, nil
	}
	var seen []string
	for _, person := range people {
		switch {
		case person == contact || slices.Contains(earlier.People, person):
			seen = append(seen, person)
		case earlier.Scrubbed:
			return nil, nil
		}
	}
	return seen, nil
}

// sentFromName is the channel's name, or the member's when the mail went out from their own address.
// A mailbox also names the member on the channel's address, but nothing records whether this mail
// did, so the name is left out.
func (s *Server) sentFromName(ctx context.Context, conv store.Conversation, m messageRow, r store.ListQuotableMailsRow) (string, error) {
	if r.MemberAddressID == nil {
		return r.ChannelName, nil
	}
	member := fromMember(m)
	if member == nil {
		return "", nil
	}
	return memberName(ctx, s.st.Queries, conv.WorkspaceID, *member)
}

func quoteAttribution(m messageRow, name, addr string) string {
	who := addr
	if name = strings.Join(strings.Fields(name), " "); name != "" && !strings.EqualFold(name, addr) {
		who = name + " <" + addr + ">"
	}
	return "On " + m.CreatedAt.UTC().Format("Mon, 2 Jan 2006 at 15:04") + " UTC, " + who + " wrote:"
}

// quotedSize is what body takes in the text part, where every line starts with "> ".
func quotedSize(body string) int { return len(body) + 2*strings.Count(body, "\n") + 3 }

// cutQuote keeps the part of body that takes at most limit bytes when quoted, and reports whether
// that is all of it.
func cutQuote(body string, limit int) (string, bool) {
	if quotedSize(body) <= limit {
		return body, true
	}
	limit -= quotedSize(quoteCut)
	var kept []string
	for line := range strings.SplitSeq(body, "\n") {
		if quotedSize(line) <= limit {
			kept = append(kept, line)
			limit -= quotedSize(line)
			continue
		}
		if n := limit - quotedSize(""); n > 0 {
			for n > 0 && !utf8.RuneStart(line[n]) {
				n--
			}
			kept = append(kept, line[:n])
		}
		break
	}
	return strings.Join(append(kept, quoteCut), "\n"), false
}

// withHistory adds the quoted mails at the end of both parts. Gmail folds the gmail_quote block, and
// our own ingest takes it out of an answer (email.StripHTMLQuotes, reply.Strip).
func withHistory(text, htmlPart string, history []quotedMail) (string, string) {
	if len(history) == 0 {
		return text, htmlPart
	}
	if htmlPart == "" {
		htmlPart = email.TextToHTML(text)
	}
	var t, h strings.Builder
	t.WriteString(strings.TrimRight(text, " \t\r\n"))
	h.WriteString(`<br><div class="gmail_quote">`)
	for _, q := range history {
		if t.Len() > 0 {
			t.WriteString("\n\n")
		}
		t.WriteString(q.attribution)
		for line := range strings.SplitSeq(q.body, "\n") {
			t.WriteString(strings.TrimRight("\n> "+line, " \t"))
		}
		h.WriteString(`<div dir="ltr" class="gmail_attr">` + html.EscapeString(q.attribution) + `</div>`)
		h.WriteString(`<blockquote class="gmail_quote" style="margin:0 0 0 .8ex;border-left:1px solid #ccc;padding-left:1ex">`)
		h.WriteString(email.TextToHTML(q.body))
		h.WriteString(`</blockquote>`)
	}
	h.WriteString(`</div>`)
	return t.String(), insertAtBodyEnd(htmlPart, h.String())
}
