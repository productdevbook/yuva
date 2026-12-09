package gallery

import (
	"crypto/sha256"
	"encoding/hex"
	"flag"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

var update = flag.Bool("update", false, "rewrite the golden file")

var (
	hrefAttr  = regexp.MustCompile(`href="[^"]*"`)
	blockAttr = regexp.MustCompile(` data-yuva-block="[^"]*"`)
)

// TestRenderUnchanged keeps every starter's mail byte for byte, and its annotated preview the same
// mail with only data-yuva-block attributes added.
func TestRenderUnchanged(t *testing.T) {
	ts, err := List()
	if err != nil {
		t.Fatal(err)
	}
	fsys := Embedded()
	var lines []string
	for _, tpl := range ts {
		for _, l := range tpl.Locales {
			out, err := Render(fsys, tpl, l, PreviewAssetURL, PreviewIconURL)
			if err != nil {
				t.Fatalf("%s %s: %v", tpl.Slug, l, err)
			}
			sum := sha256.Sum256([]byte(out.HTML))
			lines = append(lines, tpl.Slug+" "+l+" "+hex.EncodeToString(sum[:]))
			n := len(hrefAttr.FindAllString(out.HTML, -1))
			if len(out.Links) != n || n == 0 {
				t.Errorf("%s %s: %d links for %d hrefs", tpl.Slug, l, len(out.Links), n)
			}
			ann, err := render(fsys, tpl, l, PreviewAssetURL, PreviewIconURL, true)
			if err != nil {
				t.Fatalf("%s %s annotated: %v", tpl.Slug, l, err)
			}
			if blockAttr.ReplaceAllString(ann.HTML, "") != out.HTML || ann.Size != out.Size || len(ann.Warnings) != len(out.Warnings) {
				t.Errorf("%s %s: the annotated preview is not the mail with block attributes", tpl.Slug, l)
			}
			if got, want := len(blockAttr.FindAllString(ann.HTML, -1)), strings.Count(out.HTML, "<tr><td"); got == 0 || got > want {
				t.Errorf("%s %s: %d block attributes", tpl.Slug, l, got)
			}
		}
	}
	got := strings.Join(lines, "\n") + "\n"
	path := filepath.Join("testdata", "render.golden")
	if *update {
		if err := os.WriteFile(path, []byte(got), 0o644); err != nil {
			t.Fatal(err)
		}
		return
	}
	want, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if string(want) != got {
		t.Errorf("a starter renders differently than %s (go test -update to accept)", path)
	}
}
