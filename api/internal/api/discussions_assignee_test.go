package api_test

import (
	"net/http"
	"strings"
	"testing"
)

func openingPost(c *client, id string) string {
	return c.expect(http.StatusOK, "GET", "/v1/discussions/"+id, nil).body["discussion"].(map[string]any)["opening_post_id"].(string)
}

func TestIdeaMerge(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	rt := newRoadmapTeam(t, h, true)
	other := newRoadmapTeam(t, h, true)
	src, dst := rt.idea(rt.owner, "Dark theme"), rt.idea(rt.agent, "Dark mode")
	srcOp, dstOp := openingPost(rt.owner, src), openingPost(rt.owner, dst)
	bo, cy := rt.member(h, "user-2"), rt.member(h, "user-3")
	for _, op := range []string{srcOp, dstOp} {
		bo.expect(http.StatusOK, "PUT", "/client/v1/discussion-posts/"+op+"/vote", nil)
	}
	cy.expect(http.StatusOK, "PUT", "/client/v1/discussion-posts/"+srcOp+"/vote", nil)
	newReader(h, rt.chatTeam, "Ada Lovelace").site.expect(http.StatusOK, "PUT", "/client/v1/discussion-posts/"+srcOp+"/vote", nil)
	rt.agent.expect(http.StatusOK, "PUT", "/v1/discussion-posts/"+srcOp+"/vote", nil)
	conv := rt.feedback(h)
	rt.agent.expect(http.StatusNoContent, "PUT", "/v1/discussions/"+src+"/conversations/"+conv, nil)

	rt.agent.expectProblem(http.StatusForbidden, "forbidden", "POST", "/v1/discussions/"+src+"/merge", map[string]any{"target_id": dst})
	other.owner.expectProblem(http.StatusNotFound, "not_found", "POST", "/v1/discussions/"+src+"/merge", map[string]any{"target_id": dst})
	rt.owner.expectProblem(http.StatusBadRequest, "validation_failed", "POST", "/v1/discussions/"+src+"/merge", map[string]any{"target_id": src})
	foreign := other.idea(other.owner, "Elsewhere")
	rt.owner.expectProblem(http.StatusNotFound, "not_found", "POST", "/v1/discussions/"+src+"/merge", map[string]any{"target_id": foreign})

	digests := len(h.jobs("discussion_digest", rt.ws))
	out := rt.owner.expect(http.StatusOK, "POST", "/v1/discussions/"+src+"/merge", map[string]any{"target_id": dst})
	if n := len(h.jobs("discussion_digest", rt.ws)); n != digests {
		t.Fatalf("merging queued %d follower e-mails", n-digests)
	}
	if out.str("id") != dst || out.body["votes"] != float64(3) || out.body["linked_count"] != float64(1) {
		t.Fatalf("target after merge %s", out.raw)
	}
	if n := h.count("SELECT count(*) FROM discussion_votes WHERE post_id = $1", srcOp); n != 0 {
		t.Fatalf("%d votes stay on the merged idea", n)
	}
	if n := h.count("SELECT vote_count FROM discussions WHERE id = $1", dst); n != 3 {
		t.Fatalf("vote count on the target %d, want 3: one per voter, none from its author", n)
	}
	if n := h.count("SELECT count(*) FROM discussion_follows WHERE discussion_id = $1", dst); n != 3 {
		t.Fatalf("%d followers on the target", n)
	}
	if n := h.count("SELECT count(*) FROM discussion_follows WHERE discussion_id = $1", src); n != 0 {
		t.Fatalf("%d followers stay on the merged idea", n)
	}
	merged := rt.owner.expect(http.StatusOK, "GET", "/v1/discussions/"+src, nil)
	d := merged.body["discussion"].(map[string]any)
	if d["state"] != "hidden" || d["locked"] != true || d["merged_into_id"] != dst {
		t.Fatalf("merged idea %v", d)
	}
	posts := merged.body["posts"].([]any)
	note := posts[len(posts)-1].(map[string]any)
	if !strings.Contains(note["body"].(string), "/ideas/"+dst) || note["author"].(map[string]any)["kind"] != "member" {
		t.Fatalf("merge note %v", note)
	}
	if n := h.count("SELECT count(*) FROM reader_notifications WHERE discussion_id = $1 AND kind = 'reply'", src); n != 1 {
		t.Fatalf("%d followers told of the merge", n)
	}
	rt.owner.expectProblem(http.StatusConflict, "merged", "POST", "/v1/discussions/"+src+"/merge", map[string]any{"target_id": dst})
	rt.agent.expectProblem(http.StatusConflict, "merged", "PUT", "/v1/discussions/"+src+"/conversations/"+rt.feedback(h), nil)
	rt.owner.expectProblem(http.StatusConflict, "merged", "POST", "/v1/discussions/"+src+"/issues", map[string]any{
		"integration_id": "01a25850-0000-7000-8000-000000000000", "url": "https://github.com/acme/app/issues/1",
	})
	rt.scopedKey("roadmap:stage").expectProblem(http.StatusConflict, "merged", "POST", "/v1/discussions/"+src+"/stage", map[string]any{"stage": "planned"})
	rt.owner.expectProblem(http.StatusConflict, "merged", "PATCH", "/v1/discussions/"+src, map[string]any{"assignee_id": rt.agentID})
	rt.owner.expectProblem(http.StatusConflict, "merged", "PATCH", "/v1/discussions/"+src, map[string]any{"locked": false})
	rt.owner.expect(http.StatusOK, "PATCH", "/v1/discussions/"+src, map[string]any{"title": "Dark theme (merged)"})

	a, b := rt.idea(rt.owner, "Export CSV"), rt.idea(rt.owner, "CSV export")
	rt.scopedKey("roadmap:read").expectProblem(http.StatusForbidden, "insufficient_scope", "POST", "/v1/discussions/"+a+"/merge", map[string]any{"target_id": b})
	rt.scopedKey("roadmap:write").expect(http.StatusOK, "POST", "/v1/discussions/"+a+"/merge", map[string]any{"target_id": b})
	if n := h.count("SELECT count(*) FROM discussion_posts WHERE discussion_id = $1 AND author_type = 'member' AND NOT opening", a); n != 1 {
		t.Fatalf("a key's merge wrote %d notes", n)
	}
}

func TestIdeaVotersAndLinkedContacts(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	rt := newRoadmapTeam(t, h, true)
	other := newRoadmapTeam(t, h, true)
	idea := rt.idea(rt.owner, "Dark mode")
	op := openingPost(rt.owner, idea)
	rt.member(h, "user-2").expect(http.StatusOK, "PUT", "/client/v1/discussion-posts/"+op+"/vote", nil)
	newReader(h, rt.chatTeam, "Ada Lovelace").site.expect(http.StatusOK, "PUT", "/client/v1/discussion-posts/"+op+"/vote", nil)
	rt.agent.expect(http.StatusOK, "PUT", "/v1/discussion-posts/"+op+"/vote", nil)

	r := rt.owner.expect(http.StatusOK, "GET", "/v1/discussions/"+idea+"/voters", nil)
	if got := items(r); len(got) != 2 || r.body["others"] != float64(1) {
		t.Fatalf("owner's voters %s", r.raw)
	}
	r = rt.agent.expect(http.StatusOK, "GET", "/v1/discussions/"+idea+"/voters", nil)
	if got := items(r); len(got) != 1 || got[0]["name"] != "User user-2" || r.body["others"] != float64(2) {
		t.Fatalf("agent's voters %s", r.raw)
	}
	r = rt.owner.expect(http.StatusOK, "GET", "/v1/discussions/"+idea+"/voters?limit=1", nil)
	next := rt.owner.expect(http.StatusOK, "GET", "/v1/discussions/"+idea+"/voters?limit=1&cursor="+r.str("next_cursor"), nil)
	if len(items(next)) != 1 || next.body["others"] != float64(1) || items(next)[0]["contact_id"] == items(r)[0]["contact_id"] {
		t.Fatalf("second page %s", next.raw)
	}
	rt.scopedKey("roadmap:read").expectProblem(http.StatusForbidden, "insufficient_scope", "GET", "/v1/discussions/"+idea+"/voters", nil)
	rt.scopedKey("roadmap:read", "contacts:read").expect(http.StatusOK, "GET", "/v1/discussions/"+idea+"/voters", nil)
	other.owner.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/discussions/"+idea+"/voters", nil)

	for range 4 {
		rt.agent.expect(http.StatusNoContent, "PUT", "/v1/discussions/"+idea+"/conversations/"+rt.feedback(h), nil)
	}
	list := items(rt.agent.expect(http.StatusOK, "GET", "/v1/discussions?kind=idea", nil))
	if cs, _ := list[0]["linked_contacts"].([]any); len(cs) != 3 || list[0]["linked_count"] != float64(4) {
		t.Fatalf("linked contacts %v", list[0])
	}
	if list := items(rt.scopedKey("conversations:read").expect(http.StatusOK, "GET", "/v1/discussions?kind=idea", nil)); list[0]["linked_contacts"] != nil {
		t.Fatalf("linked contacts without contacts:read %v", list[0])
	}
}

func TestDiscussionAssigneeFeed(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	rt := newRoadmapTeam(t, h, true)
	other := newRoadmapTeam(t, h, true)
	idea := rt.idea(rt.owner, "Dark mode")
	feed := func() []map[string]any {
		t.Helper()
		var out []map[string]any
		for _, it := range items(rt.agent.expect(http.StatusOK, "GET", "/v1/me/feed?event=discussion_post", nil)) {
			if it["read"] == false {
				out = append(out, it)
			}
		}
		return out
	}

	rt.owner.expectProblem(http.StatusBadRequest, "validation_failed", "PATCH", "/v1/discussions/"+idea, map[string]any{"assignee_id": other.agentID})
	other.owner.expectProblem(http.StatusNotFound, "not_found", "PATCH", "/v1/discussions/"+idea, map[string]any{"assignee_id": other.agentID})
	d := rt.owner.expect(http.StatusOK, "PATCH", "/v1/discussions/"+idea, map[string]any{"assignee_id": rt.agentID})
	if d.str("assignee_id") != rt.agentID {
		t.Fatalf("assigned %s", d.raw)
	}
	var told bool
	for _, e := range rt.owner.expect(http.StatusOK, "GET", "/v1/events?after=0&limit=500", nil).body["events"].([]any) {
		ev := e.(map[string]any)
		if dd, _ := ev["data"].(map[string]any)["discussion"].(map[string]any); ev["type"] == "discussion.updated" && dd["id"] == idea && dd["assignee_id"] == rt.agentID {
			told = true
		}
	}
	if !told {
		t.Fatal("assigning sent no discussion.updated")
	}
	if got := items(rt.agent.expect(http.StatusOK, "GET", "/v1/discussions?kind=idea&assignee=me", nil)); len(got) != 1 || got[0]["id"] != idea {
		t.Fatalf("assignee=me %v", got)
	}
	if got := items(rt.owner.expect(http.StatusOK, "GET", "/v1/discussions?kind=idea&assignee=me", nil)); len(got) != 0 {
		t.Fatalf("owner's assignee=me %v", got)
	}
	if got := items(rt.owner.expect(http.StatusOK, "GET", "/v1/discussions?kind=idea&assignee="+rt.agentID, nil)); len(got) != 1 {
		t.Fatalf("assignee=<id> %v", got)
	}
	rt.owner.expectProblem(http.StatusBadRequest, "validation_failed", "GET", "/v1/discussions?assignee=someone", nil)

	bo := rt.member(h, "user-2")
	bo.expect(http.StatusCreated, "POST", "/client/v1/discussions/"+idea+"/posts", map[string]any{"body": "Please!"})
	got := feed()
	if len(got) != 1 || got[0]["discussion"].(map[string]any)["id"] != idea || got[0]["actor"] != "User user-2" {
		t.Fatalf("assignee feed %v", got)
	}
	bo.expect(http.StatusCreated, "POST", "/client/v1/discussions/"+idea+"/posts", map[string]any{"body": "Again"})
	rt.agent.expect(http.StatusCreated, "POST", "/v1/discussions/"+idea+"/posts", map[string]any{"body": "On it"})
	if got := feed(); len(got) != 1 {
		t.Fatalf("one unread item per thread, none for the assignee's own post: %v", got)
	}
	rt.agent.expect(http.StatusOK, "POST", "/v1/me/feed/read", map[string]any{"all": true})
	rt.agent.expect(http.StatusCreated, "POST", "/v1/discussions/"+idea+"/posts", map[string]any{"body": "Still on it"})
	if got := feed(); len(got) != 0 {
		t.Fatalf("the assignee's own post %v", got)
	}

	ada := newReader(h, rt.chatTeam, "Ada Lovelace")
	pending := ada.site.expect(http.StatusCreated, "POST", "/client/v1/discussions/"+idea+"/posts", map[string]any{"body": "Me too"})
	if pending.str("state") != "pending" || len(feed()) != 0 {
		t.Fatalf("a pending post reached the feed: %s", pending.raw)
	}
	rt.owner.expect(http.StatusOK, "PATCH", "/v1/discussion-posts/"+pending.str("id"), map[string]any{"state": "published"})
	if got := feed(); len(got) != 1 || got[0]["actor"] != "Ada Lovelace" {
		t.Fatalf("approved post %v", got)
	}

	if d := rt.owner.expect(http.StatusOK, "PATCH", "/v1/discussions/"+idea, map[string]any{"assignee_id": nil}); d.body["assignee_id"] != nil {
		t.Fatalf("unassigned %s", d.raw)
	}
	rt.agent.expect(http.StatusOK, "POST", "/v1/me/feed/read", map[string]any{"all": true})
	bo.expect(http.StatusCreated, "POST", "/client/v1/discussions/"+idea+"/posts", map[string]any{"body": "Anyone?"})
	if got := feed(); len(got) != 0 {
		t.Fatalf("feed after unassigning %v", got)
	}
}

func TestDiscussionArticleDraft(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	rt := newRoadmapTeam(t, h, true)
	other := newRoadmapTeam(t, h, true)
	center := rt.owner.expect(http.StatusCreated, "POST", "/v1/help-centers", map[string]any{
		"inbox_id": rt.chatInbox, "name": "Acme help", "slug": unique("acme"), "default_locale": "en",
	}).str("id")
	elsewhere := rt.owner.expect(http.StatusCreated, "POST", "/v1/help-centers", map[string]any{
		"inbox_id": rt.inbox, "name": "Support help", "slug": unique("sup"), "default_locale": "en",
	}).str("id")
	ada := newReader(h, rt.chatTeam, "Ada Lovelace")
	idea := ada.site.expect(http.StatusCreated, "POST", "/client/v1/discussions", map[string]any{"kind": "idea", "title": "Export to CSV", "body": "Let me export my data as CSV."}).str("id")

	rt.owner.expectProblem(http.StatusNotFound, "not_found", "POST", "/v1/discussions/"+idea+"/article", map[string]any{"center_id": elsewhere})
	other.owner.expectProblem(http.StatusNotFound, "not_found", "POST", "/v1/discussions/"+idea+"/article", map[string]any{"center_id": center})
	rt.scopedKey("conversations:read").expectProblem(http.StatusForbidden, "insufficient_scope", "POST", "/v1/discussions/"+idea+"/article", map[string]any{"center_id": center})

	rt.owner.expectProblem(http.StatusConflict, "no_published_text", "POST", "/v1/discussions/"+idea+"/article", map[string]any{"center_id": center})
	rt.owner.expect(http.StatusOK, "PATCH", "/v1/discussion-posts/"+openingPost(rt.owner, idea), map[string]any{"state": "published"})
	a := rt.agent.expect(http.StatusCreated, "POST", "/v1/discussions/"+idea+"/article", map[string]any{"center_id": center})
	tr := a.body["translations"].([]any)[0].(map[string]any)
	if tr["title"] != "Export to CSV" || tr["state"] != "draft" || tr["locale"] != "en" || strings.Contains(string(a.raw), "Ada") {
		t.Fatalf("article draft %s", a.raw)
	}
	hidden := ada.site.expect(http.StatusCreated, "POST", "/client/v1/discussions", map[string]any{"kind": "idea", "title": "Spam idea", "body": "Buy things."}).str("id")
	rt.owner.expect(http.StatusOK, "PATCH", "/v1/discussion-posts/"+openingPost(rt.owner, hidden), map[string]any{"state": "hidden"})
	rt.owner.expectProblem(http.StatusConflict, "no_published_text", "POST", "/v1/discussions/"+hidden+"/article", map[string]any{"center_id": center})
	again := rt.agent.expect(http.StatusCreated, "POST", "/v1/discussions/"+idea+"/article", map[string]any{"center_id": center})
	if again.body["number"] == a.body["number"] {
		t.Fatalf("two drafts share a number: %s", again.raw)
	}

	full := rt.agent.expect(http.StatusOK, "GET", "/v1/help-centers/"+center+"/articles/"+a.str("id"), nil)
	if ft := full.body["translations"].([]any)[0].(map[string]any); ft["body"] != "Let me export my data as CSV." || ft["published"] != nil {
		t.Fatalf("article %s", full.raw)
	}
	if n := h.count("SELECT count(*) FROM help_article_translations WHERE article_id = $1 AND published_at IS NOT NULL", a.str("id")); n != 0 {
		t.Fatal("the draft was published")
	}
}
