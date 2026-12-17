package ui

import (
	"bytes"
	"crypto/sha256"
	"embed"
	"encoding/base64"
	"html"
	"io/fs"
	"net/http"
	"path"
	"regexp"
	"slices"
	"strings"
	"sync"
)

//go:embed all:dist
var embedded embed.FS

var dist, _ = fs.Sub(embedded, "dist")

// csp lets the panel load only its own code. Styles allow inline because the e-mail frame
// (srcdoc, which inherits this policy) carries its own <style>, and images allow any http(s)
// source because a member may choose to show an e-mail's remote images there.
var cspBase = sync.OnceValue(func() string {
	index, _ := fs.ReadFile(dist, "index.html")
	return "default-src 'self'; script-src 'self'" + inlineScripts(index) + "; style-src 'self' 'unsafe-inline'; " +
		"img-src 'self' data: blob: https: http:; font-src 'self' data:; connect-src 'self'; " +
		"frame-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; " +
		"form-action 'self'; frame-ancestors "
})

var (
	scriptElement = regexp.MustCompile(`(?is)<script([^>]*)>(.*?)</script>`)
	notInline     = regexp.MustCompile(`(?i)\ssrc\s*=|\stype\s*=\s*["']?application/json`)
)

// inlineScripts allows the scripts written in the panel's page, such as its import map, by their hashes.
func inlineScripts(index []byte) string {
	var sources strings.Builder
	for _, m := range scriptElement.FindAllSubmatch(index, -1) {
		if notInline.Match(m[1]) {
			continue
		}
		sum := sha256.Sum256(m[2])
		sources.WriteString(" 'sha256-" + base64.StdEncoding.EncodeToString(sum[:]) + "'")
	}
	return sources.String()
}

// hashedAssets are the directories whose file names change with their content.
var hashedAssets = []string{"_hamur/", "assets/"}

func isHashed(name string) bool {
	return slices.ContainsFunc(hashedAssets, func(dir string) bool { return strings.HasPrefix(name, dir) })
}

func Handler(analyticsKey, analyticsScript string) http.Handler {
	index, err := fs.ReadFile(dist, "index.html")
	if err != nil {
		panic("ui: dist/index.html is missing: " + err.Error())
	}
	if analyticsKey != "" {
		index = withAnalytics(index, analyticsKey, analyticsScript)
	}
	csp := cspBase() + "'none'"
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Content-Security-Policy", csp)
		h.Set("X-Frame-Options", "DENY")
		h.Set("Referrer-Policy", "same-origin")
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			w.Header().Set("Allow", "GET, HEAD")
			http.Error(w, http.StatusText(http.StatusMethodNotAllowed), http.StatusMethodNotAllowed)
			return
		}
		name := strings.TrimPrefix(path.Clean("/"+r.URL.Path), "/")
		if name != "" && name != "index.html" {
			if info, err := fs.Stat(dist, name); err == nil && !info.IsDir() {
				if isHashed(name) {
					w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
				} else {
					w.Header().Set("Cache-Control", "no-cache")
				}
				if strings.HasSuffix(name, ".webmanifest") {
					w.Header().Set("Content-Type", "application/manifest+json")
				}
				http.ServeFileFS(w, r, dist, name)
				return
			}
			if path.Ext(name) != "" {
				http.NotFound(w, r)
				return
			}
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-cache")
		if r.Method == http.MethodGet {
			_, _ = w.Write(index)
		}
	})
}

// Ahead of the panel's scripts: deferred scripts run in document order and the panel reports its first screen at start.
func withAnalytics(index []byte, key, src string) []byte {
	at := bytes.Index(index, []byte("<script"))
	if at < 0 {
		at = bytes.Index(index, []byte("</head>"))
	}
	if at < 0 {
		return index
	}
	tag := `<script defer data-manual data-key="` + html.EscapeString(key) + `" src="` + html.EscapeString(src) + `"></script>` + "\n    "
	return slices.Concat(index[:at], []byte(tag), index[at:])
}

// SharePage serves the panel's page for an analytics share link: framable only by ancestors
// (origins the server has already checked), and without the panel's own analytics script, which
// would count the link's token.
func SharePage(w http.ResponseWriter, r *http.Request, ancestors []string) {
	index, err := fs.ReadFile(dist, "index.html")
	if err != nil {
		http.NotFound(w, r)
		return
	}
	h := w.Header()
	if len(ancestors) == 0 {
		h.Set("Content-Security-Policy", cspBase()+"'none'")
		h.Set("X-Frame-Options", "DENY")
	} else {
		h.Set("Content-Security-Policy", cspBase()+strings.Join(ancestors, " "))
	}
	h.Set("Referrer-Policy", "same-origin")
	h.Set("Content-Type", "text/html; charset=utf-8")
	h.Set("Cache-Control", "no-store")
	h.Set("X-Robots-Tag", "noindex")
	if r.Method == http.MethodGet {
		_, _ = w.Write(index)
	}
}
