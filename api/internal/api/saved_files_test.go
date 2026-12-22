package api_test

import (
	"context"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync/atomic"
	"testing"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/api"
	"github.com/productdevbook/yuva/api/internal/storage"
)

func (c *client) saveFile(owner string, f file) response {
	c.h.t.Helper()
	return c.uploadAs(owner+"/files", "file", nil, []file{f})
}

func (c *client) savedFile(owner, name string) string {
	c.h.t.Helper()
	r := c.saveFile(owner, file{name, "text/plain", []byte("text of " + name)})
	expectUpload(c.h.t, r, http.StatusCreated, "")
	return r.str("id")
}

func cannedPath(c *client, extra map[string]any) string {
	c.h.t.Helper()
	body := map[string]any{"shortcut": unique("c"), "title": "Price list", "body": "Here it is."}
	for k, v := range extra {
		body[k] = v
	}
	return "/v1/canned-replies/" + c.expect(http.StatusCreated, "POST", "/v1/canned-replies", body).str("id")
}

func macroPath(c *client, visibility string) string {
	c.h.t.Helper()
	return "/v1/macros/" + c.expect(http.StatusCreated, "POST", "/v1/macros", map[string]any{
		"visibility": visibility, "name": "Guide", "shortcut": unique("m"), "body": "The guide.",
	}).str("id")
}

func cannedOf(c *client, path string) map[string]any {
	c.h.t.Helper()
	for _, r := range items(c.expect(http.StatusOK, "GET", "/v1/canned-replies", nil)) {
		if strings.HasSuffix(path, r["id"].(string)) {
			return r
		}
	}
	c.h.t.Fatalf("no %s in the list", path)
	return nil
}

func filenames(list any, key string) []string {
	out := []string{}
	for _, f := range list.([]any) {
		out = append(out, f.(map[string]any)[key].(string))
	}
	return out
}

func (h *harness) savedKeys(ws string) []string {
	h.t.Helper()
	rows, err := h.st.Pool.Query(context.Background(), "SELECT storage_key FROM saved_files WHERE workspace_id = $1", ws)
	if err != nil {
		h.t.Fatal(err)
	}
	defer rows.Close()
	var keys []string
	for rows.Next() {
		var k string
		if err := rows.Scan(&k); err != nil {
			h.t.Fatal(err)
		}
		keys = append(keys, k)
	}
	return keys
}

func (h *harness) checkNoStrayCopies(ws string) {
	h.t.Helper()
	files, err := os.ReadDir(filepath.Join(h.storage.Dir, ws, "attachments"))
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		h.t.Fatal(err)
	}
	if n := h.count("SELECT count(*) FROM attachments WHERE workspace_id = $1", ws); n != len(files) {
		h.t.Fatalf("%d copies are stored for %d attachments", len(files), n)
	}
}

func TestSavedFilesOfCannedReply(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	other := newTeam(t, h)
	path := cannedPath(tm.owner, nil)
	if got := cannedOf(tm.owner, path)["files"].([]any); len(got) != 0 {
		t.Fatalf("a new reply holds %v", got)
	}

	r := tm.owner.saveFile(path, file{"prices.txt", "text/plain", []byte("one euro")})
	expectUpload(t, r, http.StatusCreated, "")
	if r.str("filename") != "prices.txt" || r.str("content_type") != "text/plain" || r.body["size_bytes"] != 8.0 {
		t.Fatalf("stored file: %s", r.raw)
	}
	id := r.str("id")
	if got := cannedOf(tm.agent, path)["files"].([]any); len(got) != 1 || got[0].(map[string]any)["id"] != id {
		t.Fatalf("files an agent sees: %v", got)
	}
	if u := tm.owner.expect(http.StatusOK, "PATCH", path, map[string]any{"title": "Prices"}); len(u.body["files"].([]any)) != 1 {
		t.Fatalf("files after an update: %s", u.raw)
	}
	for _, link := range []string{"", "?workspace_id=" + tm.ws} {
		d := tm.owner.expect(http.StatusOK, "GET", path+"/files/"+id+link, nil)
		if string(d.raw) != "one euro" || d.header.Get("Content-Type") != "text/plain" || d.header.Get("X-Content-Type-Options") != "nosniff" ||
			d.header.Get("Content-Disposition") != "attachment; filename=prices.txt" {
			t.Fatalf("download: %q %v", d.raw, d.header)
		}
	}

	small := file{"a.txt", "text/plain", []byte("a")}
	expectUpload(t, tm.owner.saveFile(path, file{"big.txt", "text/plain", []byte(strings.Repeat("a", testAttachmentMaxBytes+1))}), http.StatusRequestEntityTooLarge, "attachment_too_large")
	expectUpload(t, tm.owner.saveFile(path, file{"a.pdf", "application/pdf", []byte("%PDF-1.4 x")}), http.StatusUnsupportedMediaType, "attachment_type_not_allowed")
	expectUpload(t, tm.owner.saveFile(path, file{"a.png", "image/png", []byte("text")}), http.StatusUnsupportedMediaType, "attachment_type_mismatch")
	expectUpload(t, tm.owner.uploadAs(path+"/files", "file", nil, nil), http.StatusBadRequest, "validation_failed")
	expectUpload(t, tm.owner.uploadAs(path+"/files", "file", nil, []file{small, small}), http.StatusBadRequest, "validation_failed")
	expectUpload(t, tm.owner.uploadAs(path+"/files", "files", nil, []file{small}), http.StatusBadRequest, "validation_failed")

	expectUpload(t, tm.agent.saveFile(path, small), http.StatusForbidden, "forbidden")
	tm.agent.expectProblem(http.StatusForbidden, "forbidden", "GET", path+"/files/"+id, nil)
	tm.agent.expectProblem(http.StatusForbidden, "forbidden", "DELETE", path+"/files/"+id, nil)
	expectUpload(t, other.owner.saveFile(path, small), http.StatusNotFound, "not_found")
	other.owner.expectProblem(http.StatusNotFound, "not_found", "GET", path+"/files/"+id, nil)
	other.owner.expectProblem(http.StatusNotFound, "not_found", "DELETE", path+"/files/"+id, nil)
	tm.owner.expectProblem(http.StatusNotFound, "not_found", "GET", cannedPath(tm.owner, nil)+"/files/"+id, nil)
	tm.owner.expectProblem(http.StatusNotFound, "not_found", "DELETE", cannedPath(tm.owner, nil)+"/files/"+id, nil)

	reader := h.client()
	reader.bearer = apiKey(tm.owner, "reader", "conversations:read")
	expectUpload(t, reader.saveFile(path, small), http.StatusForbidden, "insufficient_scope")
	writer := h.client()
	writer.bearer = apiKey(tm.owner, "writer", "conversations:read", "canned_replies:write")
	savedBy := func() any { return cannedOf(tm.owner, path)["saved_by"].(map[string]any)["type"] }
	if got := savedBy(); got != "member" {
		t.Fatalf("saved by %v before the key's file", got)
	}
	added := writer.savedFile(path, "key.txt")
	if got := savedBy(); got != "api_key" {
		t.Fatalf("saved by %v after the key's file", got)
	}
	tm.owner.expect(http.StatusOK, "PATCH", path, map[string]any{"title": "Prices 2"})
	if got := savedBy(); got != "api_key" {
		t.Fatalf("a rename approved the key's file: %v", got)
	}
	tm.owner.savedFile(path, "owner.txt")
	if got := savedBy(); got != "member" {
		t.Fatalf("saved by %v after the owner's file", got)
	}
	writer.expect(http.StatusNoContent, "DELETE", path+"/files/"+added, nil)
	if got := savedBy(); got != "api_key" {
		t.Fatalf("saved by %v after the key removed a file", got)
	}
	writer.expectProblem(http.StatusNotFound, "not_found", "DELETE", path+"/files/"+added, nil)

	results := make(chan int, 12)
	for i := range cap(results) {
		go func() {
			results <- tm.owner.saveFile(path, file{fmt.Sprintf("%d.txt", i), "text/plain", []byte("x")}).status
		}()
	}
	created := 0
	for range cap(results) {
		if <-results == http.StatusCreated {
			created++
		}
	}
	if n := len(cannedOf(tm.owner, path)["files"].([]any)); created != 8 || n != 10 {
		t.Fatalf("%d files added side by side, the reply holds %d", created, n)
	}
	if r := tm.owner.saveFile(path, small); r.status != http.StatusBadRequest || r.str("code") != "validation_failed" || r.str("detail") != "a saved reply holds at most 10 files" {
		t.Fatalf("an eleventh file: %d %s", r.status, r.raw)
	}
}

func TestRenamingACannedReplyKeepsTheBodySavedMeanwhile(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	ctx := context.Background()
	key := h.client()
	key.bearer = apiKey(tm.owner, "writer", "conversations:read", "canned_replies:write")
	path := cannedPath(key, map[string]any{"body": "The key's text"})
	tx, err := h.st.Pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, `UPDATE canned_replies SET body = 'The owner''s text', saved_by_kind = 'member', saved_by_api_key_id = NULL,
		saved_by_member_id = (SELECT id FROM members WHERE workspace_id = $1 AND role = 'owner') WHERE workspace_id = $1 AND id = $2`, tm.ws, strings.TrimPrefix(path, "/v1/canned-replies/")); err != nil {
		t.Fatal(err)
	}
	done := make(chan response, 1)
	go func() { done <- key.do("PATCH", path, map[string]any{"title": "Renamed"}) }()
	waiting := false
	for range 200 {
		if err := h.st.Pool.QueryRow(ctx, "SELECT EXISTS (SELECT 1 FROM pg_locks WHERE NOT granted AND $1 = ANY(pg_blocking_pids(pid)))", int32(tx.Conn().PgConn().PID())).Scan(&waiting); err != nil {
			t.Fatal(err)
		}
		if waiting {
			break
		}
		time.Sleep(20 * time.Millisecond)
	}
	if !waiting {
		t.Fatal("the rename does not wait for the owner's edit")
	}
	if err := tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	if r := <-done; r.status != http.StatusOK {
		t.Fatalf("rename: %d %s", r.status, r.raw)
	}
	got := cannedOf(tm.owner, path)
	if got["body"] != "The owner's text" || got["title"] != "Renamed" || got["saved_by"].(map[string]any)["type"] != "member" {
		t.Fatalf("after the rename: %v", got)
	}
}

func TestSavedFileWhoseOwnerMovedDuringTheUpload(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	second := tm.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Second", "slug": unique("second")}).body["inbox"].(map[string]any)["id"].(string)
	key := h.client()
	key.bearer = tm.owner.expect(http.StatusCreated, "POST", "/v1/api-keys", map[string]any{"name": "limited", "inbox_ids": []string{tm.inbox}, "scopes": []string{"conversations:read", "canned_replies:write"}}).str("secret")
	canned, macro := cannedPath(tm.owner, map[string]any{"inbox_ids": []string{tm.inbox}}), macroPath(tm.owner, "shared")
	tm.owner.expect(http.StatusOK, "PATCH", macro, map[string]any{"inbox_ids": []string{tm.inbox}})
	for table, path := range map[string]string{"canned_replies": canned, "macros": macro} {
		id := path[strings.LastIndex(path, "/")+1:]
		kept := key.savedFile(path, "before.txt")
		for name, do := range map[string]func() response{
			"upload": func() response { return key.saveFile(path, file{"late.txt", "text/plain", []byte("late")}) },
			"delete": func() response { return key.do("DELETE", path+"/files/"+kept, nil) },
		} {
			tx := h.begin()
			execTx(t, tx, "move", "UPDATE "+table+" SET inbox_ids = ARRAY[$3::uuid] WHERE workspace_id = $1 AND id = $2", tm.ws, id, second)
			done := behind(h, tx, do)
			commitTx(t, tx)
			if r := <-done; r.status != http.StatusNotFound {
				t.Errorf("%s in %s: %d %s", name, table, r.status, r.raw)
			}
			tm.owner.expect(http.StatusOK, "PATCH", path, map[string]any{"inbox_ids": []string{tm.inbox}})
		}
	}
	if n := h.count("SELECT count(*) FROM saved_files WHERE workspace_id = $1 AND filename = 'before.txt'", tm.ws); n != 2 || len(h.savedKeys(tm.ws)) != 2 {
		t.Errorf("%d of %d files are the ones from before", n, len(h.savedKeys(tm.ws)))
	}
}

func TestSavedReplyThatMovedBeforeItsWrite(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	second := tm.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Second", "slug": unique("second")}).body["inbox"].(map[string]any)["id"].(string)
	key := h.client()
	key.bearer = tm.owner.expect(http.StatusCreated, "POST", "/v1/api-keys", map[string]any{"name": "limited", "inbox_ids": []string{tm.inbox}, "scopes": []string{"conversations:read", "canned_replies:write"}}).str("secret")
	canned, macro := cannedPath(tm.owner, map[string]any{"inbox_ids": []string{tm.inbox}}), macroPath(tm.owner, "shared")
	tm.owner.expect(http.StatusOK, "PATCH", macro, map[string]any{"inbox_ids": []string{tm.inbox}})
	for table, path := range map[string]string{"canned_replies": canned, "macros": macro} {
		id := path[strings.LastIndex(path, "/")+1:]
		tm.owner.savedFile(path, "kept.txt")
		moved := func(to string, do func() response) response {
			tx := h.begin()
			execTx(t, tx, "move", "UPDATE "+table+" SET inbox_ids = $3::uuid[] WHERE workspace_id = $1 AND id = $2", tm.ws, id, to)
			done := behind(h, tx, do)
			commitTx(t, tx)
			return <-done
		}
		for name, do := range map[string]func() response{
			"update": func() response { return key.do("PATCH", path, map[string]any{"body": "Taken over"}) },
			"scope":  func() response { return key.do("PATCH", path, map[string]any{"inbox_ids": []string{tm.inbox}}) },
			"delete": func() response { return key.do("DELETE", path, nil) },
		} {
			if r := moved("{"+second+"}", do); r.status != http.StatusNotFound {
				t.Errorf("%s in %s: %d %s", name, table, r.status, r.raw)
			}
			if n := h.count("SELECT count(*) FROM "+table+" WHERE workspace_id = $1 AND id = $2 AND inbox_ids = ARRAY[$3::uuid] AND body <> 'Taken over'", tm.ws, id, second); n != 1 {
				t.Errorf("%s in %s changed it", name, table)
			}
			tm.owner.expect(http.StatusOK, "PATCH", path, map[string]any{"inbox_ids": []string{tm.inbox}})
		}
		r := moved("{"+tm.inbox+","+second+"}", func() response {
			return key.do("PATCH", path, map[string]any{"inbox_ids": []string{tm.inbox}})
		})
		if r.status != http.StatusOK || strings.Contains(string(r.raw), second) {
			t.Errorf("scope of %s: %d %s", table, r.status, r.raw)
		}
		if n := h.count("SELECT count(*) FROM "+table+" WHERE workspace_id = $1 AND id = $2 AND $3::uuid = ANY (inbox_ids)", tm.ws, id, second); n != 1 {
			t.Errorf("%s lost the inbox its writer does not see", table)
		}
	}
	if n := len(h.savedKeys(tm.ws)); n != 2 {
		t.Errorf("%d files left", n)
	}
}

func TestSavedFilesOfMacro(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	other := newTeam(t, h)
	small := file{"a.txt", "text/plain", []byte("a")}
	shared := macroPath(tm.owner, "shared")
	id := tm.owner.savedFile(shared, "guide.txt")
	if got := filenames(tm.agent.expect(http.StatusOK, "GET", shared, nil).body["files"], "filename"); !slices.Equal(got, []string{"guide.txt"}) {
		t.Fatalf("files of the macro: %v", got)
	}
	if got := filenames(items(tm.owner.expect(http.StatusOK, "GET", "/v1/macros", nil))[0]["files"], "id"); !slices.Equal(got, []string{id}) {
		t.Fatalf("files in the list: %v", got)
	}
	expectUpload(t, tm.agent.saveFile(shared, small), http.StatusForbidden, "forbidden")
	tm.agent.expectProblem(http.StatusForbidden, "forbidden", "GET", shared+"/files/"+id, nil)
	tm.agent.expectProblem(http.StatusForbidden, "forbidden", "DELETE", shared+"/files/"+id, nil)
	expectUpload(t, other.owner.saveFile(shared, small), http.StatusNotFound, "not_found")
	other.owner.expectProblem(http.StatusNotFound, "not_found", "GET", shared+"/files/"+id, nil)

	own := macroPath(tm.agent, "personal")
	mine := tm.agent.savedFile(own, "mine.txt")
	if d := tm.agent.expect(http.StatusOK, "GET", own+"/files/"+mine, nil); string(d.raw) != "text of mine.txt" {
		t.Fatalf("download: %q", d.raw)
	}
	expectUpload(t, tm.owner.saveFile(own, small), http.StatusNotFound, "not_found")
	tm.owner.expectProblem(http.StatusNotFound, "not_found", "GET", own+"/files/"+mine, nil)
	tm.agent.expect(http.StatusNoContent, "DELETE", own+"/files/"+mine, nil)
	if got := tm.agent.expect(http.StatusOK, "PATCH", own, map[string]any{"name": "Mine"}).body["files"].([]any); len(got) != 0 {
		t.Fatalf("files after removal: %v", got)
	}
}

func TestDraftsOnlyGrantChangesNoSavedFiles(t *testing.T) {
	h := newHarness(t)
	tm := newTeam(t, h)
	canned, macro := cannedPath(tm.owner, nil), macroPath(tm.owner, "personal")
	redirect := "http://127.0.0.1:33418/callback"
	app := h.client()
	app.bearer = h.oauthTokenApproving(tm.owner, tm.ws, "Member App", testOrigin, []string{"canned_replies:write", "conversations:read", "conversations:write"}, redirect, redirect, map[string]any{"drafts_only": true})
	for _, path := range []string{canned, macro} {
		id := tm.owner.savedFile(path, "a.txt")
		expectUpload(t, app.saveFile(path, file{"b.txt", "text/plain", []byte("b")}), http.StatusForbidden, "bot_sending_disabled")
		app.expectProblem(http.StatusForbidden, "bot_sending_disabled", "DELETE", path+"/files/"+id, nil)
		app.expect(http.StatusOK, "GET", path+"/files/"+id, nil)
	}
	if n := len(h.savedKeys(tm.ws)); n != 2 {
		t.Fatalf("%d files left", n)
	}
}

func TestMessageCopiesSavedFiles(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newChatTeam(t, h, "live", true)
	other := newTeam(t, h)
	cs := ct.session(h, map[string]any{})
	conv := cs.start("Prices?")
	path := "/v1/conversations/" + conv + "/messages"
	canned, macro := cannedPath(ct.owner, nil), macroPath(ct.owner, "shared")
	first, second := ct.owner.savedFile(canned, "prices.txt"), ct.owner.savedFile(macro, "guide.txt")

	send := func(c *client, extra map[string]any) response {
		t.Helper()
		body := map[string]any{"kind": "message", "body": "Here."}
		for k, v := range extra {
			body[k] = v
		}
		return c.do("POST", path, body)
	}
	gone := func(r response, id string) {
		t.Helper()
		if r.status != http.StatusUnprocessableEntity || r.str("code") != "saved_file_gone" || r.str("field") != id ||
			r.str("detail") != "a saved file no longer exists; remove it and add it again" {
			t.Fatalf("want saved_file_gone for %s, got %d %s", id, r.status, r.raw)
		}
	}

	repeat := map[string]any{"client_id": "once", "body": "", "saved_file_ids": []string{second, first, second}}
	sent := send(ct.agent, repeat)
	if sent.status != http.StatusCreated || !slices.Equal(filenames(sent.body["attachments"], "filename"), []string{"guide.txt", "prices.txt"}) {
		t.Fatalf("message with saved files: %d %s", sent.status, sent.raw)
	}
	up := ct.agent.upload(path, map[string]string{"kind": "message", "body": "Both", "saved_file_ids": first}, []file{{"own.txt", "text/plain", []byte("own")}})
	if up.status != http.StatusCreated || !slices.Equal(filenames(up.body["attachments"], "filename"), []string{"own.txt", "prices.txt"}) {
		t.Fatalf("multipart with a saved file: %d %s", up.status, up.raw)
	}
	draft := send(ct.agent, map[string]any{"draft": true, "saved_file_ids": []string{first}})
	if draft.status != http.StatusCreated || len(draft.body["attachments"].([]any)) != 1 {
		t.Fatalf("draft with a saved file: %d %s", draft.status, draft.raw)
	}
	for _, m := range cs.expect(http.StatusOK, "GET", "/client/v1/conversations/"+conv+"/messages", nil).body["items"].([]any) {
		if m := m.(map[string]any); m["id"] == sent.str("id") && len(m["attachments"].([]any)) != 2 {
			t.Fatalf("the contact sees %v", m)
		}
	}

	personal := ct.owner.savedFile(macroPath(ct.owner, "personal"), "mine.txt")
	hidden := ct.owner.savedFile(cannedPath(ct.owner, map[string]any{"inbox_ids": []string{ct.inbox}}), "hidden.txt")
	theirs := other.owner.savedFile(cannedPath(other.owner, nil), "theirs.txt")
	for _, id := range []string{personal, hidden, theirs, uuid.New().String()} {
		gone(send(ct.agent, map[string]any{"saved_file_ids": []string{first, id}}), id)
	}
	many := make([]string, 11)
	for i := range many {
		many[i] = uuid.New().String()
	}
	if r := send(ct.agent, map[string]any{"saved_file_ids": many}); r.status != http.StatusBadRequest || r.str("code") != "validation_failed" {
		t.Fatalf("eleven saved files: %d %s", r.status, r.raw)
	}
	expectUpload(t, ct.agent.upload(path, map[string]string{"kind": "message", "saved_file_ids": first}, slices.Repeat([]file{{"a.txt", "text/plain", []byte("a")}}, 10)),
		http.StatusBadRequest, "validation_failed")

	chPath := "/v1/channels/" + ct.channel
	ct.owner.expect(http.StatusOK, "PATCH", chPath, map[string]any{"attachments": map[string]any{"max_bytes": 5}})
	expectUpload(t, send(ct.agent, map[string]any{"saved_file_ids": []string{first}}), http.StatusRequestEntityTooLarge, "attachment_too_large")
	ct.owner.expect(http.StatusOK, "PATCH", chPath, map[string]any{"attachments": map[string]any{"max_bytes": nil, "types": []string{"image/png"}}})
	expectUpload(t, send(ct.agent, map[string]any{"saved_file_ids": []string{first}}), http.StatusUnsupportedMediaType, "attachment_type_not_allowed")
	ct.owner.expect(http.StatusOK, "PATCH", chPath, map[string]any{"attachments": map[string]any{"types": nil}})

	h.checkNoStrayCopies(ct.ws)
	copies, saved := h.storedKeys(ct.ws), h.savedKeys(ct.ws)
	if len(copies) != 5 || len(saved) != 4 {
		t.Fatalf("%d copies of %d saved files", len(copies), len(saved))
	}
	ct.owner.expect(http.StatusNoContent, "DELETE", canned, nil)
	ct.owner.expect(http.StatusNoContent, "DELETE", macro+"/files/"+second, nil)
	kept := h.savedKeys(ct.ws)
	h.checkDeletesQueued(ct.ws, slices.DeleteFunc(slices.Clone(saved), func(k string) bool { return slices.Contains(kept, k) }))
	for _, k := range append(copies, kept...) {
		if !h.stored(k) {
			t.Fatalf("%s went with the saved files", k)
		}
	}
	gone(send(ct.agent, map[string]any{"saved_file_ids": []string{second}}), second)
	if r := send(ct.agent, repeat); r.status != http.StatusOK || r.str("id") != sent.str("id") || len(r.body["attachments"].([]any)) != 2 {
		t.Fatalf("a repeat after the files went: %d %s", r.status, r.raw)
	}
	at := sent.body["attachments"].([]any)[1].(map[string]any)["id"].(string)
	if d := ct.agent.expect(http.StatusOK, "GET", "/v1/attachments/"+at, nil); string(d.raw) != "text of prices.txt" {
		t.Fatalf("the sent copy: %q", d.raw)
	}
}

// openHook runs hook once, before the first read of a saved file after it is set.
type openHook struct {
	storage.Storage
	hook atomic.Pointer[func()]
}

func (o *openHook) Open(ctx context.Context, key string) (io.ReadCloser, error) {
	if strings.Contains(key, "/saved-files/") {
		if f := o.hook.Swap(nil); f != nil {
			(*f)()
		}
	}
	return o.Storage.Open(ctx, key)
}

func TestRuleReplyCarriesSavedFiles(t *testing.T) {
	t.Parallel()
	hook := &openHook{}
	h := newHarnessWith(t, func(d *api.Deps) {
		hook.Storage = d.Storage
		d.Storage = hook
	})
	et := newEmailTeam(t, h, false)
	path := cannedPath(et.owner, nil)
	et.owner.savedFile(path, "prices.txt")
	second := et.owner.savedFile(path, "terms.txt")
	rule := et.rule(et.owner, map[string]any{"name": "Prices", "trigger": "message_received", "actions": []map[string]any{
		{"type": "send_reply", "canned_reply_id": strings.TrimPrefix(path, "/v1/canned-replies/")}}})
	run := func() (map[string]any, map[string]any) {
		t.Helper()
		conv := et.open(h, unique("customer")+"@example.net", "Prices?", map[string]string{"Authentication-Results": dmarcPass("example.net")})
		h.runAutomations(et.ws)
		replies := byRule(messages(et.owner, conv), "message")
		if len(replies) > 1 {
			t.Fatalf("%d replies", len(replies))
		}
		if len(replies) == 0 {
			return ruleRuns(et.owner, rule)[0], nil
		}
		return ruleRuns(et.owner, rule)[0], replies[0]
	}
	refused := func(code string) {
		t.Helper()
		r, m := run()
		if m != nil || r["outcome"] != "failed" || r["error"] != code {
			t.Fatalf("want a run failed with %s, got %v", code, r)
		}
		h.checkNoStrayCopies(et.ws)
	}

	_, m := run()
	if m == nil || !slices.Equal(filenames(m["attachments"], "filename"), []string{"prices.txt", "terms.txt"}) {
		t.Fatalf("rule reply: %v", m)
	}
	before := h.smtp.count()
	h.sendQueued(t, et.ws, m["id"].(string))
	if h.smtp.count() != before+1 {
		t.Fatal("the rule reply was not e-mailed")
	}
	if sent, _ := h.smtp.last(t); !strings.Contains(string(sent.raw), "prices.txt") || !strings.Contains(string(sent.raw), "terms.txt") {
		t.Fatalf("the mail lacks the files: %s", sent.raw)
	}

	chPath := "/v1/channels/" + et.channel
	et.owner.expect(http.StatusOK, "PATCH", chPath, map[string]any{"attachments": map[string]any{"max_bytes": 5}})
	refused("attachment_too_large")
	et.owner.expect(http.StatusOK, "PATCH", chPath, map[string]any{"attachments": map[string]any{"max_bytes": nil}})

	removed := func() { et.owner.expect(http.StatusNoContent, "DELETE", path+"/files/"+second, nil) }
	hook.hook.Store(&removed)
	if _, m = run(); m == nil || !slices.Equal(filenames(m["attachments"], "filename"), []string{"prices.txt"}) {
		t.Fatalf("a file removed while the rule ran: %v", m)
	}

	writer := h.client()
	writer.bearer = apiKey(et.owner, "writer", "canned_replies:write")
	sneaked := func() { writer.savedFile(path, "key.txt") }
	hook.hook.Store(&sneaked)
	refused("bot_sending_disabled")
	et.owner.expect(http.StatusOK, "PATCH", path, map[string]any{"body": "Here, says the owner."})
	if _, m = run(); m == nil || len(m["attachments"].([]any)) != 2 {
		t.Fatalf("after the owner saved the reply again: %v", m)
	}
	h.checkNoStrayCopies(et.ws)

	for _, k := range h.savedKeys(et.ws) {
		if err := h.storage.Delete(context.Background(), k); err != nil {
			t.Fatal(err)
		}
	}
	refused("saved_file_gone")
}

func TestSavedFilesGoWithTheirOwner(t *testing.T) {
	t.Parallel()
	h := newHarness(t)

	t.Run("macro", func(t *testing.T) {
		tm := newTeam(t, h)
		path := macroPath(tm.owner, "shared")
		tm.owner.savedFile(path, "a.txt")
		keys := h.savedKeys(tm.ws)
		tm.owner.expect(http.StatusNoContent, "DELETE", path, nil)
		h.checkDeletesQueued(tm.ws, keys)
	})
	t.Run("inbox", func(t *testing.T) {
		tm := newTeam(t, h)
		tm.owner.savedFile(cannedPath(tm.owner, map[string]any{"inbox_ids": []string{tm.inbox}}), "a.txt")
		macro := macroPath(tm.owner, "shared")
		tm.owner.expect(http.StatusOK, "PATCH", macro, map[string]any{"inbox_ids": []string{tm.inbox}})
		tm.owner.savedFile(macro, "b.txt")
		keys := h.savedKeys(tm.ws)
		tm.owner.savedFile(cannedPath(tm.owner, nil), "kept.txt")
		tm.owner.expect(http.StatusNoContent, "DELETE", "/v1/inboxes/"+tm.inbox, nil)
		h.checkDeletesQueued(tm.ws, keys)
		if kept := h.savedKeys(tm.ws); len(kept) != 1 || !h.stored(kept[0]) {
			t.Fatalf("files left: %v", kept)
		}
	})
	t.Run("member", func(t *testing.T) {
		tm := newTeam(t, h)
		tm.agent.savedFile(macroPath(tm.agent, "personal"), "a.txt")
		keys := h.savedKeys(tm.ws)
		tm.owner.expect(http.StatusNoContent, "DELETE", "/v1/members/"+tm.agentID, nil)
		h.checkDeletesQueued(tm.ws, keys)
	})
	t.Run("account", func(t *testing.T) {
		tm := newTeam(t, h)
		tm.agent.savedFile(macroPath(tm.agent, "personal"), "a.txt")
		keys := h.savedKeys(tm.ws)
		tm.agent.expect(http.StatusNoContent, "DELETE", "/v1/me", map[string]any{"email": personEmail(tm.agent)})
		h.checkDeletesQueued(tm.ws, keys)
	})
	t.Run("workspace", func(t *testing.T) {
		tm := newTeam(t, h)
		tm.owner.savedFile(cannedPath(tm.owner, nil), "a.txt")
		keys := h.savedKeys(tm.ws)
		name := tm.owner.expect(http.StatusOK, "GET", "/v1/workspace", nil).str("name")
		tm.owner.expect(http.StatusAccepted, "DELETE", "/v1/workspace", map[string]any{"name": name})
		if _, err := h.srv.PurgeWorkspace(context.Background(), uuid.MustParse(tm.ws), 0); err != nil {
			t.Fatal(err)
		}
		h.checkDeletesQueued(tm.ws, keys)
	})
}

func TestRuleReplyWithFilesAndTagsWaitsForTheConversation(t *testing.T) {
	h := privateHarness(t)
	et := newEmailTeam(t, h, false)
	path := cannedPath(et.owner, nil)
	et.owner.savedFile(path, "prices.txt")
	vip := et.newTag("vip")
	rule := et.rule(et.owner, map[string]any{"name": "Prices", "trigger": "message_received", "actions": []map[string]any{
		{"type": "send_reply", "canned_reply_id": strings.TrimPrefix(path, "/v1/canned-replies/")}, tagAction("add_contact_tags", vip)}})
	conv := et.open(h, unique("customer")+"@example.net", "Prices?", map[string]string{"Authentication-Results": dmarcPass("example.net")})
	ctx := t.Context()
	tx, err := h.st.Pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(context.Background()) }()
	if _, err := tx.Exec(ctx, "SELECT 1 FROM conversations WHERE id = $1 FOR UPDATE", conv); err != nil {
		t.Fatal(err)
	}
	done := make(chan error, 1)
	job := h.automationJobs(et.ws)[0]
	go func() { done <- h.srv.RunAutomations(ctx, job) }()
	waitBlocked(t, h, "%name: LockConversation :one%")
	if err := tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	if err := <-done; err != nil {
		t.Fatal(err)
	}
	replies := byRule(messages(et.owner, conv), "message")
	if len(replies) != 1 || !slices.Equal(filenames(replies[0]["attachments"], "filename"), []string{"prices.txt"}) {
		t.Fatalf("replies %v", replies)
	}
	expectTags(t, tagsOf(et.owner, et.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+conv, nil).str("contact_id")), vip)
	if runs := ruleRuns(et.owner, rule); len(runs) != 1 || runs[0]["outcome"] != "applied" {
		t.Fatalf("runs %v", runs)
	}
	h.checkNoStrayCopies(et.ws)
}
