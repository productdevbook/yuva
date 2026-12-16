package ui

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestManifestContentType(t *testing.T) {
	rec := httptest.NewRecorder()
	Handler("", "").ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/manifest.webmanifest", nil))
	if rec.Code != http.StatusOK {
		t.Skip("embedded dist has no manifest")
	}
	if !strings.HasPrefix(rec.Header().Get("Content-Type"), "application/manifest+json") {
		t.Fatalf("content type %q", rec.Header().Get("Content-Type"))
	}
}
