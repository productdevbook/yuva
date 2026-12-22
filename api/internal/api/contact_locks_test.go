package api_test

import (
	"context"
	"net/http"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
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
	elsewhere := ct.session(h, map[string]any{}).start("someone else's")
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
		for _, row := range []struct {
			table, insert, column string
			more                  []any
		}{
			{"contact_notes", "INSERT INTO contact_notes (id, workspace_id, contact_id, body, created_at) VALUES (gen_random_uuid(), $1, $2, 'late', now())", "contact_id", nil},
			{"contact_emails", "INSERT INTO contact_emails (workspace_id, contact_id, email, position) VALUES ($1, $2, $3, 0)", "contact_id", []any{unique("late") + "@example.org"}},
			{"contact_tag_assignments", "INSERT INTO contact_tag_assignments (workspace_id, contact_id, tag_id) VALUES ($1, $2, $3)", "contact_id", []any{ct.newTag(unique("tag"))}},
			{"push_devices", "INSERT INTO push_devices (id, workspace_id, contact_id, channel_id, platform, token, app_id, created_at, updated_at) VALUES (gen_random_uuid(), $1, $2, $3, 'ios', $4, 'app', now(), now())", "contact_id", []any{ct.channel, unique("token")}},
			{"list_subscriptions", "INSERT INTO list_subscriptions (id, workspace_id, contact_id, list_id, email, state, source, created_at, updated_at) VALUES (gen_random_uuid(), $1, $2, $3, $4, 'pending', 'form', now(), now())", "contact_id", []any{list, unique("sub") + "@example.org"}},
			{"spam_senders", "INSERT INTO spam_senders (workspace_id, contact_id, inbox_id, created_at) VALUES ($1, $2, $3, now())", "contact_id", []any{ct.chatInbox}},
			{"out_of_office_replies", "INSERT INTO out_of_office_replies (workspace_id, contact_id, inbox_id, sent_at) VALUES ($1, $2, $3, now())", "contact_id", []any{ct.chatInbox}},
			{"messages", "INSERT INTO messages (id, workspace_id, author_contact_id, conversation_id, kind, direction, author_type, body, created_at) VALUES (gen_random_uuid(), $1, $2, $3, 'message', 'in', 'contact', 'late', now())", "body = 'late' AND author_contact_id", []any{elsewhere}},
		} {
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

func TestRatingWaitsForAMergeWithNothingLocked(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	source := ct.session(h, map[string]any{})
	conv := source.start("rate me")
	tx := h.begin()
	execTx(t, tx, "hold the merge lock", "SELECT pg_advisory_xact_lock(hashtextextended('yuva_spam_sender:' || $1::uuid::text || ':' || $2::uuid::text, 0))", ct.ws, source.contactID)
	done := behind(h, tx, func() response {
		return source.do("POST", "/client/v1/conversations/"+conv+"/rating", map[string]any{"rating": "good"})
	})
	execTx(t, tx, "the rating holds its conversation while it waits", "SELECT 1 FROM conversations WHERE id = $1 FOR UPDATE NOWAIT", conv)
	commitTx(t, tx)
	if r := <-done; r.status >= http.StatusInternalServerError {
		t.Fatalf("rating: %d %s", r.status, r.raw)
	}
}
