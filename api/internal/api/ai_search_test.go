package api_test

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/ai"
)

func TestAISearchWordPairs(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	ctx := context.Background()
	ws, inbox := uuid.MustParse(tm.ws), uuid.MustParse(tm.inbox)
	type pair struct {
		locale, text string
		forms        []string
	}
	pairs := []pair{
		{"tr", "Belgeyi gönderdik: fatura.", []string{"faturamı", "fatura"}},
		{"tr", "Ücret iadesi beş gün sürer.", []string{"iade"}},
		{"tr", "Ekranda bir hata görürseniz yenileyin.", []string{"hatası", "hata"}},
		{"tr", "Telefonda bildirimleri açın.", []string{"bildirim"}},
		{"tr", "Üyelik kaydı bir dakika sürer.", []string{"kayıt", "kaydı", "kayıtlar"}},
		{"tr", "Kartla ödeme yapabilirsiniz.", []string{"ödemem", "ödeme"}},
		{"tr", "Verileri silme adımları.", []string{"silerim", "silme", "silmek"}},
		{"tr", "Uygulama çalışmıyor diyorsanız kapatıp açın.", []string{"çalışma", "çalışmak", "çalış"}},
		{"tr", "Yeni şifre isteyin.", []string{"sifremi", "şifremi", "şifre"}},
		{"tr", "Aylık ÖDEME planı.", []string{"odeme"}},
		{"tr", "IŞIK ayarı menüdedir.", []string{"ışık"}},
		{"de", "Die Rechnungsadresse steht im Profil.", []string{"Rechnung"}},
		{"de", "Sie haben gekündigt?", []string{"Kündigung", "kündigen", "gekündigt"}},
		{"de", "Mit Karte bezahlen.", []string{"Zahlung", "zahlen", "bezahlen"}},
		{"de", "Die Kontolöschung ist endgültig.", []string{"Konto löschen", "Kontolöschung", "Konto", "löschen"}},
		{"de", "Unsere Straße und Hausnummer.", []string{"strase"}},
	}
	ids := make([]string, len(pairs))
	for i, p := range pairs {
		ids[i] = tm.owner.expect(http.StatusCreated, "POST", tm.aiPath("/documents"), map[string]any{
			"title": fmt.Sprintf("Text %d", i), "locale": p.locale, "audience": "customers", "body": p.text,
		}).str("id")
	}
	h.runAIIndex(tm.ws)
	for _, p := range pairs {
		found, err := h.srv.FindAIPassages(ctx, ws, inbox, false, p.locale, p.forms)
		if err != nil {
			t.Fatal(err)
		}
		ok := false
		for _, f := range found {
			ok = ok || f.Body == p.text
		}
		if !ok {
			t.Errorf("%v does not find %q", p.forms, p.text)
		}
	}
	if found, err := h.srv.FindAIPassages(ctx, ws, inbox, false, "tr", []string{"&|!():*'"}, []string{""}); err != nil || len(found) != 0 {
		t.Errorf("no words find %v, %v", found, err)
	}
	if found, err := h.srv.FindAIPassages(ctx, ws, inbox, false, "hi", []string{"भुगतान's"}, []string{"a'b:c & d"}, []string{"½ x² 3.5"}); err != nil {
		t.Errorf("odd words: %v, %v", found, err)
	}
}

func TestAISearchPrefersRareWords(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	tm.owner.expect(http.StatusOK, "PATCH", "/v1/inboxes/"+tm.inbox, map[string]any{"default_locale": "tr"})
	iban := tm.aiDocument(tm.owner, "Para yatırma", "customers", "Havale için IBAN numaramız hesap sayfasında yazar.")
	for i := range 4 {
		tm.aiDocument(tm.owner, fmt.Sprintf("Hesap ayarları %d", i), "customers", strings.Repeat("Hesap açma, hesap kapama ve hesap silme burada; hesap sizindir. ", i+2))
	}
	teamOnly := tm.aiDocument(tm.owner, "IBAN değişikliği", "team", "Yeni IBAN gelecek ay.")
	h.runAIIndex(tm.ws)
	found, err := h.srv.FindAIPassages(context.Background(), uuid.MustParse(tm.ws), uuid.MustParse(tm.inbox), false, "tr", []string{"hesap", "hesabı"}, []string{"IBAN"})
	if err != nil || len(found) != 5 {
		t.Fatalf("found %v, %v", found, err)
	}
	if found[0].Title != "Para yatırma" {
		t.Errorf("first is %q", found[0].Title)
	}
	for _, f := range found {
		if f.Audience != "customers" {
			t.Errorf("team-only passage %q in a search for customers", f.Title)
		}
	}

	r := tm.owner.expect(http.StatusOK, "GET", tm.aiPath("/search?q=IBAN%20hesap"), nil)
	items := r.body["items"].([]any)
	if len(items) != 6 {
		t.Fatalf("search %s", r.raw)
	}
	audiences := map[string]string{}
	for _, it := range items {
		m := it.(map[string]any)
		audiences[m["document_id"].(string)] = m["audience"].(string)
	}
	if audiences[iban] != "customers" || audiences[teamOnly] != "team" || items[0].(map[string]any)["document_id"] != iban {
		t.Errorf("search %s", r.raw)
	}
	if r := tm.owner.expect(http.StatusOK, "GET", tm.aiPath("/search?q=hesap&limit=2"), nil); len(r.body["items"].([]any)) != 2 {
		t.Errorf("limit 2: %s", r.raw)
	}
	tm.owner.expectProblem(http.StatusBadRequest, "query_empty", "GET", tm.aiPath("/search?q=%21%3F"), nil)
	tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "GET", tm.aiPath("/search?q=a&limit=21"), nil)
	tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "GET", tm.aiPath("/search?q=a&locale=Turkish"), nil)
	tm.owner.expectProblem(http.StatusBadRequest, "validation_failed", "GET", tm.aiPath("/search?q="+strings.Repeat("a", 201)), nil)
}

func TestAISearchStaysInItsInbox(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm, other := newTeam(t, h), newTeam(t, h)
	second := tm
	second.inbox = tm.owner.expect(http.StatusCreated, "POST", "/v1/inboxes", map[string]any{"name": "Second", "slug": "second"}).body["inbox"].(map[string]any)["id"].(string)
	for i, x := range []team{tm, second, other} {
		x.aiDocument(x.owner, fmt.Sprintf("Refunds %d", i), "customers", "Refunds take 5 days.")
	}
	h.runAIIndex(tm.ws)
	h.runAIIndex(other.ws)
	for i, x := range []team{tm, second, other} {
		found, err := h.srv.FindAIPassages(context.Background(), uuid.MustParse(x.ws), uuid.MustParse(x.inbox), true, "en", []string{"refund"})
		if err != nil || len(found) != 1 || found[0].Title != fmt.Sprintf("Refunds %d", i) {
			t.Errorf("inbox %d finds %v, %v", i, found, err)
		}
	}
	if found, err := h.srv.FindAIPassages(context.Background(), uuid.MustParse(other.ws), uuid.MustParse(tm.inbox), true, "en", []string{"refund"}); err != nil || len(found) != 0 {
		t.Errorf("another workspace finds %v, %v", found, err)
	}
}

func TestAIStableText(t *testing.T) {
	t.Parallel()
	fake := newFakeAI()
	h := aiHarness(t, fake, nil)
	tm := newTeam(t, h)
	tm.connectAI()
	tm.owner.expect(http.StatusOK, "PATCH", tm.aiPath(""), map[string]any{"instructions": "Answer briefly."})
	for i := range 3 {
		tm.aiDocument(tm.owner, fmt.Sprintf("Text %d", i), "customers", fmt.Sprintf("## Part one\n\nThis is %d.\n\n### Detail\n\nMore.\n\n## Part two\n\nEnd.", i))
	}
	tm.conversation(tm.owner)
	h.runAIIndex(tm.ws)

	for _, kind := range []string{"whole", "titles"} {
		first, tokens := tm.aiContext(false, kind)
		again, _ := tm.aiContext(false, kind)
		if first != again || tokens != 4242 {
			t.Errorf("%s: %d tokens, %q then %q", kind, tokens, first, again)
		}
		h.clock.Advance(25 * time.Hour)
		if _, err := h.st.Pool.Exec(context.Background(), "DELETE FROM ai_contexts WHERE workspace_id = $1", tm.ws); err != nil {
			t.Fatal(err)
		}
		rebuilt, _ := tm.aiContext(false, kind)
		if rebuilt != first {
			t.Errorf("%s built again a day later differs:\n%s\n%s", kind, first, rebuilt)
		}
		for _, never := range []string{"Ayşe", "ayse@example.com", h.clock.Now().Format("2006")} {
			if strings.Contains(first, never) {
				t.Errorf("%s holds %q", kind, never)
			}
		}
		if !strings.Contains(first, "Inbox: Support\n") || !strings.Contains(first, "Answer briefly.") {
			t.Errorf("%s: %s", kind, first)
		}
		if a, b, c := strings.Index(first, "Text 0"), strings.Index(first, "Text 1"), strings.Index(first, "Text 2"); a < 0 || a > b || b > c {
			t.Errorf("%s is not ordered by id: %s", kind, first)
		}
	}
	if titles, _ := tm.aiContext(false, "titles"); !strings.Contains(titles, `"text":"Part one; Part two"`) || strings.Contains(titles, "This is") {
		t.Errorf("titles %s", titles)
	}
	if len(fake.counted) != 4 {
		t.Errorf("counted %d times for 4 built texts", len(fake.counted))
	}

	for name, change := range map[string]func(){
		"instructions": func() {
			tm.owner.expect(http.StatusOK, "PATCH", tm.aiPath(""), map[string]any{"instructions": "Answer at length."})
		},
		"inbox name": func() {
			tm.owner.expect(http.StatusOK, "PATCH", "/v1/inboxes/"+tm.inbox, map[string]any{"name": "Help desk"})
		},
		"a new document": func() {
			tm.aiDocument(tm.owner, "New", "customers", "New text.")
			h.runAIIndex(tm.ws)
		},
	} {
		before, _ := tm.aiContext(false, "whole")
		change()
		if tm.contexts() != 0 {
			t.Errorf("%s leaves the built text", name)
		}
		if after, _ := tm.aiContext(false, "whole"); after == before {
			t.Errorf("%s does not change the built text", name)
		}
	}

	fake.fail(&ai.Error{Kind: ai.ErrDown})
	tm.owner.expect(http.StatusOK, "PATCH", tm.aiPath(""), map[string]any{"name": "Helper"})
	body, tokens := tm.aiContext(false, "whole")
	if int64(tokens) != ai.EstimateTokens(ai.Anthropic, body) {
		t.Errorf("%d tokens without a count, want the estimate", tokens)
	}
}

func TestAITitlesArePickedOnceADay(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	ht := newHelpTeam(t, h, "en")
	h.connectAIRow(ht.ws, ai.OpenAI)
	ht.owner.expect(http.StatusOK, "PATCH", ht.aiPath(""), map[string]any{})
	ht.aiDocument(ht.owner, "A document", "customers", "Text.")
	h.runAIIndex(ht.ws)
	ctx := context.Background()
	if _, err := h.st.Pool.Exec(ctx, `WITH a AS (
			INSERT INTO help_articles (id, workspace_id, center_id, number, created_at, updated_at)
			SELECT uuidv7(), $1, $2, 1000 + n, now(), now() FROM generate_series(1, 505) n RETURNING id, number)
		INSERT INTO ai_passages (id, workspace_id, inbox_id, article_id, locale, position, audience, title, heading, keywords, body, hash, tokens, search_config)
		SELECT gen_random_uuid(), $1, $3, id, 'en', 1, 'customers', 'Article ' || number, '', '', 'Text.', '', 1, 'english' FROM a`, ht.ws, ht.center, ht.inbox); err != nil {
		t.Fatal(err)
	}
	view := func(number, views int) {
		if _, err := h.st.Pool.Exec(ctx, `INSERT INTO help_article_daily (workspace_id, center_id, article_id, locale, day, views)
			SELECT workspace_id, center_id, id, 'en', $3::date, $2 FROM help_articles WHERE workspace_id = $1 AND number = $4`, ht.ws, views, h.clock.Now().UTC(), number); err != nil {
			t.Fatal(err)
		}
	}
	rebuild := func() string {
		if _, err := h.st.Pool.Exec(ctx, "DELETE FROM ai_contexts WHERE workspace_id = $1", ht.ws); err != nil {
			t.Fatal(err)
		}
		body, _ := ht.aiContext(false, "titles")
		return body
	}
	view(1505, 9)
	first := rebuild()
	if n := strings.Count(first, `{"passage":`); n != 500 {
		t.Fatalf("%d titles", n)
	}
	if !strings.Contains(first, "A document") || !strings.Contains(first, "Article 1505") || strings.Contains(first, "Article 1504") {
		t.Errorf("the document or the most viewed article is missing")
	}
	view(1504, 99)
	if rebuild() != first {
		t.Error("new views change the list within a day")
	}
	h.clock.Advance(25 * time.Hour)
	if next := rebuild(); !strings.Contains(next, "Article 1504") {
		t.Error("the list is not picked again after a day")
	}
}
