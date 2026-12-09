package api_test

import (
	"image/color"
	"net/http"
	"strings"
	"testing"
	"uuid"
)

func logoBlock(t *testing.T, doc map[string]any) map[string]any {
	t.Helper()
	var found map[string]any
	var walk func(bs []any)
	walk = func(bs []any) {
		for _, x := range bs {
			b := x.(map[string]any)
			if b["id"] == "logo" {
				found = b
			}
			if inner, ok := b["blocks"].([]any); ok {
				walk(inner)
			}
			if cols, ok := b["columns"].([]any); ok {
				for _, c := range cols {
					walk(c.(map[string]any)["blocks"].([]any))
				}
			}
		}
	}
	walk(doc["blocks"].([]any))
	if found == nil {
		t.Fatal("no logo block")
	}
	return found
}

func TestTemplateBranding(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	tm := newTeam(t, h)
	o := tm.owner
	inboxName := o.expect(http.StatusOK, "GET", "/v1/inboxes/"+tm.inbox, nil).str("name")
	o.expect(http.StatusOK, "PATCH", "/v1/inboxes/"+tm.inbox, map[string]any{
		"branding": map[string]any{"color": "#0f766e", "logo_url": "https://brand.test/logo.png"},
		"sender":   map[string]any{"legal_name": "Acme Ltd", "postal_address": "1 Main Street, Springfield"},
	})
	h.web.mu.Lock()
	h.web.pages["https://brand.test/logo.png"] = testPNG(t, 300, 80, color.RGBA{15, 118, 110, 255})
	before := len(h.web.requests)
	h.web.mu.Unlock()
	logo := o.uploadImage("acme-logo.png", "image/png", testPNG(t, 300, 80, color.RGBA{15, 118, 110, 255})).str("id")

	locales := []string{"en", "tr", "de"}
	for _, it := range o.expect(http.StatusOK, "GET", "/v1/email-templates", nil).body["items"].([]any) {
		slug := it.(map[string]any)["slug"].(string)
		for i, l := range locales {
			others := []string{locales[(i+1)%3], locales[(i+2)%3]}
			d := o.expect(http.StatusCreated, "POST", "/v1/email-designs", map[string]any{"name": slug + " " + l, "inbox_id": tm.inbox, "template": map[string]any{
				"slug": slug, "locale": l, "locales": others, "branding": map[string]any{"accent": "#0F766E", "logo_image_id": logo},
			}})
			doc := d.body["document"].(map[string]any)
			colors := doc["theme"].(map[string]any)["colors"].(map[string]any)
			if colors["accent"] != "#0f766e" || colors["link"] != "#0f766e" {
				t.Errorf("%s %s colours: %v", slug, l, colors)
			}
			b := logoBlock(t, doc)
			if b["image_id"] != logo || b["alt"] != inboxName || b["asset"] != nil {
				t.Errorf("%s %s logo: %v", slug, l, b)
			}
			for _, tag := range others {
				tr := doc["translations"].(map[string]any)[tag].(map[string]any)["blocks"].(map[string]any)
				if tr["logo"] != inboxName {
					t.Errorf("%s %s: %s logo alt %v", slug, l, tag, tr["logo"])
				}
			}
			for _, w := range d.body["warnings"].([]any) {
				t.Errorf("%s %s warning: %v", slug, l, w)
			}
		}
	}

	plain := o.expect(http.StatusCreated, "POST", "/v1/email-designs", map[string]any{"name": "Plain", "template": map[string]any{"slug": "welcome"}})
	if b := logoBlock(t, plain.body["document"].(map[string]any)); b["image_id"] == logo || b["alt"] != "Northwind" {
		t.Fatalf("without branding: %v", b)
	}
	ws := o.expect(http.StatusCreated, "POST", "/v1/email-designs", map[string]any{"name": "Workspace-wide", "template": map[string]any{
		"slug": "welcome", "branding": map[string]any{"logo_image_id": logo},
	}})
	wsName := o.expect(http.StatusOK, "GET", "/v1/workspace", nil).str("name")
	if b := logoBlock(t, ws.body["document"].(map[string]any)); b["image_id"] != logo || b["alt"] != wsName {
		t.Fatalf("workspace-wide logo: %v", b)
	}

	pale := o.expect(http.StatusCreated, "POST", "/v1/email-designs", map[string]any{"name": "Pale", "template": map[string]any{
		"slug": "welcome", "branding": map[string]any{"accent": "#fdfdfd"},
	}})
	if !strings.Contains(string(pale.raw), "low_contrast") {
		t.Fatalf("a pale accent gave no contrast warning: %v", pale.body["warnings"])
	}

	o.expectProblem(http.StatusNotFound, "not_found", "POST", "/v1/email-designs", map[string]any{"name": "Unknown", "template": map[string]any{
		"slug": "welcome", "branding": map[string]any{"logo_image_id": uuid.NewV7().String()},
	}})
	o.expectProblem(http.StatusBadRequest, "validation_failed", "POST", "/v1/email-designs", map[string]any{"name": "Bad", "template": map[string]any{
		"slug": "welcome", "branding": map[string]any{"accent": "teal"},
	}})
	other := newTeam(t, h)
	other.owner.expectProblem(http.StatusNotFound, "not_found", "POST", "/v1/email-designs", map[string]any{"name": "Theirs", "template": map[string]any{
		"slug": "welcome", "branding": map[string]any{"logo_image_id": logo},
	}})

	h.web.mu.Lock()
	defer h.web.mu.Unlock()
	if after := h.web.requests[before:]; len(after) != 0 {
		t.Fatalf("the server fetched %v", after)
	}
}
