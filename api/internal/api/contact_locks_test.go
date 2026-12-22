package api_test

import (
	"context"
	"net/http"
	"testing"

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
