package api_test

import (
	"context"
	"net/http"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/productdevbook/yuva/api/internal/api"
)

func (h *harness) begin() pgx.Tx {
	h.t.Helper()
	tx, err := h.st.Pool.Begin(context.Background())
	if err != nil {
		h.t.Fatal(err)
	}
	h.t.Cleanup(func() { _ = tx.Rollback(context.Background()) })
	return tx
}

func execTx(t *testing.T, tx pgx.Tx, what, sql string, args ...any) {
	t.Helper()
	if _, err := tx.Exec(context.Background(), sql, args...); err != nil {
		t.Fatalf("%s: %v", what, err)
	}
}

func behind(h *harness, tx pgx.Tx, do func() response) chan response {
	h.t.Helper()
	done := make(chan response, 1)
	go func() { done <- do() }()
	h.waitBehind(tx)
	return done
}

func commitTx(t *testing.T, tx pgx.Tx) {
	t.Helper()
	if err := tx.Commit(context.Background()); err != nil {
		t.Fatal(err)
	}
}

// Deleting a tag locks it and then the views that name it.
func TestViewEditLocksTheTagBeforeTheView(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	tag := tm.newTag("VIP")
	view := tm.owner.expect(http.StatusCreated, "POST", "/v1/views", map[string]any{
		"object": "contact", "visibility": "workspace", "name": "VIPs", "filters": map[string]string{"tag_id": tag},
	}).str("id")
	tx := h.begin()
	execTx(t, tx, "lock the tag", "SELECT 1 FROM contact_tags WHERE id = $1 FOR UPDATE", tag)
	done := behind(h, tx, func() response {
		return tm.owner.do("PATCH", "/v1/views/"+view, map[string]any{"filters": map[string]string{"tag_id": tag}})
	})
	execTx(t, tx, "the edit holds the view while it waits for the tag", "SELECT 1 FROM saved_views WHERE id = $1 FOR UPDATE NOWAIT", view)
	commitTx(t, tx)
	if r := <-done; r.status != http.StatusOK {
		t.Fatalf("edit: %d %s", r.status, r.raw)
	}
}

func TestTagDeletedWhileContactsLoseIt(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	tag := tm.newTag("Old")
	tagContacts(t, tm.owner, []string{tm.contact}, []string{tag}, nil)
	tx := h.begin()
	execTx(t, tx, "lock the contact", "SELECT 1 FROM contacts WHERE id = $1 FOR UPDATE", tm.contact)
	done := behind(h, tx, func() response {
		return tm.owner.do("POST", "/v1/contacts/tags", map[string]any{"contact_ids": []string{tm.contact}, "remove": []string{tag}})
	})
	execTx(t, tx, "delete the tag", "DELETE FROM contact_tags WHERE id = $1", tag)
	commitTx(t, tx)
	r := <-done
	failed, _ := r.body["failed"].([]any)
	if r.status != http.StatusOK || len(failed) != 1 || failed[0].(map[string]any)["contact_id"] != tm.contact || failed[0].(map[string]any)["code"] != "validation_failed" {
		t.Fatalf("tagging: %d %s", r.status, r.raw)
	}
}

func TestVisitorMergeLocksContactsInOrder(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	const lock = "SELECT 1 FROM contacts WHERE id = $1 FOR UPDATE"
	visitorFirst := ct.session(h, map[string]any{})
	known := ct.session(h, map[string]any{"identity_token": ct.token(h, map[string]any{"sub": "u-1"})})
	visitorLast := ct.session(h, map[string]any{})
	for _, tc := range []struct {
		name          string
		visitor       contactSession
		first, second string
	}{
		{"the visitor is older", visitorFirst, visitorFirst.contactID, known.contactID},
		{"the visitor is newer", visitorLast, known.contactID, visitorLast.contactID},
	} {
		tag := ct.newTag(tc.name)
		tx := h.begin()
		execTx(t, tx, "lock the first contact", lock, tc.first)
		done := behind(h, tx, func() response {
			return ct.sessionStatus(h, ct.origin, map[string]any{"identity_token": ct.token(h, map[string]any{"sub": "u-1"}), "visitor_id": tc.visitor.visitor})
		})
		execTx(t, tx, tc.name+": the merge holds the second contact while it waits for the first", lock+" NOWAIT", tc.second)
		execTx(t, tx, "tag the visitor", "INSERT INTO contact_tag_assignments (workspace_id, contact_id, tag_id) VALUES ($1, $2, $3)", ct.ws, tc.visitor.contactID, tag)
		commitTx(t, tx)
		if r := <-done; r.status != http.StatusCreated {
			t.Fatalf("%s: session %d %s", tc.name, r.status, r.raw)
		}
		if n := h.count("SELECT count(*) FROM contact_tag_assignments WHERE contact_id = $1 AND tag_id = $2", known.contactID, tag); n != 1 {
			t.Fatalf("%s: the tag added during the merge is lost", tc.name)
		}
	}
}

// A sign-in with the same external id locks the contact and then adds the id.
func TestFeedbackLocksTheContactBeforeItsExternalID(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	key := tm.apiKey(h)
	email, sub := unique("ann")+"@example.org", unique("sub")
	contact := tm.newContact(map[string]any{"name": "Ann", "emails": []string{email}})
	tx := h.begin()
	execTx(t, tx, "lock the contact", "SELECT 1 FROM contacts WHERE id = $1 FOR NO KEY UPDATE", contact)
	done := behind(h, tx, func() response {
		return key.do("POST", "/v1/feedback", map[string]any{
			"inbox_id": tm.inbox, "category": "idea", "body": "Dark mode", "contact": map[string]any{"external_id": sub, "email": email},
		})
	})
	execTx(t, tx, "set a timeout", "SET LOCAL lock_timeout = '300ms'")
	execTx(t, tx, "the feedback holds the external id while it waits for the contact",
		"INSERT INTO contact_external_ids (workspace_id, inbox_id, external_id, contact_id, created_at, source) VALUES ($1, $2, $3, $4, now(), 'token')", tm.ws, tm.inbox, sub, contact)
	commitTx(t, tx)
	r := <-done
	if r.status != http.StatusCreated || r.body["contact"].(map[string]any)["id"] != contact {
		t.Fatalf("feedback: %d %s", r.status, r.raw)
	}
}

func TestFirstServerFeedbacksDoNotWaitForEachOthersInbox(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	key := tm.apiKey(h)
	other := tm.newContact(map[string]any{"name": "Other"})
	send := func() response {
		return key.do("POST", "/v1/feedback", map[string]any{
			"inbox_id": tm.inbox, "category": "idea", "body": "Dark mode", "contact": map[string]any{"external_id": unique("sub")},
		})
	}
	tx := h.begin()
	execTx(t, tx, "add another feedback's external id",
		"INSERT INTO contact_external_ids (workspace_id, inbox_id, external_id, contact_id, created_at, source) VALUES ($1, $2, $3, $4, now(), 'api')", tm.ws, tm.inbox, unique("sub"), other)
	first := make(chan response, 1)
	go func() { first <- send() }()
	select {
	case r := <-first:
		if r.status != http.StatusCreated {
			t.Fatalf("feedback: %d %s", r.status, r.raw)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("a first feedback waits for the inbox that another one shares")
	}
	commitTx(t, tx)

	again := newTeam(t, h)
	key, tm = again.apiKey(h), again
	const n = 8
	all := make(chan response, n)
	for range n {
		go func() { all <- send() }()
	}
	for range n {
		if r := <-all; r.status != http.StatusCreated {
			t.Errorf("feedback: %d %s", r.status, r.raw)
		}
	}
	if got := h.count("SELECT count(*) FROM channels WHERE workspace_id = $1 AND kind = 'api'", tm.ws); got != 1 {
		t.Fatalf("%d api channels, want 1", got)
	}
}

// A message locks its conversation and then, through its foreign key, the contact who wrote it.
func TestContactMergeLetsAMessageBeingSentFinish(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	source := ct.session(h, map[string]any{})
	conv := source.start("before the merge")
	target := ct.newContact(map[string]any{"name": "Kept"})
	tx := h.begin()
	execTx(t, tx, "lock the conversation", "SELECT 1 FROM conversations WHERE id = $1 FOR UPDATE", conv)
	done := behind(h, tx, func() response {
		return ct.owner.do("POST", "/v1/contacts/"+target+"/merge", map[string]any{"source_id": source.contactID})
	})
	for _, id := range []string{source.contactID, target} {
		execTx(t, tx, "the merge keeps a message's foreign key from its contact", "SELECT 1 FROM contacts WHERE id = $1 FOR KEY SHARE NOWAIT", id)
	}
	commitTx(t, tx)
	if r := <-done; r.status != http.StatusOK {
		t.Fatalf("merge: %d %s", r.status, r.raw)
	}
	if got := ct.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+conv, nil).str("contact_id"); got != target {
		t.Fatalf("the conversation is of %s, want %s", got, target)
	}
}

func TestContactMergeKeepsRowsAddedMeanwhile(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	list := ct.owner.expect(http.StatusCreated, "POST", "/v1/lists", map[string]any{"inbox_id": ct.chatInbox, "name": "News"}).str("id")
	author := ct.session(h, map[string]any{"identity_token": ct.token(h, map[string]any{"sub": "u-2", "name": "Cem"})})
	elsewhere := author.start("someone else's")
	thread := author.expect(http.StatusCreated, "POST", "/client/v1/discussions", map[string]any{"page_url": ct.origin + "/faq", "title": "A question", "body": "Why?"})
	ids := map[string]string{}
	for _, made := range []struct{ name, insert string }{
		{"broadcast", "INSERT INTO broadcasts (id, workspace_id, inbox_id, name, created_at, updated_at) VALUES (gen_random_uuid(), $1, $2, 'News', now(), now())"},
		{"property", "INSERT INTO analytics_properties (id, workspace_id, name, public_key, domains, visitor_key, created_at, updated_at) SELECT gen_random_uuid(), $1, 'Site', $2::uuid::text || gen_random_uuid(), '{example.com}', '\\x00', now(), now()"},
		{"page", "INSERT INTO status_pages (id, workspace_id, inbox_id, name, slug, locale, timezone, changed_at, created_at, updated_at) VALUES (gen_random_uuid(), $1, $2, 'Acme', 'st-' || gen_random_uuid(), 'en', 'UTC', now(), now(), now())"},
	} {
		var id string
		if err := h.st.Pool.QueryRow(context.Background(), made.insert+" RETURNING id::text", ct.ws, ct.chatInbox).Scan(&id); err != nil {
			t.Fatalf("%s: %v", made.name, err)
		}
		ids[made.name] = id
	}
	if err := h.st.Pool.QueryRow(context.Background(), `WITH i AS (
			INSERT INTO status_incidents (id, workspace_id, page_id, kind, title, impact, state, created_at, updated_at)
			VALUES (gen_random_uuid(), $1, $2, 'incident', 'Slow', 'minor', 'investigating', now(), now()) RETURNING *)
		INSERT INTO status_notices (id, workspace_id, page_id, incident_id, due_at, created_at, updated_at)
		SELECT gen_random_uuid(), workspace_id, page_id, id, now(), now(), now() FROM i RETURNING id::text`, ct.ws, ids["page"]).Scan(new(string)); err != nil {
		t.Fatal(err)
	}
	moved := map[string]bool{}
	signedIn := ct.session(h, map[string]any{"identity_token": ct.token(h, map[string]any{"sub": "u-1"})}).contactID
	named := ct.newContact(map[string]any{"name": "Kept"})
	for _, tc := range []struct {
		name, target string
		status       int
		merge        func(visitor contactSession) response
	}{
		{"by a member", named, http.StatusOK, func(v contactSession) response {
			return ct.owner.do("POST", "/v1/contacts/"+named+"/merge", map[string]any{"source_id": v.contactID})
		}},
		{"at sign-in", signedIn, http.StatusCreated, func(v contactSession) response {
			return ct.sessionStatus(h, ct.origin, map[string]any{"identity_token": ct.token(h, map[string]any{"sub": "u-1"}), "visitor_id": v.visitor})
		}},
	} {
		redirected := ct.session(h, map[string]any{}).start("a draft given to the visitor")
		for _, row := range []struct {
			table, insert, column string
			more                  []any
		}{
			{"discussion_posts", "INSERT INTO discussion_posts (id, workspace_id, author_contact_id, discussion_id, author_type, body, state, created_at) VALUES (gen_random_uuid(), $1, $2, $3, 'contact', 'late', 'published', now())", "author_contact_id", []any{thread.str("id")}},
			{"discussion_votes", "INSERT INTO discussion_votes (workspace_id, contact_id, post_id, created_at) VALUES ($1, $2, $3, now())", "contact_id", []any{thread.str("opening_post_id")}},
			{"discussion_follows", "INSERT INTO discussion_follows (workspace_id, contact_id, discussion_id, created_at, seen_through) VALUES ($1, $2, $3, now(), now())", "contact_id", []any{thread.str("id")}},
			{"broadcast_deliveries", "INSERT INTO broadcast_deliveries (id, workspace_id, contact_id, broadcast_id, email, email_token, header_message_id, created_at) VALUES (gen_random_uuid(), $1, $2, $3, 'late@example.org', translate(substr(replace(gen_random_uuid()::text, '-', ''), 1, 24), '0189', 'ghij'), gen_random_uuid()::text, now())", "contact_id", []any{ids["broadcast"]}},
			{"triggered_enrollments", "INSERT INTO triggered_enrollments (workspace_id, contact_id, broadcast_id, triggered_at, source, created_at, updated_at) VALUES ($1, $2, $3, now(), 'trigger', now(), now())", "contact_id", []any{ids["broadcast"]}},
			{"status_notice_deliveries", "INSERT INTO status_notice_deliveries (id, workspace_id, contact_id, notice_id, subscription_id, email, email_token, header_message_id, created_at) SELECT gen_random_uuid(), $1, $2, id, gen_random_uuid(), 'late@example.org', translate(substr(replace(gen_random_uuid()::text, '-', ''), 1, 24), '0189', 'ghij'), gen_random_uuid()::text, now() FROM status_notices WHERE workspace_id = $1", "contact_id", nil},
			{"analytics_persistent_visitors", "INSERT INTO analytics_persistent_visitors (workspace_id, contact_id, property_id, visitor, first_day, last_day) VALUES ($1, $2, $3, (random() * 1e15)::bigint, current_date, current_date)", "contact_id", []any{ids["property"]}},
			{"email_confirmations", "INSERT INTO email_confirmations (workspace_id, contact_id, id, inbox_id, email, token_hash, created_at, expires_at) VALUES ($1, $2, gen_random_uuid(), $3, 'late@example.org', decode(md5(gen_random_uuid()::text), 'hex'), now(), now())", "contact_id", []any{ct.chatInbox}},
			{"email_auto_replies", "INSERT INTO email_auto_replies (workspace_id, contact_id, channel_id, sent_at) VALUES ($1, $2, $3, now())", "contact_id", []any{ct.channel}},
			{"contact_external_ids", "INSERT INTO contact_external_ids (workspace_id, contact_id, inbox_id, external_id, created_at) VALUES ($1, $2, $3, 'late', now())", "contact_id", []any{ct.chatInbox}},
			{"contact_notes", "INSERT INTO contact_notes (id, workspace_id, contact_id, body, created_at) VALUES (gen_random_uuid(), $1, $2, 'late', now())", "contact_id", nil},
			{"contact_emails", "INSERT INTO contact_emails (workspace_id, contact_id, email, position) VALUES ($1, $2, $3, 0)", "contact_id", []any{unique("late") + "@example.org"}},
			{"contact_tag_assignments", "INSERT INTO contact_tag_assignments (workspace_id, contact_id, tag_id) VALUES ($1, $2, $3)", "contact_id", []any{ct.newTag(unique("tag"))}},
			{"push_devices", "INSERT INTO push_devices (id, workspace_id, contact_id, channel_id, platform, token, app_id, created_at, updated_at) VALUES (gen_random_uuid(), $1, $2, $3, 'ios', $4, 'app', now(), now())", "contact_id", []any{ct.channel, unique("token")}},
			{"list_subscriptions", "INSERT INTO list_subscriptions (id, workspace_id, contact_id, list_id, email, state, source, created_at, updated_at) VALUES (gen_random_uuid(), $1, $2, $3, $4, 'pending', 'form', now(), now())", "contact_id", []any{list, unique("sub") + "@example.org"}},
			{"spam_senders", "INSERT INTO spam_senders (workspace_id, contact_id, inbox_id, created_at) VALUES ($1, $2, $3, now())", "contact_id", []any{ct.chatInbox}},
			{"out_of_office_replies", "INSERT INTO out_of_office_replies (workspace_id, contact_id, inbox_id, sent_at) VALUES ($1, $2, $3, now())", "contact_id", []any{ct.chatInbox}},
			{"inbox_mail_optouts", "INSERT INTO inbox_mail_optouts (workspace_id, contact_id, inbox_id, source, created_at) VALUES ($1, $2, $3, 'triggered', now())", "contact_id", []any{ct.chatInbox}},
			{"conversations", "UPDATE conversations SET contact_id = $2 WHERE workspace_id = $1 AND id = $3", "id = '" + redirected + "' AND contact_id", []any{redirected}},
			{"messages", "INSERT INTO messages (id, workspace_id, author_contact_id, conversation_id, kind, direction, author_type, body, created_at) VALUES (gen_random_uuid(), $1, $2, $3, 'message', 'in', 'contact', 'late', now())", "body = 'late' AND author_contact_id", []any{elsewhere}},
		} {
			if row.table == "contact_external_ids" && tc.target == signedIn {
				continue
			}
			moved[row.table] = true
			visitor := ct.session(h, map[string]any{})
			visitor.start("before the merge")
			tx := h.begin()
			execTx(t, tx, row.table, row.insert, append([]any{ct.ws, visitor.contactID}, row.more...)...)
			done := behind(h, tx, func() response { return tc.merge(visitor) })
			commitTx(t, tx)
			if r := <-done; r.status != tc.status {
				t.Fatalf("%s, %s: %d %s", tc.name, row.table, r.status, r.raw)
			}
			if n := h.count("SELECT count(*) FROM "+row.table+" WHERE workspace_id = $1 AND "+row.column+" = $2", ct.ws, tc.target); n != 1 {
				t.Errorf("%s: the target has %d rows of %s added during the merge, want 1", tc.name, n, row.table)
			}
		}
	}

	goesWithTheContact := map[string]string{
		"contact_sessions":             "the visitor signs in again",
		"realtime_connections":         "they belong to a session",
		"chat_visitors":                "who is on the site now, of a session",
		"contact_data_exports":         "a finished file holds one contact's data; dropContactDataExports deletes it with its object",
		"contact_duplicate_dismissals": "the contact that stays is compared anew with everyone",
	}
	rows, err := h.st.Pool.Query(context.Background(), "SELECT DISTINCT conrelid::regclass::text FROM pg_constraint WHERE contype = 'f' AND confrelid = 'contacts'::regclass")
	if err != nil {
		t.Fatal(err)
	}
	tables, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		t.Fatal(err)
	}
	for _, table := range tables {
		if goesWithTheContact[table] == "" && !moved[table] {
			t.Errorf("%s points at contacts: move it in moveContactChildren and add a row above, or say here why a merge deletes it", table)
		}
	}
}

func TestMessagesDuringMergesAndSignIns(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	const senders, each = 4, 4
	for round := range 12 {
		visitor := ct.session(h, map[string]any{"client_info": map[string]any{"app_version": "1.0"}})
		convs := make([]string, senders)
		for i := range convs {
			convs[i] = visitor.start("first")
		}
		merge, status := func() response {
			return ct.sessionStatus(h, ct.origin, map[string]any{"identity_token": ct.token(h, map[string]any{"sub": "u-1"}), "visitor_id": visitor.visitor})
		}, http.StatusCreated
		target := ""
		if round%2 == 0 {
			target = ct.newContact(map[string]any{"name": "Kept"})
			merge, status = func() response {
				return ct.owner.do("POST", "/v1/contacts/"+target+"/merge", map[string]any{"source_id": visitor.contactID})
			}, http.StatusOK
		} else {
			target = ct.session(h, map[string]any{"identity_token": ct.token(h, map[string]any{"sub": "u-1"})}).contactID
		}
		sent := make(chan response, senders*each)
		for _, conv := range convs {
			go func() {
				for range each {
					sent <- visitor.do("POST", "/client/v1/conversations/"+conv+"/messages", map[string]any{"body": "during", "client_id": unique("c")})
				}
			}()
		}
		first := <-sent
		done := make(chan response, 1)
		go func() { done <- merge() }()
		for i := range senders * each {
			r := first
			if i > 0 {
				r = <-sent
			}
			switch r.status {
			case http.StatusCreated:
				if n := h.count("SELECT count(*) FROM messages WHERE id = $1", r.str("id")); n != 1 {
					t.Errorf("round %d: a stored message is lost", round)
				}
			case http.StatusUnauthorized, http.StatusNotFound:
			default:
				t.Errorf("round %d: message %d %s", round, r.status, r.raw)
			}
		}
		if r := <-done; r.status != status {
			t.Errorf("round %d: merge %d %s", round, r.status, r.raw)
		}
		if n := h.count("SELECT count(*) FROM messages m JOIN conversations c ON c.id = m.conversation_id WHERE c.id = ANY($1::uuid[]) AND (m.author_contact_id <> $2 OR c.contact_id <> $2)", convs, target); n != 0 {
			t.Errorf("round %d: %d messages stayed behind", round, n)
		}
	}
}

const (
	mergeLock        = "SELECT pg_advisory_xact_lock(hashtextextended('yuva_spam_sender:' || $1::uuid::text || ':' || $2::uuid::text, 0))"
	lockConversation = "SELECT 1 FROM conversations WHERE id = $1 FOR UPDATE NOWAIT"
	lockDiscussion   = "SELECT 1 FROM discussions WHERE id = $1 FOR UPDATE NOWAIT"
)

func TestWritersWaitForAMergeWithNothingLocked(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	key := ct.apiKey(h)
	source := ct.session(h, map[string]any{"identity_token": ct.token(h, map[string]any{"sub": "u-1", "name": "Cem"})})
	conv := source.start("rate me")
	ct.mailChannel()
	thread := func(site *client) (string, string) {
		r := site.expect(http.StatusCreated, "POST", "/client/v1/discussions", map[string]any{"page_url": ct.origin + "/faq", "title": "A question", "body": "Why?"})
		ct.owner.expect(http.StatusOK, "PATCH", "/v1/discussion-posts/"+r.str("opening_post_id"), map[string]any{"state": "published"})
		return r.str("id"), r.str("opening_post_id")
	}
	own, ownPost := thread(source.client)
	ada := newReader(h, ct, "Ada")
	other, otherPost := thread(ada.site)
	adaContact := items(ct.owner.expect(http.StatusOK, "GET", "/v1/contacts?q="+ada.email, nil))[0]["id"].(string)
	bob := newReader(h, ct, "Bob")
	bobContact := ct.newContact(map[string]any{"name": "Bob", "emails": []string{bob.email}})
	for _, tc := range []struct {
		name, contact, lock, id string
		do                      func() response
	}{
		{"rating", source.contactID, lockConversation, conv, func() response {
			return source.do("POST", "/client/v1/conversations/"+conv+"/rating", map[string]any{"rating": "good"})
		}},
		{"a transcript for an address to confirm", source.contactID, lockConversation, conv, func() response {
			return source.do("POST", "/client/v1/conversations/"+conv+"/transcript", map[string]any{"email": unique("typed") + "@example.com"})
		}},
		{"a customer's message posted with a key", source.contactID, lockConversation, conv, func() response {
			return key.do("POST", "/v1/conversations/"+conv+"/messages", map[string]any{"kind": "message", "direction": "in", "body": "by phone"})
		}},
		{"reply", source.contactID, lockDiscussion, other, func() response {
			return source.do("POST", "/client/v1/discussions/"+other+"/posts", map[string]any{"body": "Because."})
		}},
		{"vote", source.contactID, lockDiscussion, other, func() response {
			return source.do("PUT", "/client/v1/discussion-posts/"+otherPost+"/vote", nil)
		}},
		{"edit", source.contactID, lockDiscussion, own, func() response {
			return source.do("PATCH", "/client/v1/discussion-posts/"+ownPost, map[string]any{"body": "Why not?"})
		}},
		{"a reader's reply", adaContact, lockDiscussion, own, func() response {
			return ada.site.do("POST", "/client/v1/discussions/"+own+"/posts", map[string]any{"body": "Because."})
		}},
		{"a reader's first reply", bobContact, lockDiscussion, own, func() response {
			return bob.site.do("POST", "/client/v1/discussions/"+own+"/posts", map[string]any{"body": "Because."})
		}},
		{"marking a post as spam", adaContact, lockDiscussion, other, func() response {
			return ct.owner.do("POST", "/v1/discussion-posts/"+otherPost+"/spam", nil)
		}},
		{"deleting the reader's account", bobContact, "SELECT 1 FROM contacts WHERE id = $1 FOR UPDATE NOWAIT", bobContact, func() response {
			return bob.do("DELETE", "/v1/me", map[string]any{"email": bob.email})
		}},
		{"deleting the contact", source.contactID, "SELECT 1 FROM contacts WHERE id = $1 FOR UPDATE NOWAIT", source.contactID, func() response {
			return ct.owner.do("DELETE", "/v1/contacts/"+source.contactID, nil)
		}},
	} {
		tx := h.begin()
		execTx(t, tx, "hold the merge lock", mergeLock, ct.ws, tc.contact)
		done := behind(h, tx, tc.do)
		execTx(t, tx, tc.name+" holds a row while it waits", tc.lock, tc.id)
		commitTx(t, tx)
		if r := <-done; r.status >= http.StatusBadRequest && r.str("code") != "rating_unavailable" {
			t.Fatalf("%s: %d %s", tc.name, r.status, r.raw)
		}
	}
}

func TestReaderReplyFollowsTheirMergedContact(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	ada := newReader(h, ct, "Ada")
	th := ada.site.expect(http.StatusCreated, "POST", "/client/v1/discussions", map[string]any{"page_url": ct.origin + "/faq", "title": "A question", "body": "Why?"})
	from := items(ct.owner.expect(http.StatusOK, "GET", "/v1/contacts?q="+ada.email, nil))[0]["id"].(string)
	target := ct.newContact(map[string]any{"name": "Kept"})
	tx := h.begin()
	execTx(t, tx, "lock the thread", "SELECT 1 FROM discussions WHERE id = $1 FOR UPDATE", th.str("id"))
	merged := behind(h, tx, func() response {
		return ct.owner.do("POST", "/v1/contacts/"+target+"/merge", map[string]any{"source_id": from})
	})
	replied := make(chan response, 1)
	go func() {
		replied <- ada.site.do("POST", "/client/v1/discussions/"+th.str("id")+"/posts", map[string]any{"body": "Anyone?"})
	}()
	time.Sleep(200 * time.Millisecond)
	commitTx(t, tx)
	if r := <-merged; r.status != http.StatusOK {
		t.Fatalf("merge: %d %s", r.status, r.raw)
	}
	if r := <-replied; r.status != http.StatusCreated {
		t.Fatalf("reply: %d %s", r.status, r.raw)
	}
	if n := h.count("SELECT count(*) FROM discussion_posts WHERE workspace_id = $1 AND author_contact_id = $2", ct.ws, target); n != 2 {
		t.Fatalf("%d posts are by the merged contact, want 2", n)
	}
}

// A member's reply locks the discussion and then, through a trigger, its board; linking feedback to
// an idea locks the idea and then the conversation.
func TestContactMergeAndDeletionWaitForADiscussionFirst(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	rt := newRoadmapTeam(t, h, true)
	idea := rt.idea(rt.owner, "Dark mode")
	opening := rt.owner.expect(http.StatusOK, "GET", "/v1/discussions/"+idea, nil).body["discussion"].(map[string]any)["opening_post_id"].(string)
	for _, tc := range []struct {
		name string
		do   func(contact, target string) response
	}{
		{"merge", func(contact, target string) response {
			return rt.owner.do("POST", "/v1/contacts/"+target+"/merge", map[string]any{"source_id": contact})
		}},
		{"deletion", func(contact, _ string) response { return rt.owner.do("DELETE", "/v1/contacts/"+contact, nil) }},
	} {
		source, target := rt.member(h, unique("u")), rt.member(h, unique("u"))
		conv := source.start("hello")
		for _, cs := range []contactSession{source, target} {
			cs.expect(http.StatusOK, "PUT", "/client/v1/discussion-posts/"+opening+"/vote", nil)
			cs.expect(http.StatusCreated, "POST", "/client/v1/discussions/"+idea+"/posts", map[string]any{"body": "Please."})
		}
		tx := h.begin()
		execTx(t, tx, "lock the idea", "SELECT 1 FROM discussions WHERE id = $1 FOR UPDATE", idea)
		done := behind(h, tx, func() response { return tc.do(source.contactID, target.contactID) })
		execTx(t, tx, tc.name+" holds the board", "SELECT 1 FROM roadmap_boards WHERE id = $1 FOR UPDATE NOWAIT", rt.board)
		execTx(t, tx, tc.name+" holds a conversation", lockConversation, conv)
		execTx(t, tx, tc.name+" keeps a vote's foreign key from its contact", "SELECT 1 FROM contacts WHERE id = $1 FOR KEY SHARE NOWAIT", source.contactID)
		commitTx(t, tx)
		if r := <-done; r.status >= http.StatusBadRequest {
			t.Fatalf("%s: %d %s", tc.name, r.status, r.raw)
		}
	}
}

func TestDraftRecipientsWaitForAMergeWithNothingLocked(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	r := et.owner.expect(http.StatusCreated, "POST", "/v1/conversations/mail", map[string]any{
		"inbox_id": et.inbox, "to": []string{unique("a") + "@example.org"}, "subject": "Hello", "body": "Hi", "draft": true,
	})
	conv := r.body["conversation"].(map[string]any)
	id := r.body["message"].(map[string]any)["id"].(string)
	tx := h.begin()
	execTx(t, tx, "hold the merge lock", mergeLock, et.ws, conv["contact_id"])
	done := behind(h, tx, func() response {
		return et.owner.do("PATCH", "/v1/messages/"+id, map[string]any{"to": []string{unique("b") + "@example.org"}})
	})
	execTx(t, tx, "the draft holds its conversation while it waits", lockConversation, conv["id"])
	commitTx(t, tx)
	if r := <-done; r.status != http.StatusOK {
		t.Fatalf("draft: %d %s", r.status, r.raw)
	}
}

func TestConfirmationLinkWaitsForItsContactFirst(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	typed := unique("typed") + "@example.com"
	cs, _ := typeEmail(t, h, ct, typed)
	token := confirmLink(t, h.mail.wait(t, typed, 1)[0].Text)
	tx := h.begin()
	execTx(t, tx, "lock the contact", "SELECT 1 FROM contacts WHERE id = $1 FOR UPDATE", cs.contactID)
	done := behind(h, tx, func() response {
		status, _ := confirmStatus(t, h, "POST", token)
		return response{status: status}
	})
	execTx(t, tx, "the link holds its confirmation while it waits", "SELECT 1 FROM email_confirmations WHERE contact_id = $1 FOR UPDATE NOWAIT", cs.contactID)
	execTx(t, tx, "delete the contact", "DELETE FROM contacts WHERE id = $1", cs.contactID)
	commitTx(t, tx)
	if r := <-done; r.status != http.StatusNotFound {
		t.Fatalf("a link of a contact that is gone: %d", r.status)
	}
}

func TestSplitWaitsForAMergeWithNothingLocked(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	source := ct.session(h, map[string]any{})
	conv := source.start("first")
	second := source.expect(http.StatusCreated, "POST", "/client/v1/conversations/"+conv+"/messages", map[string]any{"body": "second", "client_id": unique("c")}).str("id")
	tx := h.begin()
	execTx(t, tx, "hold the merge lock", mergeLock, ct.ws, source.contactID)
	done := behind(h, tx, func() response {
		return ct.owner.do("POST", "/v1/conversations/"+conv+"/split", map[string]any{"message_id": second})
	})
	execTx(t, tx, "the split holds its conversation while it waits", lockConversation, conv)
	commitTx(t, tx)
	if r := <-done; r.status != http.StatusCreated {
		t.Fatalf("split: %d %s", r.status, r.raw)
	}
}

func TestTranscriptOfAContactThatGoesMeanwhile(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	ct.mailChannel()
	cs := ct.session(h, map[string]any{})
	conv := cs.start("hello")
	tx := h.begin()
	execTx(t, tx, "hold the merge lock", mergeLock, ct.ws, cs.contactID)
	execTx(t, tx, "lock the contact", "SELECT 1 FROM contacts WHERE id = $1 FOR UPDATE", cs.contactID)
	done := behind(h, tx, func() response {
		return cs.do("POST", "/client/v1/conversations/"+conv+"/transcript", map[string]any{"email": unique("typed") + "@example.com"})
	})
	execTx(t, tx, "delete the contact", "DELETE FROM contacts WHERE id = $1", cs.contactID)
	commitTx(t, tx)
	if r := <-done; r.status != http.StatusNotFound {
		t.Fatalf("transcript: %d %s", r.status, r.raw)
	}
}

func TestConfirmedTranscriptFollowsAMergedContact(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	ct.mailChannel()
	ct.session(h, map[string]any{"identity_token": ct.token(h, map[string]any{"sub": "u-1"})})
	byMember := func(cs contactSession) {
		target := ct.newContact(map[string]any{"name": "Kept"})
		ct.owner.expect(http.StatusOK, "POST", "/v1/contacts/"+target+"/merge", map[string]any{"source_id": cs.contactID})
	}
	atSignIn := func(cs contactSession) {
		if r := ct.sessionStatus(h, ct.origin, map[string]any{"identity_token": ct.token(h, map[string]any{"sub": "u-1"}), "visitor_id": cs.visitor}); r.status != http.StatusCreated {
			t.Fatalf("sign-in: %d %s", r.status, r.raw)
		}
	}
	for _, tc := range []struct {
		name          string
		before, after func(contactSession)
	}{
		{"merged after the link was followed", nil, byMember},
		{"signed in after the link was followed", nil, atSignIn},
		{"merged before the link was followed", byMember, nil},
	} {
		cs := ct.session(h, map[string]any{})
		conv := cs.start("hello")
		typed := unique("typed") + "@example.com"
		cs.expect(http.StatusAccepted, "POST", "/client/v1/conversations/"+conv+"/transcript", map[string]any{"email": typed})
		link := confirmLink(t, h.mail.wait(t, typed, 1)[0].Text)
		if tc.before != nil {
			tc.before(cs)
		}
		confirmTypedEmail(t, h, link)
		if tc.after != nil {
			tc.after(cs)
		}
		if n := h.runTranscripts(ct.ws); n != 1 {
			t.Errorf("%s: %d transcripts, want 1", tc.name, n)
		}
	}
}

func TestMergeKeepsTheStateOfTheAddressBeingConfirmed(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	kept, _ := typeEmail(t, h, ct, unique("kept")+"@example.com")
	source, _ := typeEmail(t, h, ct, unique("other")+"@example.com")
	ct.owner.expect(http.StatusOK, "POST", "/v1/contacts/"+kept.contactID+"/merge", map[string]any{"source_id": source.contactID})
	got := kept.expect(http.StatusOK, "GET", "/client/v1/session", nil)
	if c, _ := got.body["contact"].(map[string]any)["email_confirmation"].(map[string]any); c["state"] != "sent" {
		t.Fatalf("contact after the merge: %s", got.raw)
	}
}

func TestJobsWaitForAMergeWithNothingLocked(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	ct.mailChannel()
	vip := ct.newTag("vip")
	ct.rule(ct.owner, map[string]any{"name": "VIP", "trigger": "conversation_created", "actions": []map[string]any{tagAction("add_contact_tags", vip)}})
	cs := ct.session(h, map[string]any{})
	conv := cs.start("hello")
	typed := unique("typed") + "@example.com"
	cs.expect(http.StatusAccepted, "POST", "/client/v1/conversations/"+conv+"/transcript", map[string]any{"email": typed})
	confirmTypedEmail(t, h, confirmLink(t, h.mail.wait(t, typed, 1)[0].Text))
	for name, run := range map[string]func(){
		"a rule that tags the contact": func() { h.runAutomations(ct.ws) },
		"a confirmed transcript":       func() { h.runTranscripts(ct.ws) },
	} {
		tx := h.begin()
		execTx(t, tx, "hold the merge lock", mergeLock, ct.ws, cs.contactID)
		done := behind(h, tx, func() response { run(); return response{} })
		execTx(t, tx, name+" holds the conversation while it waits", lockConversation, conv)
		execTx(t, tx, name+" holds the contact while it waits", "SELECT 1 FROM contacts WHERE id = $1 FOR UPDATE NOWAIT", cs.contactID)
		commitTx(t, tx)
		<-done
	}
	expectTags(t, tagsOf(ct.owner, cs.contactID), vip)
	if ev := eventOf(ct.owner, conv, "transcript_sent"); ev == nil {
		t.Fatal("the transcript was not sent")
	}
}

func TestImportsLockContactsInTheOrderOfAMerge(t *testing.T) {
	t.Parallel()
	h := newHarnessWith(t, func(d *api.Deps) { d.Imports.Resolver = importMX{} })
	tm := newTeam(t, h)
	list := tm.owner.expect(http.StatusCreated, "POST", "/v1/lists", map[string]any{"inbox_id": tm.inbox, "name": "News", "double_opt_in": false}).str("id")
	vip := tm.newTag("VIP")
	for base, fields := range map[string]map[string]string{
		"/v1/contact-imports":            nil,
		"/v1/lists/" + list + "/imports": {"attestation": "They agreed.", "consent_source": "Fair"},
	} {
		first, second := unique("a")+"@example.test", unique("b")+"@example.test"
		one, two := tm.newContact(map[string]any{"emails": []string{first}}), tm.newContact(map[string]any{"emails": []string{second}})
		if two < one {
			one, two, first, second = two, one, second, first
		}
		up := tm.owner.uploadImport(base, "email,Tags\n"+second+",VIP\n"+first+",VIP\n", fields)
		if up.status != http.StatusAccepted {
			t.Fatalf("%s: upload %d %s", base, up.status, up.raw)
		}
		runListImports(t, h, tm.ws)
		tm.owner.expect(http.StatusAccepted, "POST", base+"/"+up.str("id")+"/start", nil)
		tx := h.begin()
		execTx(t, tx, "lock the first contact", "SELECT 1 FROM contacts WHERE id = $1 FOR UPDATE", one)
		done := behind(h, tx, func() response { runListImports(t, h, tm.ws); return response{} })
		execTx(t, tx, base+" holds the second contact while it waits for the first", "SELECT 1 FROM contacts WHERE id = $1 FOR UPDATE NOWAIT", two)
		commitTx(t, tx)
		<-done
		for _, c := range []string{one, two} {
			expectTags(t, tagsOf(tm.owner, c), vip)
		}
	}
}

// An unsubscribe marks the subscription and then the delivery it came through, as a merge moves them.
func TestComplaintsLockTheSubscriptionBeforeTheDelivery(t *testing.T) {
	t.Parallel()
	h, bs := newBroadcastHarness(t, nil)
	nt := newNoticeTeam(t, h, bs)
	reader, watcher := unique("reader")+"@example.org", unique("watcher")+"@example.org"
	nt.subscribe(t, reader)
	id := nt.draft(t, nil)
	nt.schedule(t, id)
	nt.run(t)
	nt.subscriber(t, watcher)
	nt.incident(t, map[string]any{"title": "Slow", "message": "Looking.", "publish": true})
	h.clock.Advance(61 * time.Second)
	nt.runNotices(t)
	address := nt.owner.expect(http.StatusOK, "GET", "/v1/channels/"+nt.emailChannel, nil).body["email"].(map[string]any)["address"].(string)
	for table, addr := range map[string]string{"broadcast_deliveries": reader, "status_notice_deliveries": watcher} {
		original := bs.to(addr)[0].Header.Get("Message-Id")
		tx := h.begin()
		execTx(t, tx, "lock the subscription", "SELECT 1 FROM list_subscriptions WHERE workspace_id = $1 AND email = $2 FOR UPDATE", nt.ws, addr)
		done := behind(h, tx, func() response {
			h.ingest(address, arfMail("fbl@mailbox.example", address, original, addr), nil)
			return response{}
		})
		execTx(t, tx, "the complaint holds its delivery while it waits", "SELECT 1 FROM "+table+" WHERE workspace_id = $1 AND email = $2 FOR UPDATE NOWAIT", nt.ws, addr)
		commitTx(t, tx)
		<-done
		if n := h.count("SELECT count(*) FROM "+table+" WHERE workspace_id = $1 AND email = $2 AND state = 'complained'", nt.ws, addr); n != 1 {
			t.Errorf("%s: the complaint was not counted", table)
		}
	}
}
