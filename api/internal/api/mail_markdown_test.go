package api

import (
	"fmt"
	"math/rand/v2"
	"strings"
	"testing"
)

func TestMailMarkdownSubset(t *testing.T) {
	files := []mailFile{{id: newID(), filename: "a.txt", contentType: "text/plain"}, {id: newID(), filename: "b.png", contentType: "image/png"}, {id: newID(), filename: "c.svg", contentType: "image/svg+xml"}}
	cid := files[1].contentID()
	for name, c := range map[string]struct{ in, html, text string }{
		"bold and italic":      {"**a** and *b*", "<p><strong>a</strong> and <em>b</em></p>", "a and b"},
		"hard break":           {"a\nb", "<p>a<br>\nb</p>", "a\nb"},
		"bullets":              {"- a\n- b\n  - c", "<ul>\n<li>a</li>\n<li>b\n<ul>\n<li>c</li>\n</ul>\n</li>\n</ul>", "- a\n- b\n  - c"},
		"numbers":              {"3. a\n4. b", "<ol start=\"3\">\n<li>a</li>\n<li>b</li>\n</ol>", "3. a\n4. b"},
		"raw html":             {"<script>alert(1)</script>", "<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>", "<script>alert(1)</script>"},
		"heading stays text":   {"# Title", "<p># Title</p>", "# Title"},
		"script link":          {"[x](javascript:alert(1))", "<p>[x](javascript:alert(1))</p>", "[x](javascript:alert(1))"},
		"remote picture":       {"![p](https://example.org/p.png)", `<p><a href="https://example.org/p.png" target="_blank" rel="noopener">p</a></p>`, "p <https://example.org/p.png>"},
		"picture":              {"![p](attachment:1)", `<p><img src="cid:` + cid + `" alt="p" style="max-width: 100%"></p>`, "[p]"},
		"picture without text": {"![](attachment:1)", `<p><img src="cid:` + cid + `" alt="b.png" style="max-width: 100%"></p>`, "[b.png]"},
		"reference link":       {"[a][r]\n\n[r]: https://example.org", "", ""},
		"escaped":              {`\*not\* &nbsp;`, "<p>*not* &amp;nbsp;</p>", "*not* &nbsp;"},
		"indented":             {"a\n\n    b\n\tc\n\nd", "<p>a</p>\n<p>\u00a0\u00a0\u00a0\u00a0b<br>\n\u00a0\u00a0\u00a0\u00a0c</p>\n<p>d</p>", "a\n\n    b\n    c\n\nd"},
		"indented first":       {"    a", "<p>\u00a0\u00a0\u00a0\u00a0a</p>", "    a"},
		"indented in a quote":  {">     a\n> b", "<blockquote>\n<p>\u00a0\u00a0\u00a0\u00a0a<br>\nb</p>\n</blockquote>", ">     a\n> b"},
		"indented in a list":   {"- a\n\n      b", "<ul>\n<li>\n<p>a</p>\n<p>\u00a0\u00a0\u00a0\u00a0b</p>\n</li>\n</ul>", "- a\n  \n      b"},
		"tab, address in item": {"- x\n\tme@example.com hi", "<ul>\n<li>x<br>\n\u00a0\u00a0<a href=\"mailto:me@example.com\">me@example.com</a> hi</li>\n</ul>", "- x\n    me@example.com hi"},
		"tab, web address":     {"\twww.site.com", "<p>\u00a0\u00a0\u00a0\u00a0<a href=\"http://www.site.com\" target=\"_blank\" rel=\"noopener\">www.site.com</a></p>", "    www.site.com"},
		"tab, address":         {"\tme@example.com", "<p>\u00a0\u00a0\u00a0\u00a0<a href=\"mailto:me@example.com\">me@example.com</a></p>", "    me@example.com"},
		"tab after a mark":     {">\tme@example.com", "<blockquote>\n<p>\u00a0\u00a0<a href=\"mailto:me@example.com\">me@example.com</a></p>\n</blockquote>", ">   me@example.com"},
		"fence":                {"```go\n\tx := 1\n```", "<p>```go<br>\n\u00a0\u00a0\u00a0\u00a0x := 1<br>\n```</p>", "```go\n    x := 1\n```"},
		"own numbers":          {"1) a\n1) b\n7) c", "<ol>\n<li>a</li>\n<li>b</li>\n<li value=\"7\">c</li>\n</ol>", "1) a\n2) b\n7) c"},
		"link title":           {`[a](https://example.org "why")`, `<p><a href="https://example.org" title="why" target="_blank" rel="noopener">a</a></p>`, `a "why" <https://example.org>`},
		"not a link target":    {"list[i](n)", "<p>list[i](n)</p>", "list[i](n)"},
	} {
		r, err := renderMailMarkdown(c.in, files)
		if err != nil {
			t.Errorf("%s: %v", name, err)
			continue
		}
		if name == "reference link" {
			if strings.Contains(r.html, ">a</a>") {
				t.Errorf("%s: %s", name, r.html)
			}
			continue
		}
		if want := `<div dir="auto">` + c.html + `</div>`; r.html != want || r.text != c.text {
			t.Errorf("%s:\n html %q\n want %q\n text %q want %q", name, r.html, want, r.text, c.text)
		}
	}
	for _, in := range []string{"![x](attachment:0)", "![x](attachment:2)", "![x](attachment:3)", "![x](attachment:-1)", "![x](attachment:x)", strings.Repeat("> ", 21) + "x", strings.Repeat("- ", 21) + "x"} {
		if _, err := renderMailMarkdown(in, files); err == nil {
			t.Errorf("%q accepted", in)
		}
	}
}

func lostWords(t *testing.T, in string, words []string) {
	t.Helper()
	files := []mailFile{{id: newID(), filename: "b.png", contentType: "image/png"}}
	r, err := renderMailMarkdown(in, files)
	if err != nil {
		t.Fatalf("%q: %v", in, err)
	}
	for _, w := range words {
		if !strings.Contains(r.text, w) || !strings.Contains(r.html, w) {
			t.Fatalf("%q is lost from %q\n text %q\n html %q", w, in, r.text, r.html)
		}
	}
}

func TestMailMarkdownDropsNothing(t *testing.T) {
	for name, in := range map[string]string{
		"indented block":   "w1\n\n    w2\n    w3\n\nw4",
		"tabs":             "\tw1\n\n\t\tw2\nw3\tw4",
		"list then block":  "- w1\n\n        w2\n\n  w3\n\nw4",
		"quote then block": "> w1\n>\n>     w2\n>\tw3\n\nw4",
		"backtick fence":   "```w1\n    w2\n\nw3\n```\nw4",
		"tilde fence":      "~~~ w1\nw2\n~~~\nw3",
		"open fence":       "```\nw1\n\n    w2",
		"headings":         "# w1\n## w2 ##\nw3\n===\nw4\n---\nw5",
		"table":            "| w1 | w2 |\n|---|:-:|\n| w3 | w4 |",
		"raw html":         "<div w1=\"w2\">\n  <b>w3</b>\n</div>\n\n<!-- w4 -->\n\n<?w5 w6?>\n<![CDATA[w7]]>",
		"reference links":  "[w1][w2] [w3] ![w4][w2]\n\n[w2]: https://example.org/w5 \"w6\"\n[w3]: <w7> 'w8'",
		"footnotes":        "w1[^w2]\n\n[^w2]: w3\n    w4\n\n    w5",
		"titles":           "[w1](https://example.org/a \"w2 w3\") ![w4](https://example.org/b 'w5') ![w6](attachment:0 \"w7\") [![w8](https://example.org/c \"w9\")](https://example.org/d)",
		"other targets":    "w1[w2](w3) ![w4](w5) [w6](/w7 \"w8\") [w9](ftp://example.org/w10)",
		"picture text":     "![w1 `w2` *w3* https://example.org/w4\nw5](attachment:0)",
		"entities":         "&w1; &amp; w2 &#119;",
		"empty items":      "-\n\n  w1\n-\n- w2\n\n\n-\n\n      w3",
		"breaks":           "w1\\\nw2  \nw3\\",
		"carriage returns": "w1\r\n\r\n    w2\r\n\tw3",
	} {
		var words []string
		for i := 1; strings.Contains(in, fmt.Sprintf("w%d", i)); i++ {
			words = append(words, fmt.Sprintf("w%d", i))
		}
		t.Run(name, func(t *testing.T) { lostWords(t, in, words) })
	}
}

func TestMailMarkdownLinksWholeAddresses(t *testing.T) {
	starts := []string{"", " ", "\t", "  \t", "- ", "-\t", "> ", ">\t", "1.\t", "- x\n", "> x\n", "\n"}
	rnd := rand.New(rand.NewPCG(3, 4))
	for range 20000 {
		var b strings.Builder
		for range rnd.IntN(6) {
			b.WriteString(starts[rnd.IntN(len(starts))])
		}
		b.WriteString([]string{"", "(", "**"}[rnd.IntN(3)] + "me@example.com hi")
		r, err := renderMailMarkdown(b.String(), nil)
		if err != nil {
			t.Fatal(err)
		}
		if !strings.Contains(r.html, `<a href="mailto:me@example.com">me@example.com</a>`) {
			t.Fatalf("%q: %s", b.String(), r.html)
		}
	}
}

func TestMailMarkdownDropsNothingAtRandom(t *testing.T) {
	prefixes := []string{"", "", " ", "  ", "   ", "    ", "      ", "\t", " \t", "> ", ">", ">\t", ">     ", "- ", "* ", "+ ", "-     ", "-\t", "  - ", "\t- ", "1. ", "7) ", "   3. ", "# ", "| ", "```", "~~~", "---\n", "-\n", "[^1]: ", "[r]: "}
	forms := []string{"W", "W W", "**W** W", "*W", "_W W_", "`W` W", "``W", "`W", "[W](https://example.org/t)", "[W](t \"W\")", "![W](https://example.org/t 'W')", "![W W](attachment:0)", "[W][W]", "[W", "W](", "<b>W</b>", "<W", "<!-- W", "&W;", "W\\", "\\W", "| W | W |", "W  ", "https://example.org/W W", "<https://example.org/W>", "W\tW", "!", "***", "[](https://example.org/W)"}
	breaks := []string{"\n", "\n", "\n\n", "\n   \n", "\n\t\n", "\r\n", "\n\n\n"}
	rnd := rand.New(rand.NewPCG(1, 2))
	pick := func(from []string) string { return from[rnd.IntN(len(from))] }
	for range 60000 {
		var b strings.Builder
		var words []string
		for range 1 + rnd.IntN(7) {
			for range rnd.IntN(4) {
				b.WriteString(pick(prefixes))
			}
			for i, part := range strings.Split(pick(forms), "W") {
				if i > 0 {
					words = append(words, fmt.Sprintf("word%dx", len(words)))
					b.WriteString(words[len(words)-1])
				}
				b.WriteString(part)
			}
			b.WriteString(pick(breaks))
		}
		lostWords(t, b.String(), words)
	}
}
