package api_test

import (
	"context"
	"io"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/productdevbook/yuva/api/internal/api"
	"github.com/productdevbook/yuva/api/internal/storage"
)

// hiding is a change of the article's visibility that has not committed yet.
func (it internalTeam) hiding(t *testing.T) pgx.Tx {
	t.Helper()
	tx := it.h.begin()
	execTx(t, tx, "lock the center", "SELECT 1 FROM help_centers WHERE id = $1 FOR UPDATE", it.center)
	execTx(t, tx, "hide the article", "UPDATE help_articles SET visibility = 'internal' WHERE id = $1", it.internal)
	return tx
}

func TestSendWaitsForTheVisibilityOfItsArticles(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	it := newInternalTeam(t, h)
	conv := it.session(h, map[string]any{}).start("Where is my refund?")
	path := "/v1/conversations/" + conv + "/messages"
	with := func(extra map[string]any) map[string]any {
		m := map[string]any{"kind": "message", "body": "Here", "article_ids": []string{it.article, it.internal}}
		for k, v := range extra {
			m[k] = v
		}
		return m
	}
	public := func() int {
		return h.count("SELECT count(*) FROM messages WHERE conversation_id = $1 AND direction = 'out' AND NOT draft", conv)
	}

	draft := it.owner.expect(http.StatusCreated, "POST", path, with(map[string]any{"draft": true})).str("id")
	for name, do := range map[string]func() response{
		"a draft": func() response { return it.owner.do("POST", "/v1/messages/"+draft+"/send", nil) },
		"a reply": func() response { return it.owner.do("POST", path, with(nil)) },
	} {
		it.setVisibility(it.owner, it.internal, "public")
		tx := it.hiding(t)
		done := behind(h, tx, do)
		execTx(t, tx, name+" holds the conversation while it waits", lockConversation, conv)
		commitTx(t, tx)
		it.refused(<-done, it.internal)
	}

	it.setVisibility(it.owner, it.internal, "public")
	scheduled := it.owner.expect(http.StatusCreated, "POST", path, with(map[string]any{"send_at": h.clock.Now().Add(time.Hour).UTC().Format(time.RFC3339)})).str("id")
	job := h.scheduledJob(t, it.ws, scheduled)
	h.clock.Advance(time.Hour)
	tx := it.hiding(t)
	due := make(chan error, 1)
	go func() { due <- h.srv.SendScheduled(t.Context(), job, false) }()
	h.waitBehind(tx)
	commitTx(t, tx)
	if err := <-due; err != nil {
		t.Fatal(err)
	}
	if d, at, sendErr := h.sendError(t, it.ws, scheduled); !d || at != nil || !strings.Contains(sendErr, it.internal+" is internal") {
		t.Fatalf("due reply: draft %v scheduled %v error %s", d, at, sendErr)
	}
	if n := public(); n != 0 {
		t.Fatalf("%d messages went out with an internal article", n)
	}
}

func TestVisibilityWaitsForASendInProgress(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	it := newInternalTeam(t, h)
	conv := it.session(h, map[string]any{}).start("Where is my refund?")
	draft := it.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/messages", map[string]any{
		"kind": "message", "body": "Here", "article_ids": []string{it.internal}, "draft": true,
	}).str("id")
	tx := h.begin()
	execTx(t, tx, "lock the conversation", "SELECT 1 FROM conversations WHERE id = $1 FOR UPDATE", conv)
	sent := behind(h, tx, func() response { return it.owner.do("POST", "/v1/messages/"+draft+"/send", nil) })
	other := h.begin()
	if _, err := other.Exec(t.Context(), "SELECT 1 FROM help_articles WHERE id = $1 FOR UPDATE NOWAIT", it.internal); err == nil {
		t.Fatal("the article can change while its card is being sent")
	}
	commitTx(t, tx)
	if r := <-sent; r.status != http.StatusOK {
		t.Fatalf("send: %d %s", r.status, r.raw)
	}
}

func TestCopiedConversationsWaitForTheirArticleWithNothingLocked(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	it := newInternalTeam(t, h)
	cs := it.session(h, map[string]any{})
	say := func(conv, body string) response {
		return cs.do("POST", "/client/v1/conversations/"+conv+"/messages", map[string]any{"body": body, "client_id": unique("c")})
	}
	for _, name := range []string{"split", "message to a trashed conversation"} {
		article := it.owner.expect(http.StatusCreated, "POST", it.help("/articles"), map[string]any{"locale": "en", "title": name, "body": "Text."}).str("id")
		it.owner.expect(http.StatusOK, "POST", it.help("/articles/"+article+"/translations/en/publish"), nil)
		conv := cs.expect(http.StatusCreated, "POST", "/client/v1/conversations", map[string]any{
			"body": "first", "help_article_id": article, "client_id": unique("c"),
		}).body["conversation"].(map[string]any)["id"].(string)
		var do func() response
		if name == "split" {
			second := say(conv, "second").str("id")
			do = func() response {
				return it.owner.do("POST", "/v1/conversations/"+conv+"/split", map[string]any{"message_id": second})
			}
		} else {
			it.owner.expect(http.StatusOK, "DELETE", "/v1/conversations/"+conv, nil)
			do = func() response { return say(conv, "again") }
		}
		tx := h.begin()
		execTx(t, tx, "lock the article", "SELECT 1 FROM help_articles WHERE id = $1 FOR UPDATE", article)
		done := behind(h, tx, do)
		execTx(t, tx, name+": holds the conversation while it waits", lockConversation, conv)
		execTx(t, tx, "delete the article", "DELETE FROM help_articles WHERE id = $1", article)
		commitTx(t, tx)
		if r := <-done; r.status != http.StatusCreated {
			t.Fatalf("%s: %d %s", name, r.status, r.raw)
		}
	}
}

func TestHelpCommentSeesTheArticleAsItIsWhenSaved(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	it := newInternalTeam(t, h)
	rows := func() int {
		return h.count("SELECT (SELECT count(*) FROM conversations WHERE workspace_id = $1) + (SELECT count(*) FROM contacts WHERE workspace_id = $1) + (SELECT count(*) FROM email_confirmations WHERE workspace_id = $1)", it.ws)
	}
	before := rows()
	for _, tc := range []struct {
		name, change, id, undo string
		status                 int
		code                   string
	}{
		{"internal", "UPDATE help_articles SET visibility = 'internal' WHERE id = $1", it.article, "UPDATE help_articles SET visibility = 'public' WHERE id = $1", http.StatusNotFound, ""},
		{"comments off", "UPDATE help_centers SET article_comments = false WHERE id = $1", it.center, "UPDATE help_centers SET article_comments = true WHERE id = $1", http.StatusForbidden, "comments_off"},
		{"center unpublished", "UPDATE help_centers SET published = false WHERE id = $1", it.center, "UPDATE help_centers SET published = true WHERE id = $1", http.StatusNotFound, ""},
		{"article unpublished", "UPDATE help_article_translations SET published_at = NULL, published_title = NULL WHERE article_id = $1", it.article, "UPDATE help_article_translations SET published_at = now(), published_title = title WHERE article_id = $1", http.StatusNotFound, ""},
	} {
		tx := h.begin()
		execTx(t, tx, "lock the center", "SELECT 1 FROM help_centers WHERE id = $1 FOR UPDATE", it.center)
		done := behind(h, tx, func() response {
			a := it.comment("198.51.100.1", url.Values{"comment": {"Too short"}, "email": {unique("reader") + "@example.com"}})
			return response{status: a.status, raw: []byte(a.body)}
		})
		execTx(t, tx, tc.name, tc.change, tc.id)
		commitTx(t, tx)
		if r := <-done; r.status != tc.status || !strings.Contains(string(r.raw), tc.code) {
			t.Fatalf("%s: %d %s", tc.name, r.status, r.raw)
		}
		if n := rows(); n != before {
			t.Fatalf("%s: the comment left %d rows", tc.name, n-before)
		}
		if _, err := h.st.Pool.Exec(t.Context(), tc.undo, tc.id); err != nil {
			t.Fatal(err)
		}
	}
	it.accepted(it.comment("198.51.100.1", url.Values{"comment": {"Too short"}}))
}

func TestArticleFilterNeedsTheArticlesInbox(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ct := newCommentTeam(t, h)
	ct.accepted(ct.comment("198.51.100.1", url.Values{"comment": {"Nothing about sign-on"}}))
	conv := ct.listed(ct.owner, "")[0]["id"].(string)
	ct.owner.expect(http.StatusNoContent, "PUT", "/v1/inboxes/"+ct.inbox+"/members/"+ct.agentID, nil)
	moved := ct.owner.expect(http.StatusOK, "POST", "/v1/conversations/bulk", map[string]any{"conversation_ids": []string{conv}, "inbox_id": ct.inbox})
	if n := h.count("SELECT count(*) FROM conversations WHERE id = $1 AND inbox_id = $2 AND help_article_id = $3", conv, ct.inbox, ct.article); n != 1 {
		t.Fatalf("move: %s", moved.raw)
	}
	view := ct.owner.expect(http.StatusCreated, "POST", "/v1/views", map[string]any{
		"name": "About sign-on", "visibility": "workspace", "filters": map[string]string{"help_article_id": ct.article},
	}).str("id")
	key := h.client()
	key.bearer = ct.owner.expect(http.StatusCreated, "POST", "/v1/api-keys", map[string]any{
		"name": "one inbox", "scopes": []string{"conversations:read"}, "inbox_ids": []string{ct.inbox},
	}).str("secret")

	check := func(name string, c *client, want int) {
		t.Helper()
		for _, query := range []string{"", "&q=Nothing", "&inbox_id=" + ct.inbox, "&kind=feedback"} {
			if got := ct.listed(c, query); len(got) != want {
				t.Errorf("%s lists %d with %q, want %d", name, len(got), query, want)
			}
		}
		if c == key {
			return
		}
		if v := c.expect(http.StatusOK, "GET", "/v1/views/"+view, nil); v.body["count"] != float64(want) {
			t.Errorf("%s counts %v in the view, want %d", name, v.body["count"], want)
		}
	}
	check("the owner", ct.owner, 1)
	check("an agent of both inboxes", ct.agent, 1)
	ct.owner.expect(http.StatusNoContent, "DELETE", "/v1/inboxes/"+ct.chatInbox+"/members/"+ct.agentID, nil)
	check("an agent of the conversation's inbox only", ct.agent, 0)
	check("a key of the conversation's inbox only", key, 0)
	if got := conversationIDs(ct.agent, "?inbox_id="+ct.inbox); len(got) != 1 || got[0] != conv {
		t.Fatalf("the conversation itself is hidden: %v", got)
	}
}

func (it internalTeam) publishedArticle(title string) string {
	it.h.t.Helper()
	id := it.owner.expect(http.StatusCreated, "POST", it.help("/articles"), map[string]any{"locale": "en", "title": title, "body": "Text."}).str("id")
	it.owner.expect(http.StatusOK, "POST", it.help("/articles/"+id+"/translations/en/publish"), nil)
	return id
}

func TestReplyToAConversationTrashedMeanwhile(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	it := newInternalTeam(t, h)
	cs := it.session(h, map[string]any{})
	article := it.publishedArticle("Trashed meanwhile")
	conv := cs.expect(http.StatusCreated, "POST", "/client/v1/conversations", map[string]any{
		"body": "first", "help_article_id": article,
	}).body["conversation"].(map[string]any)["id"].(string)
	tx := h.begin()
	execTx(t, tx, "lock the article", "SELECT 1 FROM help_articles WHERE id = $1 FOR UPDATE", article)
	done := behind(h, tx, func() response {
		return cs.do("POST", "/client/v1/conversations/"+conv+"/messages", map[string]any{"body": "again"})
	})
	execTx(t, tx, "the reply holds the conversation while it waits", lockConversation, conv)
	execTx(t, tx, "trash the conversation", "UPDATE conversations SET trashed_at = now() WHERE id = $1", conv)
	execTx(t, tx, "delete the article", "DELETE FROM help_articles WHERE id = $1", article)
	commitTx(t, tx)
	if r := <-done; r.status != http.StatusCreated {
		t.Fatalf("reply: %d %s", r.status, r.raw)
	}
	if n := h.count("SELECT count(*) FROM messages WHERE workspace_id = $1 AND conversation_id <> $2 AND body = 'again'", it.ws, conv); n != 1 {
		t.Fatalf("%d replies in a new conversation", n)
	}
}

func TestFeedbackSeesTheArticleAsItIsWhenSaved(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	it := newInternalTeam(t, h)
	cs := it.session(h, map[string]any{})
	key := h.client()
	key.bearer = it.owner.expect(http.StatusCreated, "POST", "/v1/api-keys", map[string]any{"name": "site"}).str("secret")
	for name, change := range map[string]string{
		"deleted": "DELETE FROM help_articles WHERE id = $1",
		"hidden":  "UPDATE help_articles SET visibility = 'internal' WHERE id = $1",
	} {
		for _, from := range []string{"feedback", "conversation", "key"} {
			article := it.publishedArticle(name + " for " + from)
			body := name + " before the " + from
			tx := h.begin()
			execTx(t, tx, "lock the center", "SELECT 1 FROM help_centers WHERE id = $1 FOR UPDATE", it.center)
			execTx(t, tx, "lock the article", "SELECT 1 FROM help_articles WHERE id = $1 FOR UPDATE", article)
			done := behind(h, tx, func() response {
				switch from {
				case "feedback":
					return cs.do("POST", "/client/v1/feedback", map[string]any{"body": body, "help_article_id": article, "rating": "up"})
				case "conversation":
					return cs.do("POST", "/client/v1/conversations", map[string]any{"body": body, "help_article_id": article})
				}
				return key.do("POST", "/v1/feedback", map[string]any{
					"inbox_id": it.chatInbox, "contact": map[string]any{"external_id": "u1"}, "category": "other", "body": body, "help_article_id": article,
				})
			})
			execTx(t, tx, name, change, article)
			commitTx(t, tx)
			r := <-done
			saved := h.count("SELECT count(*) FROM messages WHERE workspace_id = $1 AND body = $2", it.ws, body)
			if from == "key" {
				if r.status != http.StatusBadRequest || r.str("code") != "validation_failed" || saved != 0 {
					t.Fatalf("%s: %d %s, %d saved", body, r.status, r.raw, saved)
				}
				continue
			}
			if r.status != http.StatusCreated || saved != 1 {
				t.Fatalf("%s: %d %s, %d saved", body, r.status, r.raw, saved)
			}
			if n := h.count(`SELECT count(*) FROM conversations c JOIN messages m ON m.workspace_id = c.workspace_id AND m.conversation_id = c.id
				WHERE c.workspace_id = $1 AND m.body = $2 AND c.help_article_id IS NULL AND NOT coalesce(c.feedback ?| ARRAY['article', 'rating'], false)`, it.ws, body); n != 1 {
				t.Fatalf("%s: the article stayed on the conversation", body)
			}
		}
	}
}

type uploadHook struct {
	storage.Storage
	mu     sync.Mutex
	keys   []string
	during func()
}

func (u *uploadHook) Put(ctx context.Context, key string, r io.Reader, size int64, contentType string) error {
	u.mu.Lock()
	during := u.during
	u.during = nil
	u.keys = append(u.keys, key)
	u.mu.Unlock()
	if during != nil {
		during()
	}
	return u.Storage.Put(ctx, key, r, size, contentType)
}

func TestFeedbackSentTwiceAtOnceIsSavedOnce(t *testing.T) {
	t.Parallel()
	hook := &uploadHook{}
	h := newHarnessWith(t, func(d *api.Deps) {
		hook.Storage = d.Storage
		d.Storage = hook
	})
	ct := newChatTeam(t, h, "live", true)
	cs := ct.session(h, map[string]any{})
	send := func() response {
		return cs.upload("/client/v1/feedback", map[string]string{"category": "bug", "body": "It breaks", "client_id": "same"}, []file{{"a.txt", "text/plain", []byte("log")}})
	}
	var twin response
	hook.mu.Lock()
	hook.during = func() { twin = send() }
	hook.mu.Unlock()
	first := send()
	if first.status != http.StatusCreated || twin.status != http.StatusCreated {
		t.Fatalf("feedback: %d %s, %d %s", first.status, first.raw, twin.status, twin.raw)
	}
	id := func(r response, what string) any { return r.body[what].(map[string]any)["id"] }
	if id(first, "conversation") != id(twin, "conversation") || id(first, "message") != id(twin, "message") {
		t.Fatalf("two conversations: %s and %s", first.raw, twin.raw)
	}
	if n := h.count("SELECT count(*) FROM conversations WHERE workspace_id = $1", ct.ws); n != 1 {
		t.Fatalf("%d conversations", n)
	}
	kept := 0
	for _, k := range hook.keys {
		if h.stored(k) {
			kept++
		}
	}
	if len(hook.keys) != 2 || kept != 1 {
		t.Fatalf("%d of %d uploads kept", kept, len(hook.keys))
	}
}
