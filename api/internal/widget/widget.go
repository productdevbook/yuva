package widget

import (
	"bytes"
	"crypto/sha256"
	"embed"
	"encoding/hex"
	"io/fs"
	"net/http"
	"path"
	"strings"
	"time"
)

//go:embed dist
var embedded embed.FS

// AnalyticsScript and AnalyticsConsentScript are served only while analytics is on.
const (
	AnalyticsScript        = "yuva-analytics.js"
	AnalyticsConsentScript = "yuva-analytics-consent.js"
)

var Files = []string{"yuva.js", "yuva-chat.js", "yuva-docs.js", "yuva-subscribe.js", "yuva-status.js", AnalyticsScript, AnalyticsConsentScript}

func Handler(name string) http.Handler {
	return serve(name, read(name), "public, max-age=300")
}

// HashedPath is where name is served under its content hash, cached for a year.
func HashedPath(name string) string {
	return "/js/" + contentHash(read(name)) + "/" + name
}

// Hashed serves names at GET /js/{hash}/{file}.
func Hashed(names ...string) http.Handler {
	bodies := map[string][]byte{}
	for _, name := range names {
		bodies[name] = read(name)
	}
	return hashedHandler(bodies)
}

func hashedHandler(bodies map[string][]byte) http.Handler {
	type script struct {
		hash  string
		serve http.Handler
	}
	scripts := map[string]script{}
	for name, body := range bodies {
		scripts[name] = script{contentHash(body), serve(name, body, "public, max-age=31536000, immutable")}
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		name := r.PathValue("file")
		s, ok := scripts[name]
		if ok && r.PathValue("hash") == s.hash {
			s.serve.ServeHTTP(w, r)
			return
		}
		h := w.Header()
		h.Set("Access-Control-Allow-Origin", "*")
		h.Set("X-Content-Type-Options", "nosniff")
		if !ok {
			h.Set("Cache-Control", "no-store")
			http.NotFound(w, r)
			return
		}
		// Another build's hash: older or, mid-rollout, newer than this replica's, so the redirect is never stored.
		h.Set("Cache-Control", "no-store")
		http.Redirect(w, r, "/js/"+s.hash+"/"+name, http.StatusFound)
	})
}

func read(name string) []byte {
	body, err := embedded.ReadFile("dist/" + name)
	if err != nil {
		panic("widget: dist/" + name + " is missing: " + err.Error())
	}
	return body
}

func contentHash(body []byte) string {
	sum := sha256.Sum256(body)
	return hex.EncodeToString(sum[:])[:12]
}

func serve(name string, body []byte, cacheControl string) http.Handler {
	sum := sha256.Sum256(body)
	etag := `"` + hex.EncodeToString(sum[:16]) + `"`
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Content-Type", "text/javascript; charset=utf-8")
		h.Set("Access-Control-Allow-Origin", "*")
		h.Set("Cache-Control", cacheControl)
		h.Set("ETag", etag)
		h.Set("X-Content-Type-Options", "nosniff")
		http.ServeContent(w, r, name, time.Time{}, bytes.NewReader(body))
	})
}

func Chunks() http.Handler {
	sub, err := fs.Sub(embedded, "dist/widget")
	if err != nil {
		panic("widget: " + err.Error())
	}
	return chunkHandler(sub)
}

func ChunkNames() []string {
	entries, _ := fs.ReadDir(embedded, "dist/widget")
	names := make([]string, 0, len(entries))
	for _, e := range entries {
		if !e.IsDir() && strings.HasSuffix(e.Name(), ".js") {
			names = append(names, e.Name())
		}
	}
	return names
}

func chunkHandler(fsys fs.FS) http.Handler {
	files := map[string][]byte{}
	current := map[string]string{}
	entries, _ := fs.ReadDir(fsys, ".")
	for _, e := range entries {
		name := e.Name()
		if e.IsDir() || !strings.HasSuffix(name, ".js") {
			continue
		}
		body, err := fs.ReadFile(fsys, name)
		if err != nil {
			panic("widget: " + err.Error())
		}
		files[name] = body
		current[chunkStem(name)] = name
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		name := r.PathValue("file")
		h := w.Header()
		h.Set("Access-Control-Allow-Origin", "*")
		h.Set("X-Content-Type-Options", "nosniff")
		if body, ok := files[name]; ok {
			h.Set("Content-Type", "text/javascript; charset=utf-8")
			h.Set("Cache-Control", "public, max-age=31536000, immutable")
			http.ServeContent(w, r, name, time.Time{}, bytes.NewReader(body))
			return
		}
		// A page loaded before a deploy still asks for the previous build's chunk.
		if latest, ok := current[chunkStem(name)]; ok && strings.HasSuffix(name, ".js") {
			h.Set("Cache-Control", "no-store")
			http.Redirect(w, r, latest, http.StatusFound)
			return
		}
		h.Set("Cache-Control", "no-store")
		http.NotFound(w, r)
	})
}

func chunkStem(name string) string {
	base := strings.TrimSuffix(path.Base(name), ".js")
	if i := strings.LastIndexByte(base, '-'); i > 0 {
		return base[:i]
	}
	return base
}
